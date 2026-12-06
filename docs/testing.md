# Testing evidence and current verification status

The inventory API passed both its local tests and its external Windows CRUD
test against the Amazon RDS for MySQL instance `supplierdb`, using schema
`campus_inventory`. The local
smoke and controlled-recovery runs initially used a loopback listener at
`http://127.0.0.1:3000`. The later deployment uses systemd and listens on
`0.0.0.0:3000`, with external access restricted by the EC2 security group.
The external test passed through `http://54.92.167.121:3000` after the RDS
security group was restricted to the two application source groups. A service
restart and successful health response also verified a fresh database
connection after that restriction.

The original [external JSONL](evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl)
has been reviewed alongside the test script and uploaded API source. Its
recorded response bodies, statuses, IDs, timestamps, and final result agree
with the successful Windows output. The uploaded local smoke transcript,
recovery snapshots/event log, and network/service evidence were also checked
against the source and observed deployment sequence. The sections below
distinguish recorded outcomes from configured features that have not been tested.

The recorded smoke and recovery runs used UTC timestamps on 2026-12-06.
The observed runtime was Node.js 22.23.5, and the RDS server reported MySQL
8.4.11. Locked dependency versions are recorded in `package-lock.json`.

## Database connection and application permissions

The database setup output showed all of the following:

| Check | Observed result |
| --- | --- |
| Administrative database connection | Connected to RDS over TLS; MySQL reported version 8.4.11. |
| Separate application schema/table | `campus_inventory` and `campus_inventory.items` were created successfully; `SHOW CREATE TABLE` displayed the expected definition. |
| Application account connection | `campus_inventory_app` connected successfully and read the table, which initially contained zero rows. |
| Session encryption | The application account connection reported `TLS_AES_256_GCM_SHA384`. |
| Application account grants | `SHOW GRANTS` displayed `USAGE` and `SELECT, INSERT, UPDATE, DELETE` on `campus_inventory.items`. |
| Credential location | Setup reported a private configuration file at `$HOME/.config/campus-equipment-inventory/database.json`, outside the project repository. |

The reproducible table definition is in [db/schema.sql](../db/schema.sql).
The account setup uses [scripts/setup-db.mjs](../scripts/setup-db.mjs).
The observed grants and encrypted connection are separate from the RDS network
controls. The AWS configuration inspection and fresh-connection check below
verify the saved security-group configuration.

## AWS host and database configuration: observed

The user's AWS CLI output showed the existing application EC2 instance running
and the RDS instance `supplierdb` available in `us-east-1`. Both reported the same
VPC. EC2 reported a public IPv4 address, while RDS reported
`PubliclyAccessible: false` and port `3306`.

The application host reported user `ec2-user`, Node at `/usr/bin/node`, and
`systemd` as PID 1. The systemd service was subsequently installed and checked
as described below.

The public IPv4 field alone does not establish external API reachability. The
security group and route-table inspection below establishes the settings, and
the later Windows requests provide evidence of external reachability.

### Network configuration before enabling external API access

The user supplied the complete output from `describe-security-groups` and
`describe-route-tables`, also saved in the lab repository as
`docs/evidence/security-groups.json` and `docs/evidence/route-tables.json`.

| Component | Observed setting |
| --- | --- |
| EC2 security group | `sg-0c2e7ec5a9b99cc1a` |
| Existing coffee application inbound rules | TCP 8080 and 8081 from `202.43.94.1/32`; this does not verify the user's current public IP. |
| Existing SSH inbound rules | TCP 22 from `35.172.155.192/27` and `35.172.155.96/27`. |
| Inventory API inbound rule | No inbound rule for TCP 3000 was present. |
| EC2 outbound rules | All protocols to `0.0.0.0/0`. |
| RDS security group | `sg-051cfe55eb2e9d35e`, named `DBSecurityGroup`. |
| RDS inbound rule | TCP 3306 from `0.0.0.0/0`; this is broader than the application's necessary source scope. |
| RDS outbound rules | All protocols to `0.0.0.0/0`. |
| EC2 subnet | `subnet-01de26bf1bbcf36c7`. |
| Explicitly associated EC2 route table | `rtb-02b9240ad6ccc3531`. |
| Route within VPC | Active `10.16.0.0/16` route with target `local`. |
| Default route | Active `0.0.0.0/0` route to internet gateway `igw-0307c26cbe338dfa4`. |

