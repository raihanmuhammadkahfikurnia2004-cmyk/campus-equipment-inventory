# Deployment and operation

These instructions reproduce the inventory application in the permitted
**existing microservices lab**. Its Cloud9 EC2 host and RDS instance were
already supplied by that lab. This project does not provision a second VPC,
database instance, or application host, and it does not include infrastructure
as code for recreating the whole lab in another account.

**For the current working installation:** source/documentation updates do not
require recreating the database or its account. Use the operation section below
when a service restart is needed. The fresh-install steps apply to a fresh
application schema/account/configuration.

## 1. Prerequisites and resource settings

The recorded deployment used Linux user `ec2-user`, Node.js `22.23.5`, npm
`10.9.9`, Node at `/usr/bin/node`, systemd as the service manager, Git, curl,
AWS CLI, and the MariaDB `mysql` command-line client. Use this Node runtime
for a reproduction; other runtime versions have not been tested in the lab.

Confirm the local tools and service-account paths:

```bash
whoami
node --version
npm --version
command -v node
mysql --version
ps -p 1 -o comm=
```

The supplied unit expects user `ec2-user`, the project at
`/home/ec2-user/environment/campus-equipment-inventory`, and Node at
`/usr/bin/node`. Adapt those three fields together if deploying on a different
permitted host.

| Setting | Observed deployment |
| --- | --- |
| Region | `us-east-1` |
| VPC | `vpc-0381208c19d23ed42` |
| Application EC2 | `i-0343290d1ca1d2049` |
| Application subnet | `subnet-01de26bf1bbcf36c7` |
| Application security group | `sg-0c2e7ec5a9b99cc1a` |
| RDS identifier | `supplierdb` |
| RDS endpoint | `supplierdb.c7yocm0q63f3.us-east-1.rds.amazonaws.com` |
| RDS security group | `sg-051cfe55eb2e9d35e` |
| Other retained application source group | `sg-00fc75962f8b08698` |

These identifiers describe this lab, not resources to assume in another
account. Use the lab's authorized account/session for AWS administration.
The application itself connects directly to MySQL and does not call AWS APIs.

### Configure the application and database network path

In the AWS Console, select the correct security group by its ID before editing:

1. On the **RDS group**, allow inbound MySQL/TCP 3306 from the **application
   security group**. In this shared lab, retain the other application's source
   group listed above. Replace the old unrestricted TCP 3306 source with those
   group references. The final recorded database rule has no IPv4 or IPv6 CIDR
   sources.
2. On the **application EC2 group**, allow inbound TCP 3000 from the intended
   client's current public IPv4 `/32`. The observed Windows source was
   `114.12.15.206/32`. Preserve the existing lab SSH and TCP 8080/8081 rules.
3. Keep RDS nonpublic. Use its DNS endpoint from the application host in the
   VPC. The observed EC2 subnet has an active default route to the internet
   gateway, and EC2 has a public IPv4 for the external demonstration.

The source-group restriction follows the
[RDS security-group model](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.RDSSecurityGroups.html).
The route/public-address requirements are described in
[AWS internet gateway documentation](https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Internet_Gateway.html).
The final actual rules are preserved in
[security-groups-updated.json](evidence/security-groups-updated.json).

## 2. Obtain the source and install dependencies

For a fresh checkout:

```bash
git clone https://github.com/raihanmuhammadkahfikurnia2004-cmyk/campus-equipment-inventory.git \
  "$HOME/environment/campus-equipment-inventory"
cd "$HOME/environment/campus-equipment-inventory"
npm ci
```

