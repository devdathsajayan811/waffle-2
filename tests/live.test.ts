import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';

/** Runs the server the way a plain host does (`npm start`): no NODE_ENV, no --demo. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-live-'));
const PORT = 5000 + 700 + (process.pid % 200);
const base = `http://localhost:${PORT}/api`;
let server: ChildProcess | undefined;

async function start(env: Record<string, string> = {}, args: string[] = []) {
  await stop();
  const clean: NodeJS.ProcessEnv = { ...process.env, PORT: String(PORT), WAFFLE_DB_PATH: path.join(dir, 'live.db'), TRUST_PROXY: '', ALLOWED_ORIGINS: '' };
  // An empty value also stops a developer's own .env from filling these in
  for (const k of ['NODE_ENV', 'VERCEL', 'NOW_BUILDER', 'JWT_SECRET', 'ADMIN_PASSWORD']) clean[k] = '';
  server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', ...args], { env: { ...clean, ...env }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server!.once('exit', r));
  server.kill();
  await gone;
}
async function call(token: string, method: string, url: string, body?: unknown) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const login = (identifier: string, password: string) => call('', 'POST', '/auth/login', { identifier, password });

// A database that was first used in development, demo passwords and all
before(() => start({}, ['--demo']));
after(async () => {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('demo logins work in development', async () => {
  assert.equal((await login('admin', 'admin123')).status, 200);
  assert.equal((await login('WW-001', 'cart123')).status, 200);
});

test('--demo cannot switch them on in production', async () => {
  await start({ NODE_ENV: 'production' }, ['--demo']);
  assert.equal((await login('admin', 'admin123')).status, 403);
});

test('a live server refuses every demo login and a token forged with a key from the source code', async () => {
  await start();
  assert.equal((await login('admin', 'admin123')).status, 403);
  for (const code of ['WW-001', 'WW-002', 'WW-003', 'WW-004']) assert.equal((await login(code, 'cart123')).status, 403, code);
  for (const [u, p] of [['staff', 'staff123'], ['rahul', 'staff123'], ['warehouse', 'warehouse123'], ['manager', 'manager123']])
    assert.notEqual((await login(u, p)).status, 200, u);

  for (const key of ['waffle_wisk_secret_key_2026_super_secure', 'waffle-hq-development-only']) {
    for (const id of [1, 2, 3, 4, 5, 6]) assert.equal((await call(jwt.sign({ id, role: 'ADMIN' }, key), 'GET', '/auth/me')).status, 401);
  }
});

test('ADMIN_PASSWORD gives the admin a way in, but not if it is a demo password', async () => {
  await start({ ADMIN_PASSWORD: 'warehouse123' });
  assert.equal((await login('admin', 'warehouse123')).status, 401);

  await start({ ADMIN_PASSWORD: 'first-real-password' });
  const { status, body } = await login('admin', 'first-real-password');
  assert.equal(status, 200);

  const branch = (await call(body.token, 'GET', '/hq/branches')).body.find((b: any) => b.branch_code === 'WW-001');
  const reset = (new_password: string) => call(body.token, 'POST', `/hq/branches/${branch.id}/reset-password`, { new_password });
  assert.equal((await reset('cart123')).status, 400);
  assert.equal((await reset('cart-one-real')).status, 200);
  assert.equal((await login('WW-001', 'cart-one-real')).status, 200);

  const change = (newPassword: string) =>
    call(body.token, 'POST', '/auth/change-password', { currentPassword: 'first-real-password', newPassword, confirmPassword: newPassword });
  assert.equal((await change('admin123')).status, 400);
  assert.equal((await change('my-own-password')).status, 200);
});

test("ADMIN_PASSWORD never overwrites the admin's own password", async () => {
  await start({ ADMIN_PASSWORD: 'first-real-password' });
  assert.equal((await login('admin', 'first-real-password')).status, 401);
  assert.equal((await login('admin', 'my-own-password')).status, 200);
});

test('a new live site starts with an admin and no sample data', async () => {
  await start({ WAFFLE_DB_PATH: path.join(dir, 'fresh', 'shop.db'), ADMIN_PASSWORD: 'first-real-password' });
  const { status, body } = await login('admin', 'first-real-password');
  assert.equal(status, 200);
  for (const url of ['/hq/branches', '/hq/inventory', '/hq/orders']) assert.deepEqual((await call(body.token, 'GET', url)).body, [], url);
  assert.deepEqual([body.settings.gstin, body.settings.phone, body.settings.address], ['', '', '']);
  const branch = { name: 'Cart A', location: 'Beach', contact_person: 'Sana', username: 'carta', password: 'a-real-one', ownership: 'OWN' };
  assert.equal((await call(body.token, 'POST', '/hq/branches', branch)).status, 201);
});
