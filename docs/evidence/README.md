# Evidence index

The original text/JSON files in this directory came from the supplied Cloud9
project archive and the separately supplied Windows external-test JSONL.
The external PASS screenshot was also supplied by the user. Original evidence
files have been copied without changing their contents. The explanatory
documentation and this index were prepared separately from those captures.

The evidence uses **2026-12-06 UTC** timestamps where the generating command
included timestamps. The saved network JSON snapshots do not embed capture
timestamps; their earlier/later order was established during the recorded
workflow. Treat them as snapshots, not continuously current AWS state.

## Functional and recovery results

| File | What it records |
| --- | --- |
| [local-api-test.txt](local-api-test.txt) | Local health/CRUD, unchanged PUT, invalid inputs, missing IDs, cleanup, and the final PASS. Start time: 15:32:11.293 UTC. |
| [recovery/created.json](recovery/created.json) | The original recovery-test creation and expected values. |
| [recovery/before.json](recovery/before.json) | The verified baseline item, captured at 15:49:58.371 UTC. |
| [recovery/outage.json](recovery/outage.json) | Connection refusal while the API was stopped, observed at 15:50:31.952 UTC. |
| [recovery/after.json](recovery/after.json) | The unchanged record after manual restart, verified at 15:51:06.119 UTC. |
| [recovery/events.jsonl](recovery/events.jsonl) | The associated request and recovery phase sequence. |
| [External Windows JSONL](external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl) | Eight response records and the final `passed: true`, from 17:42:02.2959746 to 17:42:05.9207965 UTC. Includes response bodies and request IDs. |
| [External PASS screenshot](external/external-api-pass.png) | The corresponding Windows terminal output supplied by the user. |

The original external run read back the exact created values, changed the same
item, read back the changed values including quantity `0`, rejected quantity
`-1`, deleted its synthetic record, and confirmed that record was absent.
The successful record sequence is documented in [testing.md](../testing.md).
The final GET `404` and invalid POST `400` were expected checks.

## Service and networking

| File | What it records |
| --- | --- |
| [service-status.txt](service-status.txt) | Initial systemd enablement and active service, before the listening address changed from loopback to all IPv4 interfaces. |
| [service-startup.txt](service-startup.txt) | Initial journal startup and health request. |
| [security-groups.json](security-groups.json) | Earlier network rules: no API port 3000 ingress yet and broad database ingress. This is historical, not the final configuration. |
| [route-tables.json](route-tables.json) | VPC routes and subnet associations, including the application subnet's internet gateway route. |
| [vpc-network-interfaces.json](vpc-network-interfaces.json) | RDS, Cloud9, and the older application node with their private addresses and attached groups. |
| [security-groups-updated.json](security-groups-updated.json) | The final captured API `/32` rule and database port 3306 rules referencing the two application groups. |
| [health-after-db-security.txt](health-after-db-security.txt) | Local database-connected HTTP 200 at 17:31:02 UTC after the documented inventory service restart. |

The earlier service output contains `host: "127.0.0.1"`; the current supplied
[unit file](../../deploy/campus-inventory.service) sets `HOST=0.0.0.0`, and the
later external responses establish reachability from the allowed Windows
client. Both states are retained to make the sequence clear.

The supplied network JSON files do not contain RDS's `PubliclyAccessible`
setting. That value and the database setup/grant/cipher results were observed
in the earlier console/terminal screenshots described in [testing.md](../testing.md).
Show the relevant current console settings during the recorded demonstration.

## Integrity and later additions

[SHA256SUMS](SHA256SUMS) records hashes of the original evidence files reviewed
for this package, including the external screenshot. From the repository root,
the recorded bytes can be checked with:

```bash
sha256sum -c docs/evidence/SHA256SUMS
```

This is an integrity record for the preserved files, not an additional AWS test.
Keep subsequent test/demo runs under new names. Do not overwrite the original
recovery baseline or turn a planned test into a PASS record. Add the real video
URL and actual cleanup results when those steps are complete.