The API was still bound to `127.0.0.1` when these settings were captured. The
subsequent application listening-address update and successful external health
request are verified below. The final observed EC2 console rule permits TCP
3000 from `114.12.15.206/32`, matching the Windows client's public IPv4 lookup.

The saved network JSON files contain configuration snapshots without capture
timestamps. Their earlier/later placement comes from the user's command
sequence; the dated health responses provide the recorded response times.
The EC2 metadata and RDS `PubliclyAccessible` flag were reviewed in the user's
earlier CLI screenshots, rather than inferred from these network snapshots.

RDS reported `PubliclyAccessible: false`, so that earlier broad security group
rule alone did not establish direct public internet access to the database.
It did allow TCP 3306 from any IPv4 source with a network route to it. The rule
was subsequently replaced after reviewing the other lab hosts, as recorded below.

The later VPC network-interface inventory showed three interfaces: RDS at
`10.16.30.127`, the Cloud9 host at `10.16.10.206`, and another EC2 application
node at `10.16.10.183`. The latter reported instance `i-03bacaaf6c6687f00` and
security group `sg-00fc75962f8b08698`, whose name includes
`Ec2AppNodeSecurityGroup`. This node is a candidate shared-database client;
its existence alone does not establish actual database usage. Its source group
was retained during the database-rule change to preserve access for that lab
application node.

### Restricted database ingress and fresh connection: passed

After saving the rules, the user's `describe-security-groups` output showed:

| Group | Observed inbound configuration |
| --- | --- |
| Cloud9/application group `sg-0c2e7ec5a9b99cc1a` | TCP 3000 from `114.12.15.206/32`, the existing SSH sources, and the existing TCP 8080/8081 sources. No TCP 3306 ingress rule was present. |
| Database group `sg-051cfe55eb2e9d35e` | TCP 3306 from source groups `sg-0c2e7ec5a9b99cc1a` and `sg-00fc75962f8b08698`. Both IPv4 and IPv6 CIDR-source arrays were empty. |

The user restarted `campus-inventory.service`, causing it to create a fresh
MySQL connection pool. The subsequent localhost health request returned HTTP
200 with the database-connected JSON at 2026-12-06 17:31:02 UTC, with request ID
`11d1192c-01f3-44e0-94af-9438e8a61e99`. A further direct Windows request to
`http://54.92.167.121:3000/health` returned the same successful health status at
17:31:24 UTC, with request ID `1a4b349a-34b6-42f6-9b26-ea89d7a9eaf8`.

Saved lab evidence:

- [health-after-db-security.txt](evidence/health-after-db-security.txt)
- [security-groups-updated.json](evidence/security-groups-updated.json)

This verifies the saved ingress restriction and a successful fresh database
connection from the inventory host. It preserves the other application node's
source permission by configuration; the coffee application was not tested in
this verification. The existing all-IPv4 outbound rules were still present.

## Background service startup: passed

Configuration source: [deploy/campus-inventory.service](../deploy/campus-inventory.service).

The user stopped the previous foreground API process with Ctrl+C, then ran
`sudo systemctl enable --now campus-inventory.service`. The screenshot showed
creation of the enablement symlink and the following status:

- Unit loaded from `/etc/systemd/system/campus-inventory.service` and enabled.
- `Active: active (running)` since 2026-12-06 16:48:38 UTC.
- Main process `/usr/bin/node`, running the project's `src/server.mjs`.
- Application startup event reporting `127.0.0.1` on port `3000` and a new boot ID.
- A subsequent `GET /health` returned HTTP `200 OK` with
  `{"status":"ok","database":"connected"}` at 16:49:11 UTC.

The user subsequently saved the service status to
`docs/evidence/service-status.txt` and its journal output to
`docs/evidence/service-startup.txt`. The journal includes the startup event and
the successful health request with a matching request ID.

These two saved files are evidence of the **initial** systemd deployment. They
still show `127.0.0.1`, whereas the uploaded service-unit source contains the
later `Environment=HOST=0.0.0.0` setting. This is the recorded sequence of
changes, not evidence that the final listener reverted to localhost.

