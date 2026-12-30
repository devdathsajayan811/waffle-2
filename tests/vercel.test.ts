import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startFakeTurso } from './helpers/fakeTurso';

/** The app as Vercel runs it: several copies at once, no disk, and an online database. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-vercel-'));
const PASSWORD = 'first-real-password';
const TOKEN = 'test-token';
let turso: Awaited<ReturnType<typeof startFakeTurso>>;
let a = '';
let b = '';
let admin = '';
let cart = '';
const copies: ChildProcess[] = [];

async function startCopy(changes: Record<string, string> = {}): Promise<string> {
  const env: NodeJS.ProcessEnv = {
    ...process.env, NODE_ENV: 'production', VERCEL: '1', TURSO_DATABASE_URL: turso.url, TURSO_AUTH_TOKEN: TOKEN,
    JWT_SECRET: 'k'.repeat(40), ADMIN_PASSWORD: PASSWORD, TRUST_PROXY: '', ALLOWED_ORIGINS: '',
    WAFFLE_DB_PATH: path.join(dir, 'must-not-exist.db'), ...changes,
  };
  const copy = spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/vercelCopy.ts'], { env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let errors = '';
  copy.stderr!.on('data', (d) => (errors += d));
  copies.push(copy);
  return new Promise((resolve, reject) => {
    copy.once('message', (port) => resolve(`http://127.0.0.1:${port}/api`));
    copy.once('exit', () => reject(new Error(errors)));
  });
}
async function call(base: string, token: string, method: string, url: string, body?: unknown, headers = {}) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const login = (base: string, identifier: string, password: string, ip = '203.0.113.7') =>
  call(base, '', 'POST', '/auth/login', { identifier, password }, { 'x-forwarded-for': ip });
const place = (base: string, material_id: number, quantity: number, extra = {}) =>
  call(base, cart, 'POST', '/hq/orders', { items: [{ material_id, quantity }], ...extra });
const addMaterial = async (name: string, initial_stock: number) =>
  (await call(a, admin, 'POST', '/hq/inventory', { name, category: 'Dairy', unit: 'Pieces', initial_stock })).body;
const material = async (id: number) => (await call(b, admin, 'GET', '/hq/inventory')).body.find((m: any) => m.id === id);

before(async () => {
  turso = await startFakeTurso(path.join(dir, 'online.db'), TOKEN);
  [a, b] = await Promise.all([startCopy(), startCopy()]);
});
after(async () => {
  await Promise.all(copies.map((c) => new Promise((r) => (c.exitCode === null ? (c.once('exit', r), c.kill()) : r(0)))));
  turso.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('two copies starting together set up one empty shop', async () => {
  const health = await Promise.all([call(a, '', 'GET', '/health'), call(b, '', 'GET', '/health')]);
  assert.deepEqual(health.map((h) => [h.status, h.body.realtime]), [[200, 'polling'], [200, 'polling']]);
  assert.equal((await login(a, 'admin', 'admin123')).status, 401, 'no demo password');
  const signedIn = await login(a, 'admin', PASSWORD);
  assert.equal(signedIn.status, 200);
  admin = signedIn.body.token;
  assert.deepEqual((await call(b, admin, 'GET', '/hq/inventory')).body, [], 'a sign-in from one copy works on the other');
  assert.equal((await call(b, admin, 'GET', '/settings/backups')).body.online, true);
  assert.ok(!fs.existsSync(path.join(dir, 'must-not-exist.db')), 'nothing is kept on the server');

  const branch = { name: 'Cart A', location: 'Beach', contact_person: 'Sana', username: 'carta', password: 'a-real-one', ownership: 'OWN' };
  assert.equal((await call(a, admin, 'POST', '/hq/branches', branch)).status, 201);
  cart = (await login(b, 'WW-001', 'a-real-one')).body.token;
});

test('orders sent to different copies at the same moment never oversell', async () => {
  const milk = await addMaterial('Milk', 5);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => place(i % 2 ? a : b, milk.id, 1)));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [...Array(5).fill(201), ...Array(7).fill(409)]);
  assert.equal(new Set(results.filter((r) => r.status === 201).map((r) => r.body.order_number)).size, 5, 'each has its own number');
  const now = await material(milk.id);
  assert.deepEqual([now.physical_quantity, now.reserved_quantity, now.available_quantity], [5, 5, 0]);

  const moves = (await call(a, admin, 'GET', `/hq/inventory/movements?material_id=${milk.id}`)).body;
  assert.equal(moves.reduce((t: number, m: any) => t + m.reserved_delta, 0), 5, 'the ledger agrees');
});

test('a double-click that reaches two copies orders once', async () => {
  const eggs = await addMaterial('Eggs', 10);
  const [x, y] = await Promise.all([a, b].map((base) => place(base, eggs.id, 2, { idempotency_key: 'same-click' })));
  assert.deepEqual([x.status, y.status].sort(), [200, 201]);
  assert.equal(x.body.id, y.body.id);
  assert.equal((await material(eggs.id)).reserved_quantity, 2);
});

test('a failed order leaves nothing behind, and an order can go all the way through', async () => {
  const [flour, salt] = [await addMaterial('Flour', 10), await addMaterial('Salt', 1)];
  const both = [{ material_id: flour.id, quantity: 2 }, { material_id: salt.id, quantity: 2 }];
  const count = async () => (await call(b, admin, 'GET', '/hq/orders')).body.length;
  const before = await count();
  assert.equal((await call(a, cart, 'POST', '/hq/orders', { items: both })).status, 409);
  assert.equal((await material(flour.id)).reserved_quantity, 0);
  assert.equal(await count(), before);

  const order = (await place(a, flour.id, 3)).body;
  for (const [i, status] of ['Approved', 'Preparing', 'Dispatched'].entries()) {
    assert.equal((await call(i % 2 ? a : b, admin, 'PATCH', `/hq/orders/${order.id}/status`, { status })).status, 200, status);
  }
  const done = await call(a, cart, 'PATCH', `/hq/orders/${order.id}/status`, { status: 'Delivered' });
  assert.deepEqual([done.body.status, done.body.items.length, done.body.history.length], ['Delivered', 1, 5]);
  assert.deepEqual([(await material(flour.id)).physical_quantity, (await material(flour.id)).reserved_quantity], [7, 0]);
});

test('a page connected to one copy can tell that something changed on the other', async () => {
  const version = async (base: string) => (await call(base, '', 'GET', '/health')).body.version;
  const start = await version(b);
  assert.equal(await version(b), start, 'asking changes nothing');
  await addMaterial('Butter', 4);
  assert.ok((await version(b)) > start);
});

test('data outlives every copy of the server', async () => {
  const fresh = await startCopy();
  const names = (await call(fresh, admin, 'GET', '/hq/inventory')).body.map((m: any) => m.name).sort();
  assert.deepEqual(names, ['Butter', 'Eggs', 'Flour', 'Milk', 'Salt']);
});

test('when the database is unreachable people see an error, stay signed in, and it recovers', async () => {
  turso.setDown(true);
  const failed = await call(a, admin, 'GET', '/auth/me');
  turso.setDown(false);
  assert.equal(failed.status, 500, 'not 401, which would sign them out');
  assert.equal((await call(a, admin, 'GET', '/auth/me')).status, 200);
});

test('a missing setting is named instead of failing mysteriously', async () => {
  const bare = await startCopy({ TURSO_DATABASE_URL: '', JWT_SECRET: '' });
  const { status, body } = await call(bare, '', 'GET', '/health');
  assert.equal(status, 503);
  assert.match(body.error, /TURSO_DATABASE_URL, JWT_SECRET/);
  assert.doesNotMatch(body.error, /TURSO_AUTH_TOKEN/);
});

test('pages served by Vercel carry the same protection as the server gives', async () => {
  const sent = (await fetch(`${a}/health`)).headers;
  const rule = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers[0].headers;
  for (const { key, value } of rule) assert.equal(sent.get(key), value, key);
});

test('wrong passwords are counted across copies, even when sent all at once', async () => {
  const ip = '198.51.100.9';
  const guesses = await Promise.all(Array.from({ length: 30 }, (_, i) => login(i % 2 ? a : b, 'WW-001', 'wrong', ip)));
  assert.equal(guesses.filter((g) => g.status === 401).length <= 10, true, 'at most 10 are ever checked');
  assert.equal(guesses.some((g) => g.status === 429), true);
  assert.equal((await login(a, 'WW-001', 'a-real-one')).status, 200, 'the owner, elsewhere, is not locked out');
  assert.equal(turso.openStreams(), 0, 'no connection is left open');
});
