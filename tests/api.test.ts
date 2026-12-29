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
after(async () => {
  server.close();
  server.closeAllConnections();
  (await import('../server/db')).closeDb();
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

test('shelf counts save together, and never over a change made meanwhile', async () => {
  const [a, b] = [await stock('MAT-005'), await stock('MAT-009')];
  const row = (m: any, counted: unknown, expected = m.physical_quantity, reason = 'Miscounted') => ({ material_id: m.id, counted, expected, reason });
  const save = (counts: unknown, token = admin) => call(token, 'POST', '/hq/inventory/counts', { counts });

  assert.equal((await save([row(a, a.physical_quantity + 1)], cart1)).status, 403);
  assert.equal((await save([])).status, 400);
  assert.equal((await save([row(a, a.physical_quantity + 1, a.physical_quantity, '')])).status, 400, 'reason required');
  assert.equal((await save([row(a, -1)])).status, 400);
  assert.equal((await save([row(a, 1), row(a, 2)])).status, 400, 'the same ingredient twice');

  // A delivery of b arrives while someone is counting
  await call(admin, 'POST', `/hq/inventory/${b.id}/add-stock`, { quantity: 3 });
  const refused = await save([row(a, a.physical_quantity + 1), row(b, b.physical_quantity + 1)]);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body.conflicts.map((c: any) => [c.material_id, c.physical_quantity]), [[b.id, b.physical_quantity + 3]]);
  assert.ok(refused.body.conflicts[0].changed_by && refused.body.conflicts[0].changed_at);
  assert.equal((await stock(a.sku)).physical_quantity, a.physical_quantity, 'nothing is saved when one count is stale');

  assert.equal((await save([row(a, a.physical_quantity + 1), row(b, b.physical_quantity + 1, b.physical_quantity + 3)])).status, 200);
  const after = await stock(a.sku);
  assert.equal(after.physical_quantity, a.physical_quantity + 1);
  assert.equal((await stock(b.sku)).physical_quantity, b.physical_quantity + 1);
  assert.ok(after.last_change_by && after.last_change_at);
  const asBranch = (await call(cart1, 'GET', '/hq/inventory')).body[0];
  for (const secret of ['last_change_at', 'last_change_by']) assert.ok(!(secret in asBranch), secret);
});

test('an archived material disappears for branches and can be restored', async () => {
  const m = await stock('MAT-015');
  await call(admin, 'PUT', `/hq/inventory/${m.id}`, { is_active: false });
  assert.ok(!(await call(cart1, 'GET', '/hq/inventory')).body.some((x: any) => x.id === m.id));
  assert.equal((await place(cart1, m.id, 1)).status, 409);
  await call(admin, 'PUT', `/hq/inventory/${m.id}`, { is_active: true });
  assert.equal((await place(cart1, m.id, 1)).status, 201);
});

test('resetting a password signs that branch out everywhere, and changing your own keeps this device', async () => {
  const signIn = async (password: string) => (await login('WW-003', password)).body.token;
  const me = async (token: string) => (await call(token, 'GET', '/auth/me')).status;
  const old = await signIn('cart123');
  await call(admin, 'POST', '/hq/branches/3/reset-password', { new_password: 'reset-one' });
  assert.equal(await me(old), 401);
  assert.equal(await me(cart1), 200, 'other branches are unaffected');

  const [phone, laptop] = [await signIn('reset-one'), await signIn('reset-one')];
  const changed = await call(phone, 'POST', '/auth/change-password', {
    currentPassword: 'reset-one', newPassword: 'my-own-one', confirmPassword: 'my-own-one',
  });
  assert.deepEqual([await me(phone), await me(laptop), await me(changed.body.token)], [401, 401, 200]);

  // Switching a branch off and on again must not bring old sessions back
  await call(admin, 'PUT', '/hq/branches/3', { status: 'Inactive' });
  await call(admin, 'PUT', '/hq/branches/3', { status: 'Active' });
  assert.equal(await me(changed.body.token), 401);
});

test('login tokens are refused in addresses; the live stream takes a ticket that works once', async () => {
  assert.equal((await fetch(`${base}/hq/orders?token=${cart1}`)).status, 401);
  assert.equal((await fetch(`${base}/hq/events?token=${cart1}`)).status, 401);
  assert.equal((await call('', 'POST', '/auth/stream-ticket')).status, 401);

  const { ticket } = (await call(cart2, 'POST', '/auth/stream-ticket')).body;
  assert.equal((await fetch(`${base}/hq/orders?ticket=${ticket}`)).status, 401, 'a ticket opens nothing else');
  const stream = await fetch(`${base}/hq/events?ticket=${ticket}`);
  assert.equal(stream.status, 200);
  assert.equal((await fetch(`${base}/hq/events?ticket=${ticket}`)).status, 401, 'used up');

  // A password reset hangs up the stream; without that, reading to the end would never finish
  await call(admin, 'POST', '/hq/branches/2/reset-password', { new_password: 'reset-two' });
  assert.match(await stream.text(), /event: connected/);
  cart2 = (await login('WW-002', 'reset-two')).body.token;
});

test('other websites get no access, pages carry security headers, and errors keep details private', async () => {
  const res = await fetch(`${base}/health`, { headers: { origin: 'https://evil.example' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  const bad = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
  assert.equal(bad.status, 400);
  assert.doesNotMatch(await bad.text(), /JSON|position/);
});

test('saving some settings leaves the others alone', async () => {
  const before = (await call(admin, 'GET', '/settings')).body;
  const saved = (await call(admin, 'PUT', '/settings', { phone: '022 1234 5678' })).body;
  assert.deepEqual([saved.phone, saved.gstin, saved.receipt_footer], ['022 1234 5678', before.gstin, before.receipt_footer]);
});

test('branch IDs, usernames and emails cannot collide, and deactivation ends the session', async () => {
  const body = { name: 'Cart 05', location: 'Beach', contact_person: 'Sana', username: 'ww005', password: 'secret1', ownership: 'OWN' };
  assert.equal((await call(admin, 'POST', '/hq/branches', { ...body, username: 'ww-002' })).status, 409);
  const created = (await call(admin, 'POST', '/hq/branches', body)).body;
  assert.equal(created.branch_code, 'WW-005');
  const token = (await login('WW-005', 'secret1')).body.token;
  await call(admin, 'PUT', `/hq/branches/${created.id}`, { status: 'Inactive' });
  assert.equal((await call(token, 'GET', '/auth/me')).status, 401);
  assert.equal((await login('WW-005', 'secret1')).status, 403);
});

// Last, because it uses up this address's wrong-password allowance
test('wrong passwords are limited per account, then per address', async () => {
  assert.equal((await login('WW-004', 'cart123')).status, 200);
  // Different names for one account share a count
  for (let i = 0; i < 10; i++) assert.equal((await login(i % 2 ? 'WW-004' : 'ww004', 'wrong')).status, 401);
  assert.equal((await login('WW-004', 'cart123')).status, 429, 'even the right password has to wait');
  assert.equal((await login('admin', 'admin123')).status, 200, 'other accounts still work');

  const statuses: number[] = [];
  for (let i = 0; i < 50; i++) statuses.push((await login(`nobody-${i}`, 'wrong')).status);
  assert.equal(statuses.at(-1), 429);
  assert.equal((await login('admin', 'admin123')).status, 429);
  assert.equal((await call(admin, 'GET', '/auth/me')).status, 200, 'people already signed in carry on');
});
