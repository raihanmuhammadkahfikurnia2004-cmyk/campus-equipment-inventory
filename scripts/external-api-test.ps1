<#
Campus Equipment Inventory: external acceptance test.
Run from Windows PowerShell 5.1 or newer on your own computer:
  .\external-api-test.ps1 -BaseUrl http://54.92.167.121:3000
Use the instance's current public IP and allow your current public IP in its
TCP 3000 inbound rule. This script uses a dedicated direct HTTP client; it
does not change Windows proxy settings or PowerShell execution policy.
Evidence is saved in a new JSONL file under .\external-api-evidence by default.
Only synthetic records created by this run are eligible for cleanup.
#>
param(
    [string]$BaseUrl = 'http://54.92.167.121:3000',
    [string]$EvidenceDirectory = ''
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

$baseUri = [Uri]$BaseUrl
if (-not $baseUri.IsAbsoluteUri -or $baseUri.Scheme -notin @('http', 'https') -or
    $baseUri.UserInfo -or $baseUri.Query -or $baseUri.Fragment -or
    $baseUri.AbsolutePath -ne '/') {
    throw 'BaseUrl must be an HTTP(S) origin without credentials, path, query, or fragment.'
}
$BaseUrl = $baseUri.AbsoluteUri.TrimEnd('/')
if (-not $EvidenceDirectory) {
    $EvidenceDirectory = Join-Path -Path (Get-Location).Path -ChildPath 'external-api-evidence'
}
$EvidenceDirectory = [IO.Path]::GetFullPath($EvidenceDirectory)
[void][IO.Directory]::CreateDirectory($EvidenceDirectory)
$runId = [Guid]::NewGuid().ToString('N')
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$evidencePath = Join-Path $EvidenceDirectory ("external-api-$stamp-$runId.jsonl")
$stream = [IO.File]::Open($evidencePath, [IO.FileMode]::CreateNew,
    [IO.FileAccess]::Write, [IO.FileShare]::Read)
$writer = [IO.StreamWriter]::new($stream, [Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true

$handler = [Net.Http.HttpClientHandler]::new()
$handler.UseProxy = $false
$handler.AllowAutoRedirect = $false
$client = [Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(15)
$client.DefaultRequestHeaders.Accept.ParseAdd('application/json')
$createdIds = [Collections.Generic.HashSet[string]]::new()
$uuid = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$uuidV4 = '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
$failure = $null

function Write-Evidence([hashtable]$Fields) {
    $entry = [ordered]@{ time = [DateTime]::UtcNow.ToString('o'); runId = $runId }
    foreach ($key in $Fields.Keys) { $entry[$key] = $Fields[$key] }
    $writer.WriteLine(($entry | ConvertTo-Json -Depth 8 -Compress))
}

function Invoke-CampusRequest([string]$Method, [string]$Route, $Body = $null) {
    $request = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::new($Method),
        [Uri]($BaseUrl + $Route))
    $response = $null
    $timer = [Diagnostics.Stopwatch]::StartNew()
    try {
        if ($null -ne $Body) {
            $json = $Body | ConvertTo-Json -Depth 4 -Compress
            $request.Content = [Net.Http.StringContent]::new($json,
                [Text.Encoding]::UTF8, 'application/json')
        }
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $text = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $status = [int]$response.StatusCode
        $data = $null
        if ($text) {
            try { $data = $text | ConvertFrom-Json } catch { $data = $null }
        }
        $requestId = $null
        if ($response.Headers.Contains('X-Request-Id')) {
            $requestId = $response.Headers.GetValues('X-Request-Id') -join ','
        }
        # Register returned creation IDs before checking the rest of the reply.
        if ($Method -eq 'POST' -and $Route -eq '/items' -and $status -eq 201 -and
            $null -ne $data -and $null -ne $data.PSObject.Properties['itemId'] -and
            $data.itemId -is [string] -and $data.itemId -match $uuid) {
            [void]$createdIds.Add($data.itemId)
        }
        Write-Evidence @{ event = 'http_response'; method = $Method; route = $Route;
            httpStatus = $status; requestId = $requestId; body = $text;
            durationMs = $timer.ElapsedMilliseconds }
        Write-Host ("{0} {1} -> {2}  requestId={3}" -f $Method, $Route, $status, $requestId)
        return [pscustomobject]@{ Status = $status; Data = $data; Text = $text }
    }
    catch {
        Write-Evidence @{ event = 'request_failed'; method = $Method; route = $Route;
            message = $_.Exception.GetBaseException().Message }
        throw
    }
    finally {
        $timer.Stop()
        if ($null -ne $response) { $response.Dispose() }
        $request.Dispose()
    }
}

function Assert-Status($Reply, [int]$Expected) {
    if ($Reply.Status -ne $Expected) {
        throw "Expected HTTP $Expected, received HTTP $($Reply.Status)."
    }
}

function Assert-Item($Item, [string]$Id, $Expected) {
    if ($null -eq $Item) { throw 'Expected a JSON item object.' }
    $keys = @($Item.PSObject.Properties.Name | Sort-Object) -join ','
    if ($keys -cne 'itemId,location,name,quantity' -or $Item.itemId -cne $Id -or
        $Item.name -cne $Expected.name -or $Item.location -cne $Expected.location -or
        ($Item.quantity -isnot [int] -and $Item.quantity -isnot [long]) -or
        $Item.quantity -ne $Expected.quantity) {
        throw 'The returned item does not exactly match the expected ID and fields.'
    }
}

try {
    Write-Evidence @{ event = 'started'; baseUrl = $BaseUrl; proxy = 'disabled for this client';
        powershellVersion = $PSVersionTable.PSVersion.ToString() }
    Write-Host "Testing $BaseUrl"
    Write-Host "Evidence: $evidencePath"

    $health = Invoke-CampusRequest 'GET' '/health'
    Assert-Status $health 200
    if ($health.Data.status -cne 'ok' -or $health.Data.database -cne 'connected') {
        throw 'Health did not confirm a connected database.'
    }

    $initial = @{ name = ('External test laptop ' + $runId.Substring(0, 8));
        quantity = 2; location = 'Synthetic campus test room' }
    $created = Invoke-CampusRequest 'POST' '/items' $initial
    Assert-Status $created 201
    if ($null -eq $created.Data -or $created.Data.itemId -notmatch $uuidV4) {
        throw 'Create did not return a UUIDv4 item ID.'
    }
    $itemId = $created.Data.itemId
    $route = '/items/' + $itemId
    Assert-Item $created.Data $itemId $initial
    Write-Host ('Created synthetic item: ' + ($created.Data | ConvertTo-Json -Compress))

    $read = Invoke-CampusRequest 'GET' $route
    Assert-Status $read 200
    Assert-Item $read.Data $itemId $initial

    $updated = @{ name = ('External test projector ' + $runId.Substring(0, 8));
        quantity = 0; location = 'Synthetic equipment office' }
    $changed = Invoke-CampusRequest 'PUT' $route $updated
    Assert-Status $changed 200
    Assert-Item $changed.Data $itemId $updated
    $readUpdated = Invoke-CampusRequest 'GET' $route
    Assert-Status $readUpdated 200
    Assert-Item $readUpdated.Data $itemId $updated

    $invalid = Invoke-CampusRequest 'POST' '/items' @{
        name = ('Invalid quantity test ' + $runId.Substring(0, 8));
        quantity = -1; location = 'Synthetic campus test room' }
    Assert-Status $invalid 400

    $deleted = Invoke-CampusRequest 'DELETE' $route
    Assert-Status $deleted 204
    if ($deleted.Text -cne '') { throw 'DELETE 204 unexpectedly included a response body.' }
    $absent = Invoke-CampusRequest 'GET' $route
    Assert-Status $absent 404
    [void]$createdIds.Remove($itemId)
}
catch {
    $failure = $_.Exception.GetBaseException().Message
    Write-Evidence @{ event = 'test_failed'; message = $failure }
    Write-Host "FAIL: $failure"
}
finally {
    try {
        foreach ($cleanupId in $createdIds) {
            try {
                $cleanup = Invoke-CampusRequest 'DELETE' ('/items/' + $cleanupId)
                Assert-Status $cleanup 204
                if ($cleanup.Text -cne '') { throw 'Cleanup DELETE included a response body.' }
                $cleanupRead = Invoke-CampusRequest 'GET' ('/items/' + $cleanupId)
                Assert-Status $cleanupRead 404
                Write-Evidence @{ event = 'cleanup_passed'; itemId = $cleanupId }
            }
            catch {
                $failure = "Cleanup failed for item $cleanupId`: $($_.Exception.GetBaseException().Message)"
                Write-Evidence @{ event = 'cleanup_failed'; itemId = $cleanupId; message = $failure }
                Write-Host $failure
            }
        }
        Write-Evidence @{ event = 'result'; passed = ($null -eq $failure) }
    }
    finally {
        $client.Dispose()
        $writer.Dispose()
    }
}

Write-Host "Evidence saved: $evidencePath"
if ($null -ne $failure) { throw "External API test failed. Review $evidencePath" }
Write-Host 'PASS: external health, create, read, update, stored values, validation, and delete.'
