import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import mysql from 'mysql2/promise';

const app = express();
const bootId = randomUUID();
let pool;

function log(event, details = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
}

function safeCode(error) {
  const code = error?.cause?.code ?? error?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code)
    ? code : 'UNSPECIFIED';
}

class HttpError extends Error {
  constructor(status, message, cause) {
    super(message, { cause });
    this.status = status;
  }
}

function validateItem(body) {
  const fields = ['name', 'quantity', 'location'];
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== fields.length ||
      fields.some(field => !Object.hasOwn(body, field))) {
    throw new HttpError(400, 'Provide exactly name, quantity, and location.');
  }
  const text = field => {
    const value = body[field];
    if (typeof value !== 'string' || !value.isWellFormed()) {
      throw new HttpError(400, field + ' must be valid text.');
    }
    const trimmed = value.trim();
    const length = [...trimmed].length;
    if (length < 1 || length > 100) {
      throw new HttpError(400, field + ' must contain 1 to 100 characters.');
    }
    return trimmed;
  };
  if (!Number.isSafeInteger(body.quantity) ||
      body.quantity < 0 || body.quantity > 4294967295) {
    throw new HttpError(400, 'quantity must be an integer from 0 to 4294967295.');
  }
  return { name: text('name'), quantity: body.quantity, location: text('location') };
}

function validateId(value) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, 'itemId must be a UUID.');
  }
  return value.toLowerCase();
}

function requireJson(req, res, next) {
  const type = req.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    return next(new HttpError(415, 'Use Content-Type: application/json.'));
  }
  next();
}

app.disable('x-powered-by');
app.disable('etag');
app.use((req, res, next) => {
  const started = Date.now();
  res.locals.requestId = randomUUID();
  res.set({
    'X-Request-Id': res.locals.requestId,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.on('finish', () => log('request', {
    requestId: res.locals.requestId,
    method: req.method,
    route: req.route?.path ?? 'unmatched',
    status: res.statusCode,
    durationMs: Date.now() - started
  }));
  next();
});

const jsonBody = express.json({ limit: '16kb', strict: true, inflate: false });

app.get('/health', async (req, res) => {
  try {
    await pool.execute('SELECT itemId FROM items LIMIT 1');
  } catch (error) {
    throw new HttpError(503, 'Database unavailable.', error);
  }
  res.json({ status: 'ok', database: 'connected' });
});

app.post('/items', requireJson, jsonBody, async (req, res) => {
  const data = validateItem(req.body);
  const item = { itemId: randomUUID(), ...data };
  await pool.execute(
    'INSERT INTO items (itemId, name, quantity, location) VALUES (?, ?, ?, ?)',
    [item.itemId, item.name, item.quantity, item.location]
  );
  res.location('/items/' + item.itemId).status(201).json(item);
});

app.get('/items/:itemId', async (req, res) => {
  const itemId = validateId(req.params.itemId);
  const [rows] = await pool.execute(
    'SELECT itemId, name, quantity, location FROM items WHERE itemId = ?', [itemId]
  );
  if (!rows.length) throw new HttpError(404, 'Item not found.');
  res.json(rows[0]);
});

app.put('/items/:itemId', requireJson, jsonBody, async (req, res) => {
  const itemId = validateId(req.params.itemId);
  const data = validateItem(req.body);
  const connection = await pool.getConnection();
  let reusable = true;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT itemId FROM items WHERE itemId = ? FOR UPDATE', [itemId]
    );
    if (!rows.length) throw new HttpError(404, 'Item not found.');
    await connection.execute(
      'UPDATE items SET name = ?, quantity = ?, location = ? WHERE itemId = ?',
      [data.name, data.quantity, data.location, itemId]
    );
    await connection.commit();
  } catch (error) {
    try { await connection.rollback(); }
    catch { reusable = false; connection.destroy(); }
    throw error;
  } finally {
    if (reusable) connection.release();
  }
  res.json({ itemId, ...data });
});

app.delete('/items/:itemId', async (req, res) => {
  const itemId = validateId(req.params.itemId);
  await pool.execute('DELETE FROM items WHERE itemId = ?', [itemId]);
  res.status(204).end();
});

app.use((req, res, next) => next(new HttpError(404, 'Route not found.')));

const unavailableCodes = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH',
  'EAI_AGAIN', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST', 'ER_CON_COUNT_ERROR',
  'ER_TOO_MANY_USER_CONNECTIONS', 'ER_SERVER_SHUTDOWN',
  'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'
]);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  let status = 500;
  let message = 'Internal server error.';
  if (error instanceof HttpError) {
    status = error.status;
    message = error.message;
  } else if (['entity.parse.failed', 'request.aborted', 'request.size.invalid'].includes(error.type)) {
    status = 400;
    message = 'Invalid JSON request body.';
  } else if (error.type === 'entity.too.large') {
    status = 413;
    message = 'Request body exceeds 16 KB.';
  } else if (['encoding.unsupported', 'charset.unsupported'].includes(error.type)) {
    status = 415;
    message = 'Unsupported request encoding.';
  } else if (error instanceof URIError) {
    status = 400;
    message = 'Invalid request path.';
  } else if (unavailableCodes.has(error.code)) {
    status = 503;
    message = 'Database temporarily unavailable.';
  }
  if (status >= 500) log('request_error', {
    requestId: res.locals.requestId, status, code: safeCode(error)
  });
  res.status(status).json({ error: message, requestId: res.locals.requestId });
});

const server = createServer(app);
let stopping = false;
function shutdown(reason, exitCode = 0) {
  if (stopping) return;
  stopping = true;
  log('stopping', { reason, bootId });
  const deadline = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10000);
  deadline.unref();
  server.close(async error => {
    try {
      await pool.end();
      clearTimeout(deadline);
      process.exitCode = error ? 1 : exitCode;
    } catch { process.exit(1); }
  });
}

try {
  const configPath = path.join(os.homedir(), '.config/campus-equipment-inventory/database.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (config.database !== 'campus_inventory' || config.user !== 'campus_inventory_app') {
    throw new Error('Unexpected database configuration.');
  }
  pool = mysql.createPool({
    host: config.host, port: config.port, user: config.user,
    password: config.password, database: config.database,
    charset: 'utf8mb4', multipleStatements: false,
    connectionLimit: 4, waitForConnections: true, queueLimit: 20,
    connectTimeout: 10000, enableKeepAlive: true,
    ssl: {
      ca: fs.readFileSync(config.caPath),
      rejectUnauthorized: true, verifyIdentity: true
    }
  });
  await pool.execute('SELECT itemId FROM items LIMIT 1');
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid port.');
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  server.on('error', error => {
    log('server_error', { code: safeCode(error) });
    shutdown('server_error', 1);
  });
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  log('started', { host, port, bootId });
} catch (error) {
  log('startup_failed', { code: safeCode(error) });
  if (pool) await pool.end().catch(() => {});
  process.exitCode = 1;
}
