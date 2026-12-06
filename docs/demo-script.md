# Demo recording guide: Campus Equipment Inventory

Target length: **about 4 minutes 25 seconds**, within the assignment's 3–5 minute
range. Demonstrate the REST API from Windows PowerShell, then show the AWS
resources and the saved test evidence. The project has no separate browser UI.

## Prepare before recording

Have these windows ready, with readable terminal text:

- Windows PowerShell in the folder containing `external-api-test.ps1`.
- Cloud9 in `/home/ec2-user/environment/campus-equipment-inventory`, with the
  recovery evidence files and a terminal ready.
- AWS Console tabs for the inventory EC2 instance, RDS `supplierdb`, and the
  application/database security groups.
- The GitHub repository's final README, architecture diagram, and evidence folder.

The observed API address is `http://54.92.167.121:3000`; the observed permitted
client is `114.12.15.206/32`. Check the current EC2 address and client allowlist
before recording because either address can change. In Windows PowerShell set:

```powershell
$campusApi = 'http://54.92.167.121:3000'
$campusPersistenceId = '819e7870-5326-437f-a35b-f9dd973994d1'
```

The earlier external CRUD run passed, and its
[original JSONL](evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl)
has been reviewed against the test and uploaded API source. It records Windows
PowerShell 5.1.19041.6456, eight expected HTTP responses, matching initial and
updated read-back values, and final `passed: true` at
2026-12-06T17:42:05.9207965Z. Keep that original evidence file and its unique
filename in the submission package.

The recording below runs the same script again to demonstrate CRUD live. Each
run creates a new evidence file and deletes only its own synthetic records.
Copy the recording run's JSONL into `docs/evidence/external/` afterward
as well. Keep the existing recovery baseline and screenshots; the recording
uses that saved evidence without rerunning `recovery-test.mjs prepare`.

Frame the recording around the application, resource settings, and evidence.
Keep private `database.json`, AWS session credentials, and GitHub tokens off screen.

## Run of show

| Time | Show | Suggested narration |
| --- | --- | --- |
| 0:00–0:25 | Project title and [architecture diagram](architecture.svg). | “This is the Campus Equipment Inventory REST API. It creates, reads, updates, and deletes equipment records. The deployed application uses Node.js and Express on Amazon EC2, with persistent data in Amazon RDS for MySQL. I revised the original serverless proposal after the available lab denied DynamoDB table creation.” |
| 0:25–1:20 | Windows external CRUD run and stored-value results, using the commands below. | “These requests originate from my Windows computer and use the EC2 public address. A successful create returns 201 and a generated item ID. Read and update return 200. The second read confirms the changed values, including quantity zero. A negative quantity is rejected with 400. Delete returns 204, and reading the deleted item returns 404.” |
| 1:20–2:00 | Live read of the retained persistence item; then the saved `before.json`, `outage.json`, and `after.json` files. | “This separate record was retained for the persistence test. In the recorded scenario, I stopped the application process, confirmed that its connection was refused, manually restarted it, and read back the same ID and values. The database retained the record independently of the application process. This is evidence of an application outage and manual recovery.” |
| 2:00–3:05 | EC2 instance and its TCP 3000 rule; RDS connectivity settings and database security group. | “The inventory API runs on this EC2 host. Its application port is restricted to my current public IPv4 address. RDS is not publicly accessible. Its MySQL port accepts the application host's security group and a retained group for the older lab application node. The API connects to RDS with verified TLS and a dedicated MySQL account scoped to CRUD on the inventory table.” |
| 3:05–3:45 | `systemctl status`, recent journal entries, then GitHub source/dependencies/README/evidence. | “Systemd manages the application as ec2-user. The journal records request IDs, routes, status codes, and timing. The repository contains the source, dependency lock file, schema, service configuration, deployment and cleanup instructions, and the test evidence.” |
| 3:45–4:25 | Architecture and trade-offs; finish on the repository link. | “Reusing the lab's EC2 and RDS resources worked within the available permissions and kept the deployment small. The API uses HTTP with an IP allowlist, so it has no encrypted client connection or individual user login. It uses one application host; I have not demonstrated high availability, automatic crash recovery, or RDS failover. After recording and preserving the evidence, I will follow the documented cleanup process while accounting for resources shared with the older lab.” |

