import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-test-'));
process.env.NODE_ENV = 'test';
process.env.WAFFLE_DB_PATH = path.join(dir, 'test.db');

let server: Server;
let base = '';
let admin = '';
let cart1 = '';
let cart2 = '';

async function call(token: string, method: string, url: string, body?: unknown) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const login = (identifier: string, password: string) => call('', 'POST', '/auth/login', { identifier, password });
const stock = async (sku: string) => (await call(admin, 'GET', '/hq/inventory')).body.find((m: any) => m.sku === sku);
const place = (token: string, material_id: number, quantity: number, extra = {}) =>
  call(token, 'POST', '/hq/orders', { items: [{ material_id, quantity }], ...extra });
const move = (token: string, id: number, status: string, notes?: string) =>
  call(token, 'PATCH', `/hq/orders/${id}/status`, { status, notes });

/** Replaying every ledger row must give exactly the stock on hand. */
async function assertLedgerBalances() {
  const materials = (await call(admin, 'GET', '/hq/inventory')).body;
  const movements = (await call(admin, 'GET', '/hq/inventory/movements')).body;
  for (const m of materials) {
    const rows = movements.filter((x: any) => x.material_id === m.id);
    const sum = (k: string) => Number(rows.reduce((t: number, r: any) => t + r[k], 0).toFixed(4));
    assert.equal(sum('physical_delta'), m.physical_quantity, `${m.name} physical`);
    assert.equal(sum('reserved_delta'), m.reserved_quantity, `${m.name} reserved`);
  }
}

before(async () => {
  const { app } = await import('../server/index');
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  admin = (await login('admin', 'admin123')).body.token;
  cart1 = (await login('WW-001', 'cart123')).body.token;
  cart2 = (await login('ww002', 'cart123')).body.token;
});
after(() => {
  server.close();
  server.closeAllConnections();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every branch signs in by branch ID and has exactly one login', async () => {
  for (const code of ['WW-001', 'WW-002', 'WW-003', 'WW-004']) assert.equal((await login(code, 'cart123')).status, 200, code);
  const branches = (await call(admin, 'GET', '/hq/branches')).body;
  assert.deepEqual(branches.map((b: any) => b.branch_code), ['WW-001', 'WW-002', 'WW-003', 'WW-004']);
  assert.equal((await login('warehouse', 'warehouse123')).status, 403);
  assert.equal((await call('garbage', 'GET', '/auth/me')).status, 401);
});

test('sample data is consistent: order times run forwards and the ledger balances', async () => {
  await assertLedgerBalances();
  for (const o of (await call(admin, 'GET', '/hq/orders')).body) {
    const times = [o.created_at, o.approved_at, o.preparing_at, o.dispatched_at, o.delivered_at].filter(Boolean);
    assert.deepEqual(times, [...times].sort(), o.order_number);
    assert.equal(o.history.at(-1).updated_status, o.status);
  }
});

test('an order reserves stock, and only dispatch removes it from the warehouse', async () => {
  const m = await stock('MAT-005');
  const order = (await place(cart1, m.id, 3)).body;
  let now = await stock('MAT-005');
  assert.deepEqual([now.physical_quantity, now.available_quantity], [m.physical_quantity, m.available_quantity - 3]);

  assert.equal((await move(admin, order.id, 'Dispatched')).status, 409, 'cannot skip approval and packing');
  assert.equal((await move(cart1, order.id, 'Approved')).status, 403, 'branch cannot approve');
  assert.equal((await move(admin, order.id, 'Approved')).status, 200);
  assert.equal((await move(admin, order.id, 'Preparing')).status, 200);
  assert.equal((await move(admin, order.id, 'Dispatched')).status, 200);
  now = await stock('MAT-005');
  assert.deepEqual([now.physical_quantity, now.reserved_quantity], [m.physical_quantity - 3, m.reserved_quantity]);

  assert.equal((await move(cart1, order.id, 'Cancelled')).status, 409, 'cannot cancel after dispatch');
  assert.equal((await move(cart2, order.id, 'Delivered')).status, 403, 'another branch cannot confirm it');
  assert.equal((await move(cart1, order.id, 'Delivered')).body.status, 'Delivered');
  await assertLedgerBalances();
});

test('cancel and reject give stock back, and reject needs a reason the branch can read', async () => {
  const m = await stock('MAT-009');
  const a = (await place(cart1, m.id, 2)).body;
  const b = (await place(cart1, m.id, 2)).body;
  assert.equal((await move(admin, a.id, 'Cancelled')).status, 403);
  assert.equal((await move(cart1, a.id, 'Cancelled')).status, 200);
  assert.equal((await move(admin, b.id, 'Rejected')).status, 400);
  assert.equal((await move(admin, b.id, 'Rejected', 'Delivery van is full')).status, 200);
  assert.equal((await stock('MAT-009')).available_quantity, m.available_quantity);
  const inbox = (await call(cart1, 'GET', '/hq/notifications')).body.notifications;
  assert.ok(inbox.some((n: any) => n.type === 'ORDER_REJECTED' && n.message.includes('Delivery van is full')));
  await assertLedgerBalances();
});

