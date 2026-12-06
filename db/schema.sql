-- Campus Equipment Inventory: schema for a fresh MySQL deployment.
-- This definition matches the database and table already created in the lab.
-- The observed database server was Amazon RDS for MySQL 8.4.11.
--
-- EXISTING DEPLOYMENT: do not rerun these CREATE statements. Verify instead:
--   SHOW CREATE DATABASE campus_inventory;
--   SHOW CREATE TABLE campus_inventory.items;
--
-- Plain CREATE intentionally reports a name collision. IF NOT EXISTS could
-- conceal an existing database/table with a different definition.
-- This file contains no credentials or account-management statements.
-- Application account provisioning is a separate setup step.

CREATE DATABASE campus_inventory
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

CREATE TABLE campus_inventory.items (
    itemId CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,
    name VARCHAR(100) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    location VARCHAR(100) NOT NULL,
    PRIMARY KEY (itemId),
    CONSTRAINT chk_items_name_nonblank
        CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    CONSTRAINT chk_items_location_nonblank
        CHECK (CHAR_LENGTH(TRIM(location)) > 0)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- The API generates UUIDv4 item IDs and keeps them immutable.
-- CHAR(36) and the primary key alone do not enforce those API rules.
-- The API validates quantity against the INT UNSIGNED range: 0..4294967295.
