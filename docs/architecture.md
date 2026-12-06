# As-built architecture

This document describes the Campus Equipment Inventory deployment observed on
**2026-12-06 (UTC)**. The implemented application is a Node.js/Express REST API
on the existing AWS Cloud9 EC2 host, backed by Amazon RDS for MySQL. The AWS
Region is `us-east-1`.

The earlier Lambda/API Gateway/DynamoDB proposal was revised after the available
AWS Academy environments denied DynamoDB table creation. The deployed runtime
uses EC2 and RDS. The existing microservices lab supplied the host, network, and
database instance; the inventory application has its own schema, application
database account, source repository, and systemd unit.

## Diagram

![Campus Equipment Inventory as-built architecture](architecture.svg)

Solid arrows show the verified inventory request, database, and logging paths.
The dashed arrow represents a retained database permission for the older lab
application node; that application's database traffic was not tested. RDS is
shown at VPC scope because its exact subnet and Availability Zone placement have
not been established in the captured evidence.

Diagram sources: [Mermaid](architecture.mmd) and [Graphviz](architecture.dot).
To regenerate the static SVG from the repository root with Graphviz installed,
run `dot -Tsvg docs/architecture.dot -o docs/architecture.svg`.

## Components and observed configuration

| Component | Role and observed configuration |
| --- | --- |
| Amazon VPC | `vpc-0381208c19d23ed42`; contains the application EC2 host and the RDS instance. |
| Application subnet | `subnet-01de26bf1bbcf36c7`, explicitly associated with route table `rtb-02b9240ad6ccc3531`. Its active default route is `0.0.0.0/0` to `igw-0307c26cbe338dfa4`; the VPC route is `10.16.0.0/16` to `local`. |
| Internet gateway | Provides the observed IPv4 Internet route for the application subnet. |
| Amazon EC2 / AWS Cloud9 | Instance `i-0343290d1ca1d2049`; private IPv4 `10.16.10.206`. Cloud9 provides the development terminal and editor on this host. |
| API process | Node.js 22.23.5 and Express; `/usr/bin/node` runs `src/server.mjs` as Linux user `ec2-user`. The listener is `0.0.0.0:3000`. |
| Process management and logs | `campus-inventory.service` is enabled and was observed active under systemd. Application JSON output goes to the local systemd journal. |
| Amazon RDS for MySQL | Existing instance `supplierdb`, reported MySQL 8.4.11 and `PubliclyAccessible: false`. The application connects to its DNS endpoint on TCP 3306. |
| Application data | Schema `campus_inventory`; table `items` stores `itemId`, `name`, `quantity`, and `location`. The item ID is the primary key. |
| Database application identity | `campus_inventory_app` has `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on `campus_inventory.items`; the setup output also reported `USAGE`. These are MySQL permissions. |
| Existing lab application node | Instance `i-03bacaaf6c6687f00`, private IPv4 `10.16.10.183`. Its database source-group permission is preserved for the older lab application. |

AWS defines a subnet with a route to an Internet gateway as a public subnet.
The captured default route supports that description for the application
subnet. An EC2 public address and suitable routing are both needed for this
IPv4 path; the security group separately controls accepted traffic. See
[AWS Internet gateway documentation](https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Internet_Gateway.html).

### Endpoint and address lifetime

The successful Windows tests used `http://54.92.167.121:3000`. The saved API
ingress rule at that time permitted source `114.12.15.206/32`. These are
**observed deployment values**, not a promise of stable addressing or a
guarantee that the lab endpoint remains running. Check the current EC2 public IPv4 and the
evaluator's source address when arranging a live demonstration.

## Request and data flow

1. A client whose public IPv4 matches the API allowlist sends HTTP to the EC2
   public address on port 3000. The request reaches the host through the VPC's
   Internet gateway and application-subnet route.
2. Express matches the route and validates the request. Create/update requests
   require the expected JSON fields, nonblank bounded text, and an integer
   quantity in the supported range. The server generates the item UUID.
3. The API uses parameterized MySQL queries over TLS to the RDS endpoint. The
   application account supplies database authorization; the database security
   group supplies the network restriction.
4. RDS stores committed rows independently of the Node.js process. The API
   returns the operation's HTTP status and JSON response where applicable.
5. The application records request IDs, route templates, status codes, and
   durations in JSON logs. Startup and shutdown events also include a boot ID.
   The systemd journal collects this output on the EC2 host.

The API contract is implemented in [src/server.mjs](../src/server.mjs). The
database definition is in [db/schema.sql](../db/schema.sql). There is no
separate browser frontend in this deployment; the external demonstration uses
HTTP clients and the REST API.

## Security boundaries

### Client to application

The application security group, `sg-0c2e7ec5a9b99cc1a`, permits the inventory
API's TCP 3000 traffic from the configured client `/32` address. The existing
lab SSH and TCP 8080/8081 rules were preserved. No inbound TCP 3306 rule was
present on this application group in the final captured configuration.

This is a **source-address allowlist**. It does not authenticate individual
users, and clients sharing the permitted public address are not distinguished.
The client-to-API connection is HTTP, so this leg is not encrypted. The
demonstration uses synthetic inventory data. An evaluator at another public
address requires an appropriate allowlist entry while the endpoint is running.

### Application to database

Database security group `sg-051cfe55eb2e9d35e` permits TCP 3306 from:

- `sg-0c2e7ec5a9b99cc1a`, the inventory/Cloud9 host's group.
- `sg-00fc75962f8b08698`, retained to preserve access for the existing lab
  application node.

The earlier `0.0.0.0/0` database source rule was removed. The captured final
3306 rule has the two source-group references and empty IPv4/IPv6 CIDR-source
arrays. Existing all-IPv4 outbound rules remain; this deployment does not
claim restrictive outbound filtering.

