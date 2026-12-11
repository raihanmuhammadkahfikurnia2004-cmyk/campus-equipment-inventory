# Campus Equipment Inventory

A REST API for creating, reading, updating, and deleting campus equipment
records. Each record stores an item ID, name, quantity, and location. The
application uses **Node.js/Express on Amazon EC2** and **Amazon RDS for MySQL**
under **Track A — Cloud VM**.

The deployment and tests recorded on **6 December 2026 (UTC)** passed local and
external CRUD, input validation, persistence across an application restart,
and a controlled application outage followed by manual recovery. The service
was also observed running under systemd. See [testing evidence](docs/testing.md)
for the results and their scope.

The original Week 12 serverless proposal was revised because the available
lab environments denied DynamoDB table creation. The deployed application
reuses the existing microservices lab's EC2 host and RDS instance, with its own
schema, database account, repository, and service.

## Architecture

![Campus Equipment Inventory architecture](docs/architecture.svg)

An allowed Windows client sends HTTP requests to EC2 port 3000. Express
validates each request and uses parameterized queries over verified TLS to
RDS. The data is stored in `campus_inventory.items`. Systemd manages the API
process and collects its structured logs in the local journal.

| AWS component | Role |
| --- | --- |
| EC2 / existing Cloud9 host | Runs the Node.js API as `ec2-user`. |
| RDS for MySQL, `supplierdb` | Stores inventory records in a separate schema; `PubliclyAccessible` was `false`. |
| VPC, subnet, route table, and internet gateway | Supply the observed public IPv4 path to the application and the private application-to-database path. |
| EC2 and RDS security groups | Restrict API access to the client's public IPv4 `/32` and database access to the permitted application groups. |

The dashed diagram connection is a preserved database permission for the older
lab application node; that application's traffic was not tested. Resource IDs,
network rules, design decisions, and limitations are in the
[as-built architecture](docs/architecture.md).

## Endpoint and access

The successful external test used **`http://54.92.167.121:3000`**. This is an
observed lab address, and availability depends on the lab and EC2/RDS running.
The saved API ingress rule allowed `114.12.15.206/32`. Check the current EC2
public address and arrange an allowed source address for a live evaluator.

From the EC2 host, the API is also available at `http://127.0.0.1:3000`.
The configured listener is `0.0.0.0:3000`. There is no separate web frontend;
the application is demonstrated through HTTP clients and its REST API.

## Runtime and dependencies

| Component | Observed runtime or locked dependency version |
| --- | --- |
| Node.js on the deployment host | `22.23.5` |
| npm on the deployment host | `10.9.9` |
| Express | `5.3.0` |
| mysql2 | `3.26.1` |
| `@inquirer/password` | `5.3.2` |
| RDS MySQL server | `8.4.11` |
| Windows PowerShell used for external testing | `5.1.19041.6456` |

Direct dependency versions are pinned in [package.json](package.json); the
complete dependency tree is recorded in [package-lock.json](package-lock.json).
The dependency versions above come from those supplied files; they are not an
independent inventory of the host's `node_modules`. Use `npm ci` to install
that tree. The password-prompt package is used by the one-time database account
setup script.

## Data and API

The database definition is in [db/schema.sql](db/schema.sql). `itemId` is a
server-generated UUID and the primary key. Both text fields must be nonblank
after trimming and contain at most 100 Unicode code points. Quantity must be
an integer from `0` to `4294967295`. POST and PUT accept exactly `name`,
`quantity`, and `location` as an `application/json` body.

```json
{
  "name": "Campus laptop",
  "quantity": 2,
  "location": "Equipment room"
}
```

| Method | Path | Success | Behavior |
| --- | --- | --- | --- |
| GET | `/health` | `200` | Confirms a successful database query; returns `503` if the query fails. |
| POST | `/items` | `201` | Creates an item and returns its generated ID and stored fields. |
| GET | `/items/:itemId` | `200` | Returns an item; a valid absent ID returns `404`. |
| PUT | `/items/:itemId` | `200` | Replaces all three mutable fields; an absent item returns `404` and is not created. An identical update still succeeds. |
| DELETE | `/items/:itemId` | `204` | Deletes the item. Repeating deletion of a valid absent ID also returns `204`. |

The [API reference](docs/api.md) describes validation, response headers, errors,
and the complete request/response contract.

## Deployment

Follow the [step-by-step deployment guide](docs/deployment.md) for commands,
the verified lab resource settings, and troubleshooting. The fresh-install
sequence is:

1. Use the permitted EC2/Cloud9 and private RDS resources in `us-east-1`.
   Configure TCP 3306 into the RDS group from the application security group.
   Configure EC2 TCP 3000 access from the intended client's current `/32`.
2. Clone this repository into
   `/home/ec2-user/environment/campus-equipment-inventory` and run `npm ci`
   with the supported Node.js runtime.
3. Download the official RDS regional CA bundle to the path in the deployment
   guide, then create the fresh schema/table with `db/schema.sql` using a
   verified TLS administrative connection.
4. In an interactive terminal, run `node scripts/setup-db.mjs`. It prompts
   privately for the database administrator password, creates the scoped
   application account, verifies it, and saves its generated password outside
   the repository. This is a fresh-setup operation, not a routine restart step.
