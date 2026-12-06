# Submission checklist

This checklist records the state supported by the supplied source and evidence.
It is not a claim of lecturer acceptance. The deployed architecture is Track A
(EC2 + RDS MySQL), replacing the originally proposed serverless design after
the lab's DynamoDB permission denial.

## Completed implementation and verification

- [x] One inventory entity with a generated item ID, name, quantity, and location.
- [x] Four REST CRUD operations backed by RDS MySQL.
- [x] External access from the allowed Windows computer.
- [x] Local and external CRUD, invalid-input rejection, missing-item behavior,
  stored updates, and synthetic-record cleanup verified.
- [x] Original data survived a controlled application outage and manual restart.
- [x] Systemd service installed, enabled, and observed active.
- [x] Table-scoped application database account and TLS reported during setup.
- [x] RDS inbound access restricted to the two application security groups;
  fresh application connection and external health succeeded afterward.
- [x] Source, dependency lockfile, schema, service unit, and test scripts collected.
- [x] Architecture diagram, API reference, deployment, testing, demo, and cleanup
  documentation prepared.
- [x] Original external JSONL reviewed and included with the other supplied logs.

## Finish the repository

- [ ] Apply the prepared README, package metadata corrections, documentation,
  schema file, external test script, and external evidence to the Cloud9 checkout.
- [ ] Review the changed-file list, commit the project files and evidence, and
  push the final changes to `main`.
- [ ] Open the repository on GitHub and confirm that the architecture image and
  evidence links render. Check access as an evaluator would see it.
- [ ] If the GitHub About description still mentions Lambda/API Gateway/DynamoDB,
  update it to: `Campus equipment inventory REST API using Node.js/Express on
  Amazon EC2 and Amazon RDS for MySQL.`

The last push verified earlier in the workflow was commit `b2ec2dc`. Do not
describe the newly prepared documentation as pushed until the later push
actually succeeds. The source archive does not include Git history, so apply
the update archive to the existing checkout to preserve that history.

## Record and submit the demonstration

- [ ] Record a 3–5 minute video using [demo-script.md](demo-script.md).
- [ ] Show live external CRUD, the recorded persistence/recovery evidence, AWS
  resource and security-group settings, logs, and the repository.
- [ ] Explain the switch to the available EC2/RDS track and the deployment's
  main trade-offs: shared lab resources, HTTP/IP access control, and one API host.
- [ ] Save any new demo-run JSONL under its unique filename, then commit/push it.
- [ ] Upload the video, check evaluator access, and add its real URL to README.
- [ ] Submit the repository and video links through the assignment page and
  verify the submission confirmation there.

No video has been supplied or reviewed with this source package. The recording
guide describes work to perform, not a completed recording. Use the deadline
and required submission fields displayed in the course system.

## Complete the resource lifecycle

- [ ] Preserve the final source, evidence, and video outside the lab.
- [ ] Follow [cleanup.md](cleanup.md) after the demonstration and any agreed
  live evaluation period.
- [ ] Record actual service/network changes and actual EC2/RDS states, accounting
  for the other work that shares those lab resources.
- [ ] Add the cleanup outcome to the repository and update the endpoint status
  in README when the demonstration has been stopped.

Source preparation, commit/push, video publication, LMS submission, and resource
cleanup are separate events. Mark each only after observing its completion.