This establishes successful startup under systemd and database access from the
service process. `Restart=on-failure` is configured, but recovery after an
abnormal process exit has not yet been tested. Enablement at boot is configured;
an EC2 reboot test has not been performed. This initial service check used the
loopback listener; the later listener and external connection checks follow.

### Network listener update and initial external timeout

The user updated the repository's service unit to `Environment=HOST=0.0.0.0`,
installed it into `/etc/systemd/system`, reloaded systemd, and restarted the
inventory service. A subsequent localhost health request returned HTTP 200
with the database-connected JSON at 2026-12-06 17:00:32 UTC. The `ss` output
then showed `LISTEN` on `0.0.0.0:3000`.

From Windows PowerShell on the user's computer, the request
`curl.exe -i --max-time 15 http://54.92.167.121:3000/health` reported curl exit
code 28 with a connection timeout after 15002 ms. No HTTP response was shown.
This initial attempt is a failed external connectivity check. The following
diagnostic round confirmed the destination address and the saved ingress rule,
and produced a successful external response.

### External health request: passed

The subsequent EC2 output confirmed the instance was running at public IPv4
`54.92.167.121`, private IPv4 `10.16.10.206`, and attached to security group
`sg-0c2e7ec5a9b99cc1a`. An earlier CLI rule snapshot in that batch omitted
port 3000; the later console screenshot showed a successfully saved TCP 3000
rule from `114.12.15.206/32`, alongside the existing SSH and coffee-app rules.

Windows PowerShell's direct IPv4 lookup returned `114.12.15.206`. The subsequent
request was:

```powershell
curl.exe -4 --noproxy "*" -i --connect-timeout 5 --max-time 15 http://54.92.167.121:3000/health
```

It returned HTTP `200 OK` with `{"status":"ok","database":"connected"}`
at 2026-12-06 17:13:24 UTC. Its response request ID was
`922ae069-142f-4682-a81b-c79c76a2e08c`.

This verifies a successful request from the user's Windows computer to the
public EC2 API address and a successful database health query. The later
external CRUD run is recorded below. The health check does not isolate whether
proxy settings contributed to the previous failures. The earlier missing TCP
3000 rule was an observed access obstacle, and the saved rule now permits the
tested source.

The endpoint uses HTTP with an IPv4 source allowlist. It has no per-user login
or authorization, and hosts sharing the allowed public address are not
distinguished. RDS connection encryption is separate: the application uses
verified TLS for its database connection.

## External Windows CRUD test: passed

Test source: [scripts/external-api-test.ps1](../scripts/external-api-test.ps1).
Original evidence: [external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl](evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl).
The user ran the script from Windows PowerShell on their own computer against
`http://54.92.167.121:3000`:

```powershell
.\external-api-test.ps1 -BaseUrl 'http://54.92.167.121:3000'
```

The script used a dedicated direct HTTP client. It did not change the Windows
proxy configuration or PowerShell execution policy. The user selected
`R` / `Run once` at the downloaded-script confirmation.

The original log contains ten JSON records: one start event, eight HTTP
responses, and a final `result` event with `passed: true`. It reports
PowerShell **5.1.19041.6456**, run ID `4a93efe9786049aebd3ab6190a7c4456`,
start time **2026-12-06T17:42:02.2959746Z**, and completion time
**2026-12-06T17:42:05.9207965Z**. All entries have that run ID, and their
UTC timestamps increase in order. The filename agrees with the run ID and
start time.

| Test | Observed result |
| --- | --- |
| Database-connected health | `GET /health` returned `200`. |
| Create | `POST /items` returned `201`, with a generated item ID and the synthetic record. |
| Read | GET of that item returned `200`; its saved JSON object exactly matches the POST response and expected initial fields. |
| Update | PUT returned `200`; a subsequent GET returned `200` with the same updated object, including integer quantity `0`. |
| Invalid input | The test's POST with quantity `-1` returned `400` with the expected quantity-validation message. |
| Delete | DELETE of this run's item returned `204` with an empty saved response body. |
| Confirm deletion | GET of the deleted item returned the expected `404`. |
| Overall result | The original JSONL ends with `passed: true`, agreeing with the terminal's final PASS. |

