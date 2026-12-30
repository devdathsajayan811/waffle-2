import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

/** What happens to the data when things go wrong: crashes, damaged files, failed saves, restores. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-storage-'));
const dbFile = path.join(dir, 'shop.db');
const backups = path.join(dir, 'backups');
const PORT = 6100 + (process.pid % 200);
const base = `http://localhost:${PORT}/api`;
const PASSWORD = 'first-real-password';
const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(PORT), WAFFLE_DB_PATH: dbFile, ADMIN_PASSWORD: PASSWORD, JWT_SECRET: 'x'.repeat(40) };
for (const k of ['NODE_ENV', 'VERCEL', 'NOW_BUILDER', 'WAFFLE_BACKUP_DIR']) env[k] = '';

let server: ChildProcess | undefined;
let admin = '';
let output = '';

/** Resolves true once it answers, or false if it gave up and exited. */
async function start(): Promise<boolean> {
  output = '';
  server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout!.on('data', (d) => (output += d));
  server.stderr!.on('data', (d) => (output += d));
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) return false;
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) {
      admin = (await call('POST', '/auth/login', { identifier: 'admin', password: PASSWORD })).body.token;
      return true;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start: ${output}`);
}
/** No warning and no chance to tidy up, like a power cut. */
async function crash() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const gone = new Promise((r) => server!.once('exit', r));
  server.kill('SIGKILL');
  await gone;
}
async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(admin && { authorization: `Bearer ${admin}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const command = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'server/backupCli.ts', ...args], { env, encoding: 'utf8' });
  return { code: r.status, text: r.stdout + r.stderr };
};
const add = (name: string) => call('POST', '/hq/inventory', { name, category: 'Dairy', unit: 'Pieces', initial_stock: 5 });
const names = async () => (await call('GET', '/hq/inventory')).body.map((m: any) => m.name).sort();
const files = () => fs.readdirSync(backups).filter((f) => /^waffle-.*\.db$/.test(f));

before(async () => assert.equal(await start(), true));
after(async () => {
  await crash();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a saved change survives the server being killed the moment after', async () => {
  assert.equal((await add('Milk')).status, 201);
  await crash();
  assert.equal(await start(), true);
  assert.deepEqual(await names(), ['Milk']);
});

test('a change that cannot be saved is reported as failed, not as done', async () => {
  const other = new Database(dbFile);
  other.exec('BEGIN IMMEDIATE'); // holds the database, so nothing else can write
  const { status } = await add('Never saved');
  other.exec('ROLLBACK');
  other.close();
  assert.equal(status, 500);
  assert.deepEqual(await names(), ['Milk']);
  assert.equal((await add('Butter')).status, 201, 'and it recovers');
});

test('a backup can be made while the shop is open, and restored later without losing the newer data', async () => {
  assert.equal(command('backup').code, 0);
  await add('Added after the backup');
  const staged = command('restore', 'latest');
  assert.equal(staged.code, 0, staged.text);
  assert.equal((await names()).length, 3, 'nothing changes until the restart');

  await crash();
  assert.equal(await start(), true);
  assert.deepEqual(await names(), ['Butter', 'Milk']);

  const kept = fs.readdirSync(backups).find((f) => /^before-restore-.*\.db$/.test(f))!;
  assert.equal(command('restore', kept).code, 0);
  await crash();
  assert.equal(await start(), true);
  assert.deepEqual(await names(), ['Added after the backup', 'Butter', 'Milk'], 'a restore can itself be undone');
});

test('a restore can be cancelled, and a damaged or unknown backup is refused', async () => {
  assert.equal(command('restore', 'latest').code, 0);
  assert.match(command('restore', 'cancel').text, /cancelled/);
  const bad = path.join(dir, 'bad.db');
  fs.writeFileSync(bad, 'this is not a database '.repeat(500));
  assert.equal(command('restore', bad).code, 1);
  assert.equal(command('restore', 'nothing.db').code, 1);
  assert.ok(!fs.existsSync(`${dbFile}.restore`));
});

test('only the newest 14 daily backups are kept', async () => {
  for (let day = 1; day <= 20; day++) {
    fs.copyFileSync(path.join(backups, files()[0]), path.join(backups, `waffle-2020-01-${String(day).padStart(2, '0')}T00-00-00-000Z.db`));
  }
  assert.equal(command('backup').code, 0);
  assert.equal(files().length, 14);
  assert.ok(!files().includes('waffle-2020-01-01T00-00-00-000Z.db'));
  const { count, last } = (await call('GET', '/settings/backups')).body;
  assert.equal(count, 14);
  assert.ok(Date.now() - Date.parse(last) < 60_000);
});

test('a missing or damaged database stops the server instead of opening an empty shop', async () => {
  await crash();
  const damaged = 'garbage '.repeat(2000);
  for (const suffix of ['-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
  fs.writeFileSync(dbFile, damaged);
  assert.equal(await start(), false);
  assert.match(output, /npm run restore/);
  assert.equal(fs.readFileSync(dbFile, 'utf8'), damaged, 'the damaged file is left for rescue');

  fs.rmSync(dbFile);
  assert.equal(await start(), false);
  assert.match(output, /missing/);

  assert.equal(command('restore', 'latest').code, 0);
  assert.equal(await start(), true);
  assert.deepEqual(await names(), ['Added after the backup', 'Butter', 'Milk']);
});
