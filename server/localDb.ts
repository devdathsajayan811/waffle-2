import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { listBackups } from './backup.js';
import type { Driver, Queries, RunResult } from './db.js';
import { dbPath } from './paths.js';
import { demoLoginsAllowed } from './security.js';

/** A database file on this computer: used for development, the tests, and any server with a permanent disk. */
export function openLocal(): Driver {
  const db = openFile();

  const queries: Queries = {
    all: async (sql, params) => db.prepare(sql).all(...params) as any[],
    get: async (sql, params) => db.prepare(sql).get(...params),
    run: async (sql, params): Promise<RunResult> => {
      const result = db.prepare(sql).run(...params);
      return { lastInsertRowid: Number(result.lastInsertRowid), changes: result.changes };
    },
    exec: async (sql) => void db.exec(sql),
  };

  // There is one connection, so anything sent while a transaction is open would become part of it. Everyone takes turns.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work);
    last = mine.catch(() => {});
    return mine;
  };

  return {
    all: (sql, params) => inTurn(() => queries.all(sql, params)),
    get: (sql, params) => inTurn(() => queries.get(sql, params)),
    run: (sql, params) => inTurn(() => queries.run(sql, params)),
    exec: (sql) => inTurn(() => queries.exec(sql)),
    transaction: (work) =>
      inTurn(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const result = await work(queries);
          db.exec('COMMIT');
          return result;
        } catch (err) {
          if (db.inTransaction) db.exec('ROLLBACK');
          throw err;
        }
      }),
    close: () => void db.close(),
  };
}

function openFile(): Database.Database {
  const exists = fs.existsSync(dbPath);
  if (!exists) {
    // An empty shop would hide the problem, and new orders would then pile up in the wrong file
    if (!demoLoginsAllowed && listBackups().length > 0) {
      throw new Error(`The database ${dbPath} is missing, but there are backups. Run "npm run restore -- latest", then start again.`);
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    console.log(`Creating a new database at ${dbPath}`);
  }
  let db: Database.Database | undefined;
  try {
    db = new Database(dbPath, { timeout: 5000 });
    // Every finished change is on the disk before the person is told it worked, even if the power fails
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
    // Off while old tables are rebuilt; initDb() turns it on
    db.pragma('foreign_keys = OFF');
    const check = db.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new Error(String(check));
    return db;
  } catch (err) {
    db?.close();
    throw new Error(
      `Could not open the database ${dbPath} (${err instanceof Error ? err.message : err}). Nothing was changed. If it is damaged, run "npm run restore -- latest", then start again.`
    );
  }
}