AWS supports referencing an application server's security group in RDS ingress
rules. Rules are additive, so adding a narrow rule would not have removed the
effect of the former broad rule. See
[RDS security groups](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.RDSSecurityGroups.html)
and [VPC security-group rules](https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html).

The application supplies the RDS CA bundle and sets both
`rejectUnauthorized: true` and `verifyIdentity: true` in mysql2's TLS options.
The bootstrap connection reported cipher `TLS_AES_256_GCM_SHA384`. The CA file
is separate from the repository at
`$HOME/.local/share/campus-inventory/rds-us-east-1-bundle.pem`; the private
application configuration is at
`$HOME/.config/campus-equipment-inventory/database.json`. Credentials are read
by the service account rather than embedded in the application source. See
[AWS RDS certificate bundles](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html)
and [mysql2 TLS options](https://sidorares.github.io/node-mysql2/docs/documentation/ssl).

The observed table-scoped account grants support the API's CRUD operations.
They are separate from AWS IAM and do not provide per-user API authorization.
An allowed application account can modify/delete inventory rows as required by
the API contract. Its permissions should not be described as read-only or as a
custom AWS IAM policy.

## Availability, persistence, and operational limits

The recorded persistence test created a record, stopped the API process,
observed a refused connection during the outage, manually restarted the API,
and read back the original item with unchanged values. This verifies persistence
across an application-process restart and recovery from that controlled outage.

The installed systemd unit is configured with `Restart=on-failure`, a five-second
retry delay, and boot enablement. Successful service startup was observed.
Automatic crash recovery and startup after an EC2 reboot have not been tested;
they are not claimed as demonstrated results. See the
[service configuration](../deploy/campus-inventory.service) and
[systemd service documentation](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html).

The deployment uses one inventory application host. It does not establish high
availability, load balancing, autoscaling, an RDS failover result, or a recovery
time guarantee. The captured evidence does not establish RDS Multi-AZ settings,
backup retention, or a tested database restore.

The service can operate independently of its launch terminal while EC2 is
running. It cannot keep the application available when its host is stopped.
Cloud9 EC2 environments can have an automatic-stop timeout, and the lab also
has its own lifecycle and budget controls. This environment's actual
automatic-stop setting was not captured. See
[AWS Cloud9 environment lifecycle settings](https://docs.aws.amazon.com/cloud9/latest/user-guide/tutorials-basic.html).

## Design decisions and trade-offs

| Decision | Reason and consequence |
| --- | --- |
| Use the available EC2 and RDS lab resources | This route worked with the available lab permissions and avoided provisioning the denied DynamoDB service. Reusing resources introduces a shared-lab dependency; changes and cleanup must preserve the older application's resources until they are no longer needed. |
| Keep inventory data in its own RDS schema | The database persists beyond an application process and provides relational constraints. Availability still depends on the database instance and network path. |
| Use a dedicated table-scoped MySQL account | The runtime receives the permissions needed for CRUD rather than the lab's administrative database identity. API callers still share the application's database identity. |
| Use a systemd-managed process | The service runs without a foreground terminal and has an explicit restart policy. This does not supply additional hosts or establish high availability. |
| Use direct HTTP and a client `/32` allowlist for the lab demo | This is a small, testable deployment with limited network exposure. It requires source-address management and does not provide transport encryption or user login for the API. |
| Preserve the older application node's database source group | This reduces the risk of disrupting the earlier lab while replacing unrestricted database ingress. The older application's actual database usage was not independently tested. |
| Retain logs in the systemd journal and export evidence | This provides observed request and lifecycle evidence. Centralized log delivery and journal retention across host lifecycle events have not been verified. |

## Evidence and scope of claims

The full test narrative is in [testing.md](testing.md). The latest observed
external CRUD run began at **2026-12-06 17:42:02 UTC** and passed create, read,
update, validation rejection, delete, and post-delete read checks from Windows.
Its [original JSONL](evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl)
was reviewed against the test and uploaded API source. The eight saved response
statuses and bodies, consistent item ID, distinct request IDs, ordered UTC
timestamps, and final `passed: true` agree with the Windows output. The
updated object was read back with integer quantity `0`; deletion returned
`204`, followed by a `404` read of that same synthetic item.

| Claim | Supporting project evidence |
| --- | --- |
| Local CRUD and validation | [local-api-test.txt](evidence/local-api-test.txt) |
| Original record survives manual application restart | [Recovery event log](evidence/recovery/events.jsonl), [before](evidence/recovery/before.json), and [after](evidence/recovery/after.json) snapshots |
| Explicit application-subnet route | [route-tables.json](evidence/route-tables.json) |
| Observed VPC hosts | [vpc-network-interfaces.json](evidence/vpc-network-interfaces.json) |
| Restricted final database ingress | [security-groups-updated.json](evidence/security-groups-updated.json) |
| Fresh database connection after the ingress change | The observed service restart, [health-after-db-security.txt](evidence/health-after-db-security.txt), and external response described in [testing.md](testing.md) |
| Initial systemd startup and collected logs | [service-status.txt](evidence/service-status.txt) and [service-startup.txt](evidence/service-startup.txt), captured before the later public-listener change |
| External CRUD | Reviewed [original Windows JSONL](evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl) and test source [external-api-test.ps1](../scripts/external-api-test.ps1). |

Evidence links refer to the original saved files included in the submission
package. Confirm they are committed and accessible in the final repository.
The diagram represents the implemented EC2/RDS runtime; it does not include
unverified Lambda, API Gateway, DynamoDB, S3, CloudWatch delivery, or a CI/CD
pipeline as deployed components.
