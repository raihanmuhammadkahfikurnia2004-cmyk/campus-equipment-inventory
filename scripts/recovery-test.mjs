import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const project = fileURLToPath(new URL('../', import.meta.url));
const evidence = path.join(project, 'docs/evidence/recovery');
const createdPath = path.join(evidence, 'created.json');
const beforePath = path.join(evidence, 'before.json');
const outagePath = path.join(evidence, 'outage.json');
const afterPath = path.join(evidence, 'after.json');
const base = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const mode = process.argv[2];
const now = () => new Date().toISOString();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

fs.mkdirSync(evidence, { recursive: true });
function report(event, details = {}) {
  const entry = { time: now(), mode, event, ...details };
  const line = JSON.stringify(entry);
  fs.appendFileSync(path.join(evidence, 'events.jsonl'), line + '\n');
  console.log(line);
}
function save(filename, data, exclusive = false) {
  fs.writeFileSync(filename, JSON.stringify(data, null, 2) + '\n',
    { flag: exclusive ? 'wx' : 'w' });
}
function loadBefore() {
  assert.ok(fs.existsSync(beforePath), 'Run prepare successfully first.');
  const before = JSON.parse(fs.readFileSync(beforePath, 'utf8'));
  assert.equal(before.base, base, 'Use the same API_BASE_URL as the preparation step.');
  assert.ok(uuid.test(before.item?.itemId), 'The saved item ID is invalid.');
  return before;
}
async function request(method, route, expectedStatus, body) {
  const response = await fetch(base + route, {
    method, signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
  });
  const text = await response.text();
  report('http_response', {
    method, route, status: response.status,
    requestId: response.headers.get('x-request-id')
  });
  assert.equal(response.status, expectedStatus,
    method + ' ' + route + ': unexpected HTTP status');
  if (expectedStatus === 204) {
    assert.equal(text, '', 'A 204 response must have an empty body.');
    return null;
  }
  return JSON.parse(text);
}
function isConnectionRefused(error, depth = 0) {
  if (!error || depth > 5) return false;
  if (error.code === 'ECONNREFUSED') return true;
  if (Array.isArray(error.errors) && error.errors.length) {
    return error.errors.every(child => isConnectionRefused(child, depth + 1));
  }
  return isConnectionRefused(error.cause, depth + 1);
}

try {
  if (mode === 'prepare') {
    assert.ok(!fs.existsSync(beforePath),
      'A baseline already exists. It has been preserved; do not run prepare again.');
    assert.ok(!fs.existsSync(createdPath),
      'A previous creation is recorded in created.json. Preserve it and investigate the failed preparation before retrying.');
    const input = {
      name: 'Persistence test ' + randomUUID().slice(0, 8),
      quantity: 3,
      location: 'Campus equipment room'
    };
    const item = await request('POST', '/items', 201, input);
    assert.ok(typeof item?.itemId === 'string' && uuid.test(item.itemId),
      'The API did not return a valid generated item ID.');
    report('item_created', { item });
    save(createdPath, { createdAt: now(), base, item, expected: { itemId: item.itemId, ...input } }, true);
    assert.deepEqual(item, { itemId: item.itemId, ...input }, 'Created values differ.');
    const stored = await request('GET', '/items/' + item.itemId, 200);
    assert.deepEqual(stored, item, 'The initial read does not match the created item.');
    save(beforePath, { capturedAt: now(), base, item }, true);
    report('PASS_BASELINE', { item });
    console.log('PASS: baseline saved. Stop the API before running offline.');
  } else if (mode === 'offline') {
    const before = loadBefore();
    const route = '/items/' + before.item.itemId;
    let refused = false;
    try {
      const response = await fetch(base + route, { signal: AbortSignal.timeout(5000) });
      await response.text();
      throw new Error('The API still responded with HTTP ' + response.status +
        '. Stop the inventory server first.');
    } catch (error) {
      if (!isConnectionRefused(error)) throw error;
      refused = true;
    }
    assert.ok(refused, 'The expected connection refusal was not observed.');
    const outage = {
      observedAt: now(), itemId: before.item.itemId,
      method: 'GET', route, result: 'ECONNREFUSED', httpStatus: null
    };
    save(outagePath, outage);
    report('PASS_OUTAGE', outage);
    console.log('PASS: connection refused as expected. Restart the API, then run verify.');
  } else if (mode === 'verify') {
    const before = loadBefore();
    assert.ok(fs.existsSync(outagePath), 'Record the stopped-API check with offline first.');
    const outage = JSON.parse(fs.readFileSync(outagePath, 'utf8'));
    assert.equal(outage.itemId, before.item.itemId, 'Outage evidence refers to a different item.');
    assert.equal(outage.result, 'ECONNREFUSED', 'The expected outage was not recorded.');
    assert.ok(Date.parse(outage.observedAt) >= Date.parse(before.capturedAt),
      'Outage evidence must follow the baseline.');
    const health = await request('GET', '/health', 200);
    assert.deepEqual(health, { status: 'ok', database: 'connected' });
    const item = await request('GET', '/items/' + before.item.itemId, 200);
    assert.deepEqual(item, before.item, 'The original record changed or was lost.');
    save(afterPath, { verifiedAt: now(), item, result: 'unchanged',
      scenario: 'Controlled application outage with manual restart' });
    report('PASS_RECOVERY', { item, matchesBaseline: true });
    console.log('PASS: API recovered; the original item ID and all saved values are unchanged.');
  } else if (mode === 'cleanup') {
    const before = loadBefore();
    assert.ok(fs.existsSync(afterPath), 'Verify recovery before deleting the test item.');
    const after = JSON.parse(fs.readFileSync(afterPath, 'utf8'));
    const outage = JSON.parse(fs.readFileSync(outagePath, 'utf8'));
    assert.equal(after.result, 'unchanged', 'Recovery has not been verified.');
    assert.equal(outage.itemId, before.item.itemId, 'Outage evidence refers to a different item.');
    assert.ok(Date.parse(after.verifiedAt) >= Date.parse(outage.observedAt),
      'Run verify again after the latest recorded outage before cleanup.');
    assert.deepEqual(after.item, before.item, 'Recovery evidence does not match this baseline.');
    const route = '/items/' + before.item.itemId;
    await request('DELETE', route, 204);
    await request('GET', route, 404);
    report('PASS_CLEANUP', { itemId: before.item.itemId });
    console.log('PASS: the test item was deleted; the evidence files have been retained.');
  } else {
    throw new Error('Usage: node scripts/recovery-test.mjs prepare|offline|verify|cleanup');
  }
} catch (error) {
  report('FAIL', { message: error.message });
  process.exitCode = 1;
}