5. Install and start the service:

```bash
sudo install -m 0644 deploy/campus-inventory.service /etc/systemd/system/campus-inventory.service
sudo systemctl daemon-reload
sudo systemctl enable --now campus-inventory.service
```

6. Check `/health`, the local smoke test, and the external endpoint using the
   commands in the deployment guide. Save each new run separately from the
   original evidence.

For an existing working installation, use systemd to operate the API; creating
the schema or rerunning account setup is unnecessary. The setup script
deliberately stops when a ready or pending private configuration already exists.

## Tests and observed results

| Verification | Observed result | Evidence |
| --- | --- | --- |
| Local CRUD and validation | Passed, including unchanged PUT, malformed JSON, missing items, and cleanup. | [Local API output](docs/evidence/local-api-test.txt) |
| Persistence and failure/recovery | Original item ID and fields survived a controlled API outage and manual restart. | [Recovery events](docs/evidence/recovery/events.jsonl) |
| Background service | Enabled and active; the journal recorded startup and requests. | [Service status](docs/evidence/service-status.txt), [startup log](docs/evidence/service-startup.txt) |
| Database network restriction | Final TCP 3306 sources are the two application groups, with no IPv4/IPv6 CIDR source. A fresh application connection succeeded. | [Saved rules](docs/evidence/security-groups-updated.json), [health after restart](docs/evidence/health-after-db-security.txt) |
| External CRUD from Windows | All eight HTTP checks passed; stored updates were read back and the test item was deleted. | [Original external JSONL](docs/evidence/external/external-api-20261206T174202Z-4a93efe9786049aebd3ab6190a7c4456.jsonl) |

Run the existing integration smoke test while the API and database are running:

```bash
npm test
```

`npm test` delegates to `npm run test:api`, which runs
`scripts/smoke-test.mjs`. It creates synthetic data and removes its own created
items. The default address is localhost; `API_BASE_URL` can override it.

For a Windows demonstration, open the folder containing the downloaded
`external-api-test.ps1` and run it with the current address:

```powershell
.\external-api-test.ps1 -BaseUrl 'http://54.92.167.121:3000'
```

This script saves a uniquely named JSONL file and cleans up its synthetic item.
The separate recovery baseline is retained. See the
[evidence index](docs/evidence/README.md) and [testing guide](docs/testing.md).

## Security and operational scope

- The runtime uses `campus_inventory_app`, with CRUD grants only on
  `campus_inventory.items`. Administrative credentials are used only during
  setup. These are MySQL grants, distinct from AWS IAM.
- The private credential file is
  `$HOME/.config/campus-equipment-inventory/database.json`, with mode `0600`
  in a `0700` directory. It is outside the repository. Database connections use
  the CA bundle with certificate and hostname verification enabled.
- The API has input validation, parameterized database queries, bounded JSON
  bodies, and request IDs. Logs omit request bodies and passwords.
- The public API leg uses HTTP and a source-IP allowlist. It has no individual
  user login or authorization. The RDS TLS connection protects a different
  leg of the request path. This is a constrained lab demonstration using
  synthetic data.
- AWS resource administration uses the lab's supplied permissions. No new
  custom IAM policy or AWS API access by the Node.js runtime is claimed.
- The deployment has one API host. Systemd restart-on-failure and boot
  enablement are configured; automatic crash recovery, EC2 reboot recovery,
  RDS failover, and high availability have not been demonstrated. Logs are
  collected locally; CloudWatch delivery is not part of the verified design.

## Documentation, demo, and cleanup

| File | Purpose |
| --- | --- |
| [Architecture](docs/architecture.md) | AWS resources, network/data flow, security boundaries, and trade-offs. |
| [Deployment](docs/deployment.md) | Fresh installation, operation, access configuration, and troubleshooting. |
| [API reference](docs/api.md) | Endpoints, item rules, status codes, and examples. |
| [Testing](docs/testing.md) | Observed outcomes and limits of the checks performed. |
| [Demo guide](docs/demo-script.md) | A 3–5 minute recording plan, targeting approximately 4:25. |
| [Cleanup](docs/cleanup.md) | Inventory cleanup and handling of the shared lab resources. |
| [Submission checklist](docs/submission-checklist.md) | Remaining publication, video, and cleanup steps. |

## Video Demonstration

[Watch the Campus Equipment Inventory Demonstration](https://drive.google.com/file/d/1LIjw6U1l6QjYCVeaW4vsnHkYyTPAvNiy/view?usp=drive_link)

The demonstration covers live CRUD operations, persistent
data storage, AWS EC2 and RDS deployment, security groups,
application logging, failure recovery and architectural
trade-offs.

The video and cleanup results must be recorded separately; test success does
not establish that those submission steps are complete. Preserve the evidence
and record the demonstration before following the cleanup guide. Stopping the
API process alone does not stop its EC2/RDS infrastructure. The cleanup guide
explains the shared-resource scope and links to the relevant AWS behavior.

Repository: [campus-equipment-inventory](https://github.com/raihanmuhammadkahfikurnia2004-cmyk/campus-equipment-inventory).