The created, updated, and subsequently deleted item had UUIDv4
`c186dd2b-5cf9-4706-beeb-fe7527aeb4ec`. Every item-specific request used this
same ID. The saved response objects contain exactly `itemId`, `name`,
`quantity`, and `location`; the values compare as follows:

| Field | POST and first GET | PUT and subsequent GET |
| --- | --- | --- |
| `name` | `External test laptop 4a93efe9` | `External test projector 4a93efe9` |
| `quantity` | `2` | `0` |
| `location` | `Synthetic campus test room` | `Synthetic equipment office` |

Each response has a distinct UUIDv4 request ID. The `400` and `404` error-body
request IDs also match their respective logged response request IDs. The
following response times are UTC on 2026-12-06; `/items/:id` refers to the
single item ID above.

| Response time (UTC) | Request | HTTP status | Request ID |
| --- | --- | --- | --- |
| 17:42:03.0625791 | `GET /health` | 200 | `6150c843-8d29-491b-bc69-748bdf364ac6` |
| 17:42:03.6849870 | `POST /items` | 201 | `ca6a5e8e-9f05-4535-b6c1-736ba5df251d` |
| 17:42:03.9932147 | `GET /items/:id` | 200 | `fa189315-ca8c-40b5-9968-2bf25bbb8667` |
| 17:42:04.5365195 | `PUT /items/:id` | 200 | `7bd0e7a6-d672-455b-b4a9-5fa11a3d7553` |
| 17:42:04.8035866 | `GET /items/:id` | 200 | `1d35189e-ad50-4c02-b59b-9d81be5f9248` |
| 17:42:05.3673464 | `POST /items` | 400 | `ba32c092-a467-4dca-90d3-6d7860a7da82` |
| 17:42:05.6407381 | `DELETE /items/:id` | 204 | `eeed2d44-ef13-4f00-b69a-5ed4bd052db7` |
| 17:42:05.9167971 | `GET /items/:id` | 404 | `1aef5f15-7671-42db-bce4-0a55a6ef76b7` |

The file records responses rather than request bodies. The test source defines
the submitted initial, updated, and invalid payloads; the reviewed responses
and the script's successful assertions support the results above. The
original log is preserved with its unique filename under `docs/evidence/external/`.

This external test verifies the CRUD API from the allowed Windows client and
confirms that its own synthetic item was removed. The earlier persistence-test
record is separate and was not targeted by this script. Expected `400` and
`404` responses are successful negative checks, not failures of the test.

## API smoke test: passed

Test source: [scripts/smoke-test.mjs](../scripts/smoke-test.mjs).
Recorded output: [local-api-test.txt](evidence/local-api-test.txt).

The original transcript begins at **2026-12-06T15:32:11.293Z**, records 16
HTTP requests using synthetic item `a0cbf252-047d-4beb-ac5d-7d845d5644c5`, and
ends with `PASS: health, CRUD, unchanged PUT, validation, missing IDs, and cleanup.`
Its status sequence matches the supplied test script. The transcript prints
the initial item and request statuses; the script's assertions and final PASS
support the body comparisons below. It does not include per-request timestamps
or request IDs. The local execution context is established by the earlier
terminal output; the script defaults to localhost but allows `API_BASE_URL`
to override it.

| Test | Observed result |
| --- | --- |
| Health | `GET /health` returned `200` with `{"status":"ok","database":"connected"}`. |
| Create | `POST /items` returned `201`, a generated UUIDv4, and trimmed `name`/`location` values. |
| Read | `GET /items/:itemId` returned `200` with the exact created record. |
| Update | `PUT /items/:itemId` returned `200`; a subsequent GET confirmed the new values, including quantity `0`. |
| Unchanged update | Repeating the same PUT returned `200` with the same item ID and values. |
| Invalid quantity | Quantity `-1` and `4294967296` each returned `400`. |
| Client-supplied ID | Adding `itemId` to the create body returned `400`. |
| Malformed JSON | An incomplete JSON request body returned `400`. |
| Delete | DELETE returned `204` with an empty body; the subsequent GET returned `404`. |
| Update of a missing item | PUT returned `404`; a further GET remained `404`, confirming no new item was created. |
| Repeated delete | Deleting the same absent item again returned `204` with an empty body. |
| Smoke-test cleanup | Cleanup requests for the run's created item IDs succeeded; the script printed its final `PASS` message. |

