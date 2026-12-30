import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { backupDir, dbPath, pendingRestorePath } from './paths.js';

const DAY = 24 * 60 * 60 * 1000;
const KEEP = 14;
const NAME = /^waffle-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.db$/;

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

export interface Backup {
  name: string;
  createdAt: string;
  size: number;
}

/** Newest first. */
export function listBackups(): Backup[] {
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .flatMap((name) => {
      const m = NAME.exec(name);
      if (!m) return [];
      const createdAt = `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`;
      return [{ name, createdAt, size: fs.statSync(path.join(backupDir, name)).size }];
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

/** Throws unless the file is an undamaged Waffle HQ database. */
export function assertGoodDatabase(file: string) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const result = db.pragma('integrity_check', { simple: true });
    if (result !== 'ok') throw new Error(`The file is damaged: ${result}`);
    if (!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'`).get()) {
      throw new Error('The file is not a Waffle HQ database.');
    }
  } finally {
    db.close();
  }
}

/** Flush to the disk itself, so a power cut can't leave a half-written file. */
function flush(file: string) {
  const fd = fs.openSync(file, 'r+');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** Copies a database, even one in use, into a single checked file. `to` appears only once the copy is known to be good. */
async function copyDatabase(from: string, to: string) {
  const partial = `${to}.partial`;
  fs.rmSync(partial, { force: true });
  try {
    const source = new Database(from, { fileMustExist: true, timeout: 5000 });
    try {
      await source.backup(partial);
    } finally {
      source.close();
    }
    // Without this the copy would need a -wal companion file
    const copy = new Database(partial);
    try {
      copy.pragma('journal_mode = DELETE');
    } finally {
      copy.close();
    }
    assertGoodDatabase(partial);
    flush(partial);
    fs.renameSync(partial, to);
  } catch (err) {
    fs.rmSync(partial, { force: true });
    throw err;
  }
}

export async function createBackup(): Promise<Backup> {
  fs.mkdirSync(backupDir, { recursive: true });
  const name = `waffle-${stamp()}.db`;
  await copyDatabase(dbPath, path.join(backupDir, name));
  // Only after a good new one exists
  for (const old of listBackups().slice(KEEP)) fs.rmSync(path.join(backupDir, old.name), { force: true });
  return listBackups().find((b) => b.name === name)!;
}

export async function backupIfDue(): Promise<Backup | null> {
  const last = listBackups()[0];
  if (last && Date.now() - Date.parse(last.createdAt) < DAY) return null;
  const made = await createBackup();
  console.log(`Backup saved: ${path.join(backupDir, made.name)}`);
  return made;
}

/** Checks hourly, so a restart or a sleeping computer only delays a backup and never skips a day. */
export function scheduleBackups(onFailure: (err: unknown) => void) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await backupIfDue();
    } catch (err) {
      onFailure(err);
    } finally {
      running = false;
    }
  }, 60 * 60 * 1000);
  timer.unref();
}

/** Puts a checked copy of a backup in place for the next start. Safe while the server is running. */
export async function stageRestore(which: string): Promise<string> {
  const name = which === 'latest' ? listBackups()[0]?.name : which;
  if (!name) throw new Error('There are no backups yet.');
  // A name from the backup folder, or a path to a file kept somewhere else
  const file = [path.join(backupDir, name), path.resolve(name)].find((f) => fs.existsSync(f));
  if (!file) throw new Error(`No backup called ${name}. Run "npm run restore" to see the list.`);
  await copyDatabase(file, pendingRestorePath);
  return file;
}

export function cancelRestore(): boolean {
  const staged = fs.existsSync(pendingRestorePath);
  fs.rmSync(pendingRestorePath, { force: true });
  return staged;
}

/** At startup, before the database is opened. The replaced database is kept in the backup folder. */
export function applyPendingRestore() {
  if (!fs.existsSync(pendingRestorePath)) return;
  assertGoodDatabase(pendingRestorePath);
  fs.mkdirSync(backupDir, { recursive: true });
  const kept = path.join(backupDir, `before-restore-${stamp()}.db`);
  // Recent changes may still be in the companion files, so they travel together
  for (const suffix of ['-wal', '-shm', '']) {
    if (fs.existsSync(dbPath + suffix)) fs.copyFileSync(dbPath + suffix, kept + suffix);
  }
  for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });
  fs.renameSync(pendingRestorePath, dbPath);
  console.log(`Backup restored. The database it replaced is kept at ${kept}`);
}
