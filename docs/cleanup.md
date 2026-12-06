# Cleanup and cost control

Perform cleanup after the test evidence and 3–5 minute demo have been saved,
the final source and documentation have been pushed, and the repository/video
links have been checked from outside the lab. Keep a copy on your own computer
before stopping the Cloud9 host. Record the actual cleanup results at the end
of this document; completion has not yet been recorded.

## 1. Identify the cleanup scope

| Resource | Scope |
| --- | --- |
| `campus-inventory.service` and its installed unit | Inventory application; stop and disable after the demonstration. |
| TCP 3000 inbound rule on `sg-0c2e7ec5a9b99cc1a` | Inventory demo access; remove the rule(s) added for this project. The observed source was `114.12.15.206/32`, which may have changed. |
| `campus_inventory` schema and `campus_inventory_app` MySQL account | Inventory data and identity; optional permanent removal after their evidence is preserved. |
| Cloud9 EC2 `i-0343290d1ca1d2049`, RDS `supplierdb`, and the VPC | Shared resources from the earlier microservices lab. Their shutdown/deletion must follow that lab's instructions and the needs of the retained work. |
| Existing application node `i-03bacaaf6c6687f00` | Earlier lab resource; include it in the lab's final resource review when that work is finished. |

The database security group now permits TCP 3306 from the Cloud9/application
group and the older application node's group, `sg-00fc75962f8b08698`.
Keep those restricted source rules while the shared database remains in use;
cleanup must not restore the former `0.0.0.0/0` database rule.

## 2. Stop the inventory service

In Cloud9, after exporting its journal and other test evidence:

```bash
sudo systemctl disable --now campus-inventory.service
systemctl is-active campus-inventory.service
systemctl is-enabled campus-inventory.service
```

The expected states are `inactive` and `disabled`. These state-check commands
normally return a nonzero exit status for those results; that is expected here.
Save the output or a screenshot as cleanup evidence.

For permanent removal of the installed unit, also run:

```bash
sudo rm -- /etc/systemd/system/campus-inventory.service
sudo systemctl daemon-reload
```

Keep the unit source in `deploy/campus-inventory.service` in Git so the
deployment remains reproducible. Stopping this Node.js service does not stop
the EC2 instance or RDS instance and does not stop their infrastructure charges.

## 3. Remove inventory API access

In **EC2 → Security Groups**, select `sg-0c2e7ec5a9b99cc1a`, open **Inbound
rules → Edit inbound rules**, and remove the TCP 3000 entry or entries added
for this inventory demonstration. Identify them by port, source, and description
in the current rule list. Save the rules and capture the resulting list.

Keep the existing lab SSH and coffee-application rules on ports 22, 8080, and
8081. Remove the inventory rule rather than deleting this shared security group.
AWS recommends describing the group after rule removal to verify the result:
[revoke-security-group-ingress](https://docs.aws.amazon.com/cli/latest/reference/ec2/revoke-security-group-ingress.html).

## 4. Optional permanent removal of inventory data

Use this step only when the inventory dataset is no longer needed for a live
demonstration or evaluation. It deletes the project's stored records.

After stopping the service, connect through the existing verified TLS MySQL
administrative connection, entering its password privately at the prompt.
Run only the project-specific statements:

```sql
DROP DATABASE IF EXISTS campus_inventory;
DROP USER IF EXISTS 'campus_inventory_app'@'%';
```

Preserve the older `COFFEE` and `inventory` schemas and the shared `supplierdb`
RDS instance. After removing the application account, remove its local secret
configuration from the Cloud9 host:

```bash
rm -- "$HOME/.config/campus-equipment-inventory/database.json"
```

Keep the schema definition, setup script, source code, dependency lockfile, and
test evidence in Git. Database deletion is optional application cleanup; it
does not itself stop RDS billing.

## 5. Apply the lab's infrastructure cleanup procedure

Use the actual **microservices lab's cleanup/end-session instructions** for the
shared infrastructure. If both projects are finished and those instructions
permit stopping shared resources, use the AWS Console's EC2 **Stop instance**
and RDS **Stop temporarily** actions for the identified resources. Deletion of
Cloud9 environments, database instances, snapshots, or lab-managed stacks
requires that the shared work is finished and that the lab's prescribed
cleanup includes those resources. Use the lab's permitted controls if IAM
denies an action.

Verify the resulting EC2 and RDS states; pressing **End Lab** alone is not
evidence that `supplierdb` was stopped. The specific shutdown behavior of this
lab has not been established in the project evidence.

| Action/resource | Cost and persistence implication |
| --- | --- |
| Stop the inventory process | EC2 and RDS can continue running and accruing charges. |
| Stop an EC2 instance | Instance usage billing stops, but retained EBS storage can still incur charges. An automatically assigned public IPv4 can change on the next start. |
| Keep allocated public IPv4/Elastic IP addresses | AWS charges for in-use and idle public IPv4 addresses; release unneeded allocations only as part of the authorized lab cleanup. |
| Temporarily stop RDS | DB instance-hour charges stop, but provisioned storage, applicable IOPS, and backup storage charges continue. RDS automatically starts a DB instance again after seven consecutive stopped days. |

Sources: [EC2 instance states and billing](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html),
[EC2 stop/start](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/Stop_Start.html),
[public IPv4 pricing](https://aws.amazon.com/vpc/pricing/), and
[RDS temporary stop behavior](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html).
Stopping is temporary cost reduction; completing the lab's prescribed removal
of unneeded billable resources is needed to avoid retained-resource charges.

## 6. Verify and record the outcome

While an authorized AWS CLI session is available, these read-only commands show
the relevant states:

```bash
aws ec2 describe-instances \
  --region us-east-1 \
  --instance-ids i-0343290d1ca1d2049 i-03bacaaf6c6687f00 \
  --query 'Reservations[].Instances[].{Instance:InstanceId,State:State.Name,PublicIP:PublicIpAddress}' \
  --output table \
  --no-cli-pager
```

```bash
aws rds describe-db-instances \
  --region us-east-1 \
  --db-instance-identifier supplierdb \
  --query 'DBInstances[0].{Database:DBInstanceIdentifier,Status:DBInstanceStatus,PubliclyAccessible:PubliclyAccessible}' \
  --output table \
  --no-cli-pager
```

After the Cloud9 EC2 host is stopped, use the AWS Console to verify its state
and the RDS state instead of reopening Cloud9 solely for these commands.
Capture final `stopped` states when stopping is the chosen action; a
`stopping` state is still in progress. For a permitted deletion, retain the
console's deletion result and review any retained storage or snapshots under
the lab's cleanup procedure.

Add the final screenshots and a short `docs/evidence/cleanup-result.md` record
from your computer. Record the UTC date/time, service state, removal of the
inventory API rule, whether the inventory schema/account were retained or
removed, the actual EC2/RDS states, and any retained billable resources or
lab-imposed cleanup limitation. Describe the endpoint as stopped after the
demonstration when that is its final state.
