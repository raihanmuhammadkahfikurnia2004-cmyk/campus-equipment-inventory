# campus-equipment-inventory
Campus equipment inventory REST API using Node.js/Express on Amazon EC2 and Amazon RDS for MySQL.


## Week 14 implementation status

- Current architecture: Track A, Amazon EC2 and Amazon RDS for MySQL.
- Application: Node.js/Express running on the existing Cloud9 EC2 host.
- Database: campus_inventory, with an items table.
- The original serverless proposal was revised because the available lab denied DynamoDB table creation.
- Verified: CRUD operations, input validation, missing-item handling, and request logging.
- Verified: the original record persists after an application restart.
- Verified: controlled application outage and manual recovery.
- Current endpoint: http://127.0.0.1:3000, accessible from the lab host.
- External access and background-service configuration are still being completed.
- Test evidence is stored under docs/evidence/.
