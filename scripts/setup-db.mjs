import mysql from 'mysql2/promise';
import passwordPrompt from '@inquirer/password';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const directory = path.join(os.homedir(), '.config/campus-equipment-inventory');
const readyFile = path.join(directory, 'database.json');
const pendingFile = path.join(directory, 'database.pending.json');
const caPath = path.join(os.homedir(),
  '.local/share/campus-inventory/rds-us-east-1-bundle.pem');

let admin;
let app;
let stage = 'preflight';

function stop(code) {
  throw Object.assign(new Error(code), { code });
}

try {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    stop('INTERACTIVE_TERMINAL_REQUIRED');
  }
  if (fs.existsSync(readyFile) || fs.existsSync(pendingFile)) {
    stop('CONFIG_ALREADY_EXISTS');
  }

  const connection = {
    host: process.env.INVENTORY_DB_HOST ||
      'supplierdb.c7yocm0q63f3.us-east-1.rds.amazonaws.com',
    port: 3306,
    connectTimeout: 10000,
    multipleStatements: false,
    ssl: {
      ca: fs.readFileSync(caPath),
      rejectUnauthorized: true,
      verifyIdentity: true
    }
  };

  stage = 'administrator login';
  let adminPassword = await passwordPrompt(
    {
      message: 'RDS admin password:',
      mask: '*',
      toggleMask: false,
      validate: value => value.length > 0 || 'Enter the database password.'
    },
    { clearPromptOnDone: true }
  );
  admin = await mysql.createConnection({
    ...connection, user: 'admin', password: adminPassword
  });
  adminPassword = '';

  stage = 'checking inventory table';
  await admin.query('SELECT itemId FROM campus_inventory.items LIMIT 0');

  const config = {
    host: connection.host,
    port: connection.port,
    database: 'campus_inventory',
    user: 'campus_inventory_app',
    password: 'Aa1!' + randomBytes(30).toString('hex'),
    caPath
  };

  stage = 'saving pending configuration';
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.chmodSync(directory, 0o700);
  fs.writeFileSync(pendingFile, JSON.stringify(config, null, 2) + '\n', {
    flag: 'wx', mode: 0o600, flush: true
  });

  stage = 'creating application account';
  await admin.query(
    "CREATE USER 'campus_inventory_app'@'%' " +
    'IDENTIFIED WITH caching_sha2_password BY ? REQUIRE SSL',
    [config.password]
  );

  stage = 'granting inventory permissions';
  await admin.query(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON campus_inventory.items ' +
    "TO 'campus_inventory_app'@'%'"
  );

  stage = 'verifying application login';
  app = await mysql.createConnection({
    ...connection,
    database: config.database,
    user: config.user,
    password: config.password
  });
  const [rows] = await app.query('SELECT COUNT(*) AS item_count FROM items');
  const [tls] = await app.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if (!tls[0]?.Value) stop('TLS_NOT_ACTIVE');
  const [grants] = await app.query('SHOW GRANTS');

  stage = 'publishing private configuration';
  fs.linkSync(pendingFile, readyFile);
  let pendingRemains = false;
  try {
    fs.unlinkSync(pendingFile);
  } catch {
    pendingRemains = true;
  }

  console.log('SETUP_OK');
  console.log('Application account: ' + config.user);
  console.log('TLS cipher: ' + tls[0].Value);
  console.log('Inventory rows: ' + rows[0].item_count);
  console.log('Private configuration: ' + readyFile);
  console.log('Database permissions:');
  for (const row of grants) console.log(Object.values(row)[0]);
  if (pendingRemains) {
    console.log('Configuration is ready; a private pending copy remains.');
  }
} catch (error) {
  const candidate = error.name === 'ExitPromptError'
    ? 'CANCELLED' : String(error.code || 'SETUP_ERROR');
  const code = /^[A-Z0-9_]+$/.test(candidate) ? candidate : 'SETUP_ERROR';
  console.error('SETUP_STOPPED at ' + stage + ': ' + code);
  if (fs.existsSync(pendingFile)) {
    console.error('Private pending configuration retained for recovery.');
  }
  console.error('Share this status output, not the private configuration.');
  process.exitCode = 1;
} finally {
  for (const client of [app, admin]) {
    if (client) {
      try { await client.end(); } catch {}
    }
  }
}