Run the smoke test from the project root while the API is running:

```bash
node scripts/smoke-test.mjs
```

The script creates synthetic data and deletes only the item IDs it receives
from successful creation responses. Preserve the recorded evidence when
capturing a later run. Other validation cases or security tests are not claimed
as passed merely because corresponding handling exists in the source code.

## Application restart and controlled outage: passed

Test source: [scripts/recovery-test.mjs](../scripts/recovery-test.mjs).
The observed sequence was:

1. `prepare` created a synthetic record (`201`) and read it back (`200`), saving
   the exact baseline.
2. The foreground inventory process was stopped with Ctrl+C. Its log recorded
   `SIGINT` and a stopping event.
3. `offline` attempted to read the same item and recorded `ECONNREFUSED` with
   `httpStatus: null`. The stopped server returned no HTTP response.
4. The application was manually restarted using
   `HOST=127.0.0.1 PORT=3000 npm start`. Startup logs showed a different boot ID.
5. `verify` received `200` from the health endpoint and `200` for the original
   item. Its item ID and every saved field exactly matched the baseline.

The record checked before and after the restart was:

```json
{
  "itemId": "819e7870-5326-437f-a35b-f9dd973994d1",
  "name": "Persistence test 4e18bf56",
  "quantity": 3,
  "location": "Campus equipment room"
}
```

| Evidence file | Purpose |
| --- | --- |
| [created.json](evidence/recovery/created.json) | Records the created item before preparation continues. |
| [before.json](evidence/recovery/before.json) | Saves the baseline after a successful read. |
| [outage.json](evidence/recovery/outage.json) | Records connection refusal for the same item during the outage. |
| [after.json](evidence/recovery/after.json) | Records the recovered item and the successful unchanged comparison. |
| [events.jsonl](evidence/recovery/events.jsonl) | Records the phase sequence, timestamps, request metadata, and pass events. |

The original recovery files were compared directly. The created item, expected
item, baseline, and recovered item have the same ID and all three saved field
values. The baseline was saved at **2026-12-06T15:49:58.371Z**, connection
refusal was observed at **15:50:31.952Z**, and successful verification was saved
at **15:51:06.119Z**. All eight event-log records are ordered and consistent
with those snapshots. No cleanup event is recorded.

The recovery script performs the requests and comparisons; it does not stop
or start the server. The user's accompanying terminal screenshots establish
the Ctrl+C stop, manual restart, and changed boot ID. The interval between the
saved outage and recovery observations is not a measurement of total downtime
or a recovery-time guarantee.

This verifies data persistence across an **application-process restart** and
recovery from a **controlled application outage with manual restart**. It does
not establish EC2 reboot recovery, RDS failover, automatic recovery, or high
availability. The existing evidence must be retained; `prepare` intentionally
refuses to overwrite an existing baseline. Optional recovery-record cleanup has
not yet been verified and is not claimed as completed.

## Logging observed

The application terminal displayed structured request logs containing request
IDs, methods, route templates, HTTP status codes, and durations. It also
displayed startup and SIGINT stopping events with boot IDs. The observed
request logs did not include request bodies or credentials. After service
installation, `systemctl status` also displayed the application's startup event
from the journal. CloudWatch log delivery has not been verified.

## Pending before final submission

- Commit the final source, documentation, and original evidence files,
  including the reviewed external JSONL. Confirm that their repository links
  are accessible to evaluators. Document evaluator access to the IPv4 allowlist
  while the lab endpoint is running.
- Keep recovery claims scoped to the observed manual application restart and
  service startup. Automatic process recovery and EC2 reboot recovery have
  not been tested.
- Preserve the database setup and application lifecycle screenshots alongside
  the recorded security and deployment evidence.
- Record and review the 3–5 minute demo using the prepared
  [recording guide](demo-script.md). The architecture and cleanup documents
  describe the implemented system and the later cleanup procedure; they do
  not establish that recording or cleanup has been completed. Stop or clean
  up billable resources after the required evidence and video have been
  captured, following the lab's permitted process.

This document records observed results and remaining work; it does not claim
that the complete Week 14 submission has already been verified or accepted.