test('orders cannot oversell, use broken quantities, or half-succeed', async () => {
  const dark = await stock('MAT-003'); // 2 in stock
  const flour = await stock('MAT-005');
  const results = await Promise.all([place(cart1, dark.id, 2), place(cart2, dark.id, 2)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await place(cart1, flour.id, 1.37)).status, 400);
  assert.equal((await place(cart1, flour.id, -1)).status, 400);

  const mixed = await call(cart1, 'POST', '/hq/orders', {
    items: [{ material_id: flour.id, quantity: 1 }, { material_id: dark.id, quantity: 1 }],
  });
  assert.equal(mixed.status, 409);
  assert.equal((await stock('MAT-005')).reserved_quantity, flour.reserved_quantity, 'nothing reserved by a failed order');
  await assertLedgerBalances();
});

test('retrying the same submission does not order twice', async () => {
  const m = await stock('MAT-016');
  const first = await place(cart1, m.id, 1, { idempotency_key: 'retry-1' });
  const again = await place(cart1, m.id, 1, { idempotency_key: 'retry-1' });
  assert.equal(first.body.id, again.body.id);
  assert.equal((await stock('MAT-016')).available_quantity, m.available_quantity - 1);
  assert.equal((await place(cart2, m.id, 1, { idempotency_key: 'retry-1' })).status, 409, "never returns another branch's order");
});

test('low-stock alert fires once, when the threshold is crossed', async () => {
  const m = await stock('MAT-008'); // 14 in stock, threshold 4
  await place(cart1, m.id, 10);
  await place(cart1, m.id, 1);
  const alerts = (await call(admin, 'GET', '/hq/notifications')).body.notifications.filter((n: any) => n.related_material_id === m.id);
  assert.equal(alerts.length, 1);
});

test('stock edits are validated', async () => {
  const m = await stock('MAT-001'); // 10 bottles, 5 reserved
  const adjust = (delta: unknown, reason = 'Recount') => call(admin, 'POST', `/hq/inventory/${m.id}/adjust`, { delta, reason });
  assert.equal((await adjust(-6)).status, 409, 'cannot go below reserved');
  assert.equal((await adjust(-0.5)).status, 400, 'no half bottles');
  assert.equal((await adjust(-1, '')).status, 400, 'reason required');
  assert.equal((await call(admin, 'PUT', `/hq/inventory/${m.id}`, { unit: 'Kilograms' })).status, 409);
  assert.equal((await call(admin, 'PUT', `/hq/inventory/${m.id}`, { quantity_increment: -5 })).status, 400);
  assert.equal((await call(cart1, 'POST', `/hq/inventory/${m.id}/add-stock`, { quantity: 5 })).status, 403);
  const asBranch = (await call(cart1, 'GET', '/hq/inventory')).body[0];
  for (const secret of ['internal_cost', 'physical_quantity', 'reserved_quantity']) assert.ok(!(secret in asBranch), secret);
});

test('an archived material disappears for branches and can be restored', async () => {
  const m = await stock('MAT-015');
  await call(admin, 'PUT', `/hq/inventory/${m.id}`, { is_active: false });
  assert.ok(!(await call(cart1, 'GET', '/hq/inventory')).body.some((x: any) => x.id === m.id));
  assert.equal((await place(cart1, m.id, 1)).status, 409);
  await call(admin, 'PUT', `/hq/inventory/${m.id}`, { is_active: true });
  assert.equal((await place(cart1, m.id, 1)).status, 201);
});

test('saving some settings leaves the others alone', async () => {
  const before = (await call(admin, 'GET', '/settings')).body;
  const saved = (await call(admin, 'PUT', '/settings', { phone: '12345' })).body;
  assert.deepEqual([saved.phone, saved.gstin, saved.receipt_footer], ['12345', before.gstin, before.receipt_footer]);
});

test('branch IDs, usernames and emails cannot collide, and deactivation ends the session', async () => {
  const body = { name: 'Cart 05', location: 'Beach', contact_person: 'Sana', username: 'ww005', password: 'secret1' };
  assert.equal((await call(admin, 'POST', '/hq/branches', { ...body, username: 'ww-002' })).status, 409);
  const created = (await call(admin, 'POST', '/hq/branches', body)).body;
  assert.equal(created.branch_code, 'WW-005');
  const token = (await login('WW-005', 'secret1')).body.token;
  await call(admin, 'PUT', `/hq/branches/${created.id}`, { status: 'Inactive' });
  assert.equal((await call(token, 'GET', '/auth/me')).status, 401);
  assert.equal((await login('WW-005', 'secret1')).status, 403);
});
