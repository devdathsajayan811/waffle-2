// The /web build talks plain HTTPS and has no compiled parts, so it runs on any serverless host
import { createClient, type InStatement, type Client, type ResultSet, type Transaction } from '@libsql/client/web';
import type { Driver, Queries } from './db.js';

/** Another request is saving at this moment. Nothing has been written yet, so trying again is safe. */
const isBusy = (err: any) => /SQLITE_BUSY|database is locked/i.test(`${err?.code} ${err?.message}`);
const WAIT_MS = 5000;

const toRows = (r: ResultSet) => r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));

function queriesOn(target: { execute(stmt: InStatement): Promise<ResultSet>; executeMultiple(sql: string): Promise<void> }): Queries {
  return {
    all: async (sql, args) => toRows(await target.execute({ sql, args })),
    get: async (sql, args) => toRows(await target.execute({ sql, args }))[0],
    run: async (sql, args) => {
      const r = await target.execute({ sql, args });
      return { lastInsertRowid: Number(r.lastInsertRowid ?? 0), changes: r.rowsAffected };
    },
    exec: (sql) => target.executeMultiple(sql),
  };
}

/** Waits for a turn when someone else is saving. */
async function whenFree<T>(work: () => Promise<T>): Promise<T> {
  const giveUpAt = Date.now() + WAIT_MS;
  for (;;) {
    try {
      return await work();
    } catch (err) {
      if (!isBusy(err) || Date.now() > giveUpAt) throw err;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80));
    }
  }
}

/** An online Turso database, shared by every copy of the server. */
export function openTurso(url: string, authToken?: string): Driver {
  const client = createClient({ url, authToken });

  const single = queriesOn({
    execute: (stmt) => whenFree(() => client.execute(stmt)),
    executeMultiple: (sql) => whenFree(() => client.executeMultiple(sql)),
  });

  return {
    ...single,
    async transaction(work) {
      // "write" takes the lock at the start, so stock that was read can't change before it is saved
      const tx = await whenFree(() => openWrite(client));
      try {
        const result = await work(queriesOn(tx));
        await tx.commit();
        return result;
      } finally {
        // Undoes everything unless the commit above finished
        tx.close();
      }
    },
    close: () => client.close(),
  };
}

/** The client only sends BEGIN with the first query, so send one now: from here on the lock is held. */
async function openWrite(client: Client): Promise<Transaction> {
  const tx = await client.transaction('write');
  try {
    await tx.execute('SELECT 1');
    return tx;
  } catch (err) {
    tx.close();
    throw err;
  }
}
