import assert from 'node:assert/strict';

const base = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const created = new Set();
let failed = false;
console.log('API smoke test started: ' + new Date().toISOString());

async function request(method, route, body, raw = false) {
  const response = await fetch(`${base}${route}`, {
    method,
    signal: AbortSignal.timeout(15_000),
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: raw ? body : JSON.stringify(body),
    }),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* Assertions detect invalid JSON. */ }
  // Register every returned POST ID before any assertion, including unexpected 201s.
  if (method === 'POST' && route === '/items' && response.status === 201
      && typeof data?.itemId === 'string' && uuid.test(data.itemId)) {
    created.add(data.itemId);
  }
  console.log(`${method} ${route} -> ${response.status}`);
  return { status: response.status, data, text };
}

function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: expected HTTP ${status}, got ${response.status}`);
  return response.data;
}

try {
  const health = expect(await request('GET', '/health'), 200, 'Health');
  assert.deepEqual(health, { status: 'ok', database: 'connected' }, 'Health response mismatch');
  const input = { name: '  Smoke-test laptop  ', quantity: 2, location: '  Test lab  ' };
  const item = expect(await request('POST', '/items', input), 201, 'Create item');
  assert.ok(typeof item?.itemId === 'string' && uuidV4.test(item.itemId), 'Expected a generated UUIDv4');
  const route = `/items/${item.itemId}`;
  const saved = { itemId: item.itemId, name: 'Smoke-test laptop', quantity: 2, location: 'Test lab' };
  assert.deepEqual(item, saved, 'POST must return the trimmed item');
  console.log(`Synthetic item: ${JSON.stringify(saved)}`);
  assert.deepEqual(expect(await request('GET', route), 200, 'Read item'), saved, 'GET mismatch');
  const update = { name: 'Smoke-test projector', quantity: 0, location: 'Test room' };
  const updated = { itemId: item.itemId, ...update };
  assert.deepEqual(expect(await request('PUT', route, update), 200, 'Update'), updated, 'PUT mismatch');
  assert.deepEqual(expect(await request('PUT', route, update), 200, 'Unchanged update'), updated,
    'An identical PUT must succeed without changing the ID');
  assert.deepEqual(expect(await request('GET', route), 200, 'Read update'), updated, 'Stored update mismatch');
  expect(await request('POST', '/items', { ...input, quantity: -1 }), 400, 'Negative quantity');
  expect(await request('POST', '/items', { ...input, quantity: 4294967296 }), 400, 'Quantity overflow');
  expect(await request('POST', '/items', { ...input, itemId: item.itemId }), 400, 'Client-supplied ID');
  expect(await request('POST', '/items', '{"name":', true), 400, 'Malformed JSON');
  const deleted = await request('DELETE', route);
  expect(deleted, 204, 'Delete item');
  assert.equal(deleted.text, '', 'DELETE 204 must have an empty body');
  expect(await request('GET', route), 404, 'Read deleted item');
  expect(await request('PUT', route, update), 404, 'PUT must not create a missing item');
  expect(await request('GET', route), 404, 'Missing PUT must not upsert');
  const deletedAgain = await request('DELETE', route);
  expect(deletedAgain, 204, 'Repeated delete');
  assert.equal(deletedAgain.text, '', 'Repeated DELETE 204 must have an empty body');
} catch (error) {
  failed = true;
  console.error(`FAIL: ${error.message}`);
} finally {
  for (const id of created) {
    try {
      const response = await request('DELETE', `/items/${id}`);
      expect(response, 204, `Cleanup ${id}`);
      assert.equal(response.text, '', 'Cleanup DELETE 204 must have an empty body');
    } catch (error) {
      failed = true;
      console.error(`CLEANUP FAILED (${id}): ${error.message}`);
    }
  }
  process.exitCode = failed ? 1 : 0;
}

if (!failed) console.log('PASS: health, CRUD, unchanged PUT, validation, missing IDs, and cleanup.');