## Commands for the live API segment

Run the prepared test from **Windows PowerShell**, using the current endpoint:

```powershell
.\external-api-test.ps1 -BaseUrl $campusApi
```

Wait for the final `PASS`. Explain the actual statuses shown; do not continue
the recording as a successful run if the script reports a failure.

The script prints the created record and checks subsequent values. To make the
read-back values visible on screen, show the successful item GET responses from
the evidence file just created:

```powershell
$campusDemoLog = Get-ChildItem .\external-api-evidence\external-api-*.jsonl |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

Get-Content $campusDemoLog.FullName |
    ForEach-Object { $_ | ConvertFrom-Json } |
    Where-Object {
        $_.event -eq 'http_response' -and $_.method -eq 'GET' -and
        $_.route -like '/items/*' -and $_.httpStatus -eq 200
    } |
    ForEach-Object { $_.body | ConvertFrom-Json } |
    Format-Table itemId, name, quantity, location -AutoSize
```

These are responses saved by the just-completed live run. They should show the
same ID first with the laptop values and then with the projector values and
quantity `0`. Identify them as recorded GET responses; the script has already
deleted that run's synthetic item.

## Commands and evidence for the persistence segment

The original recovery evidence records the item below after the manual
restart, and contains no cleanup event. The external CRUD run used its own
separate item. This live read checks whether the recovery item remains
available when recording:

```powershell
curl.exe -4 --noproxy "*" -i --connect-timeout 5 --max-time 15 "$campusApi/items/$campusPersistenceId"
```

The retained baseline is:

```json
{
  "itemId": "819e7870-5326-437f-a35b-f9dd973994d1",
  "name": "Persistence test 4e18bf56",
  "quantity": 3,
  "location": "Campus equipment room"
}
```

If this live read does not return the expected record, show the saved recovery
evidence accurately rather than describing the current read as successful.
Keep the original baseline; do not rerun `prepare` to replace it.

In Cloud9, open these existing files and point to the ID, timestamps, outage
result, and unchanged fields:

- [before.json](evidence/recovery/before.json): the original verified record.
- [outage.json](evidence/recovery/outage.json): `ECONNREFUSED` with no HTTP status
  while the API process was stopped.
- [after.json](evidence/recovery/after.json): the recovered record and unchanged result.
- [events.jsonl](evidence/recovery/events.jsonl): the phase sequence and pass events.

Explain that the failure/recovery sequence was recorded earlier. Displaying the
saved evidence does not require stopping the current service during the video,
and it preserves the existing baseline. This evidence concerns an application
process restart, not an EC2 reboot or a database failover.

## AWS and service details to point out

| Screen | Concrete item to show |
| --- | --- |
| EC2 | Instance `i-0343290d1ca1d2049`, its current public/private addresses, and running state. |
| Application security group | `sg-0c2e7ec5a9b99cc1a`; TCP 3000 from the current permitted client `/32`. |
| RDS | `supplierdb`, MySQL, port 3306, and public access set to **No** (reported by the CLI as `PubliclyAccessible: false`). |
| Database security group | `sg-051cfe55eb2e9d35e`; TCP 3306 sources `sg-0c2e7ec5a9b99cc1a` and `sg-00fc75962f8b08698`, with the earlier broad IPv4 source removed. The second group preserves access for the older application node; its application was not tested in this project verification. |
| Repository | [Source repository](https://github.com/raihanmuhammadkahfikurnia2004-cmyk/campus-equipment-inventory), README, [architecture](architecture.md), [testing](testing.md), dependency files, and commit history. |

In Cloud9, the service/log commands are:

```bash
sudo systemctl status campus-inventory.service --no-pager --full
```

```bash
sudo journalctl -u campus-inventory.service -n 12 --no-pager
```

The logs are collected locally by systemd. Describe `Restart=on-failure` as a
configured policy if it comes up; the observed evidence establishes service
startup and manual recovery, not a completed automatic-crash-recovery test.

## Finish the submission

Review the finished video for readable results and a total duration of 3–5
minutes. Preserve the original video and new JSONL evidence, commit the final
documentation/evidence, and check that both the repository and video link are
accessible to evaluators. A live evaluator request also needs a permitted
source IP while the lab endpoint is running. Perform [cleanup](cleanup.md)
after the evidence and recording are safely preserved.