If the checkout already exists, enter it and retain its existing Git history.
Install from the committed lockfile rather than choosing new dependency
versions. `npm ci` requires a lockfile matching the dependency declarations and
does not rewrite the package or lockfile; see the
[npm 10 documentation](https://docs.npmjs.com/cli/v10/commands/npm-ci/).

## 3. Install the RDS CA bundle

For a fresh host, create the application's CA directory and download the
official regional bundle:

```bash
install -d -m 0700 "$HOME/.local/share/campus-inventory"
curl --fail --silent --show-error \
  https://truststore.pki.rds.amazonaws.com/us-east-1/us-east-1-bundle.pem \
  --output "$HOME/.local/share/campus-inventory/rds-us-east-1-bundle.pem"
```

The bundle URL is listed by
[AWS RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html).
The setup and runtime use this bundle with certificate/hostname verification.
Continue only after the download succeeds; a certificate error should be
investigated using the endpoint, CA file, and system time.

## 4. Create a fresh application schema

The existing deployment already has `campus_inventory.items`. For a genuinely
fresh application setup, create it from the project schema using the lab's
database administrator account:

```bash
export INVENTORY_DB_HOST='supplierdb.c7yocm0q63f3.us-east-1.rds.amazonaws.com'

mysql --host="$INVENTORY_DB_HOST" --port=3306 \
  --user=admin --password \
  --ssl-ca="$HOME/.local/share/campus-inventory/rds-us-east-1-bundle.pem" \
  --ssl-verify-server-cert \
  < db/schema.sql
```

Enter the database administrator password at the private prompt. This syntax
uses the **MariaDB client** installed in the observed lab, even though the
server is RDS MySQL. Its password prompt and TLS options are documented in the
[MariaDB client reference](https://mariadb.com/docs/server/clients-and-utilities/mariadb-client/mariadb-command-line-client).
An Oracle MySQL client uses different TLS option names.

The schema uses plain CREATE statements and will report an existing name.
An existing deployment should instead inspect its definition with
`SHOW CREATE TABLE campus_inventory.items;` through the same verified
administrative connection. The older `COFFEE` and `inventory` schemas are
separate from this project.

## 5. Create the application account once

In an interactive Cloud9 terminal as `ec2-user`, run:

```bash
node scripts/setup-db.mjs
```

The script uses `INVENTORY_DB_HOST` if set; otherwise it defaults to the
observed RDS endpoint. It uses administrator username `admin` and port 3306.
The schema/table and CA file must already exist. Run it directly in the
terminal: piping it through `tee` fails its deliberate interactive-terminal
check. A screenshot can preserve its sanitized status output. It then:

1. Prompts privately for the administrator password.
2. Generates a random application password and saves a private pending file.
3. Creates `campus_inventory_app` with `REQUIRE SSL` and grants SELECT, INSERT,
   UPDATE, and DELETE only on `campus_inventory.items`.
4. Verifies the application login, table query, and active TLS connection;
   displays the account grants for inspection.
5. Publishes the ready private configuration and reports `SETUP_OK`.

The directory is `$HOME/.config/campus-equipment-inventory` with mode `0700`;
the generated `database.json` has mode `0600`. The app reads it at startup.
No database password is passed as a command-line argument or committed.

The bootstrap refuses a rerun if either `database.json` or
`database.pending.json` exists. It also uses CREATE USER rather than silently
resetting an existing application account. A pending file after failure is
retained for controlled recovery; the script does not automatically resume.
Record its sanitized `SETUP_STOPPED at ...` stage/code and investigate that
state before making changes. A normal service restart uses the existing ready
configuration and does not require this step.

## 6. Install the systemd service

If a foreground instance of this API is already running in a terminal, stop
that process with Ctrl+C before starting the service on the same port.

```bash
sudo install -m 0644 deploy/campus-inventory.service /etc/systemd/system/campus-inventory.service
sudo systemctl daemon-reload
sudo systemctl enable --now campus-inventory.service
sudo systemctl status campus-inventory.service --no-pager --full
```

Expected service status: `active (running)` and `enabled`. The unit runs Node
directly as `ec2-user`, sets `HOST=0.0.0.0` and `PORT=3000`, and uses
`Restart=on-failure` with a five-second delay. Standard output/error go to the
systemd journal. See the [unit source](../deploy/campus-inventory.service).

For a later unit-file update, install the revised unit, run
`sudo systemctl daemon-reload`, and run
`sudo systemctl restart campus-inventory.service`. `enable --now` alone is
not a request to restart an already running process with changed settings.

## 7. Check health and application behavior

On the application host:

```bash
curl -i --fail --silent --show-error \
  --retry 5 --retry-connrefused --retry-delay 1 \
  --retry-max-time 30 --max-time 5 \
  http://127.0.0.1:3000/health
```

Expected response: HTTP 200 and
`{"status":"ok","database":"connected"}`. For a fresh deployment's
functional verification, run the integration smoke test while the API is up:

```bash
npm test
```

To check external access from the allowed Windows computer, use the EC2
instance's current public address:

```powershell
curl.exe -4 --noproxy "*" -i --connect-timeout 5 --max-time 15 http://54.92.167.121:3000/health
```

For an external CRUD demonstration, copy `scripts/external-api-test.ps1` to
Windows, open PowerShell in its folder, and run:

```powershell
.\external-api-test.ps1 -BaseUrl 'http://54.92.167.121:3000'
```

The successful submitted run is already preserved under
`docs/evidence/external/`. The script writes a new JSONL on each run; preserve
new results under their unique names. It creates and removes synthetic records.
The [testing guide](testing.md) records the existing successful results, so a
documentation-only update does not require repeating the deployment tests.

## Configuration and normal operation

| Setting | Consumer | Meaning |
| --- | --- | --- |
| `HOST` | API | Defaults to `127.0.0.1`; the service sets `0.0.0.0`. |
| `PORT` | API | Defaults to `3000`; the service sets `3000`. |
| `INVENTORY_DB_HOST` | Setup script only | Overrides the endpoint saved during initial setup. It does not replace the runtime's saved private configuration. |
| `API_BASE_URL` | Node test scripts | Overrides their default `http://127.0.0.1:3000`. Recovery phases must use the same base URL as their baseline. |
| `-BaseUrl` | Windows external test | Supplies the externally reachable HTTP(S) origin. |

Routine commands:

```bash
sudo systemctl status campus-inventory.service --no-pager --full
sudo journalctl -u campus-inventory.service -n 30 --no-pager
```

When an application restart is actually needed:

```bash
sudo systemctl restart campus-inventory.service
```

The configured service restart policy is distinct from the manual recovery
test that was performed. Cloud9/lab host shutdown also stops the API; a running
systemd service does not keep a stopped EC2 instance available.

## Troubleshooting observed during this project

| Symptom | Check and action |
| --- | --- |
| `Cannot find module .../src/server.mjs` | Confirm the source file was saved in the repository before starting the app. This was the initial missing-file issue. |
| Local connection refused | Check `systemctl status` and the journal for startup failure; confirm a process is listening on port 3000. |
| Local health works but Windows times out | Check the EC2 current public address, `HOST=0.0.0.0`, TCP 3000's saved source `/32`, and the application subnet's route. The initial rules lacked the API port. |
| Database access fails after rule changes | Confirm TCP 3306 is allowed on the RDS group from the application source group and that the RDS instance is available. The project verified a fresh connection after its restriction. |
| `CONFIG_ALREADY_EXISTS` during setup | The bootstrap is refusing to replace a ready or pending private configuration. Existing working installations use their saved configuration. |
| Windows cannot find `external-api-test.ps1` | Open the folder where the downloaded file actually exists and invoke it with `.\external-api-test.ps1`. |

Do not infer that the earlier Windows timeout was caused by a proxy: changing
the saved network rule and using a direct request produced success, but the
tests did not isolate a proxy cause. The external script's direct client
setting applies only to that script.

## Demo and cleanup

Use the [demo guide](demo-script.md) to record the working API and AWS settings.
After the evidence and video are preserved, follow [cleanup.md](cleanup.md).
The database, Cloud9 host, VPC, and older application node are shared lab
resources; project cleanup and the lab's infrastructure cleanup have distinct
scopes.
