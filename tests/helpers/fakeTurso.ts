import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';

/**
 * Stands in for Turso: the same network protocol (Hrana 3 over HTTP, JSON), backed by a local file. Each stream has its
 * own connection and a second writer is refused at once, so waiting for a turn is left to the app.
 */
export async function startFakeTurso(file: string, token: string) {
  const streams = new Map<string, Database.Database>();
  /** SQL a stream has sent once and then refers to by number. */
  const stored = new WeakMap<Database.Database, Map<number, string>>();
  let nextId = 1;
  let down = false;

  const open = () => {
    const db = new Database(file, { timeout: 0 });
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    stored.set(db, new Map());
    return db;
  };
  const decode = (v: any) => (v.type === 'null' ? null : v.type === 'integer' ? BigInt(v.value) : v.value);
  const encode = (v: unknown) =>
    v === null ? { type: 'null' }
    : typeof v === 'number' ? (Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v })
    : { type: 'text', value: String(v) };

  const sqlOf = (db: Database.Database, s: any): string => s.sql ?? stored.get(db)!.get(s.sql_id)!;

  const execute = (db: Database.Database, s: any) => {
    const statement = db.prepare(sqlOf(db, s));
    const args = (s.args ?? []).map(decode);
    if (!statement.reader) {
      const r = statement.run(...args);
      return { cols: [], rows: [], affected_row_count: r.changes, last_insert_rowid: String(r.lastInsertRowid) };
    }
    const rows = statement.raw().all(...args) as unknown[][];
    return { cols: statement.columns().map((c) => ({ name: c.name })), rows: rows.map((r) => r.map(encode)), affected_row_count: 0, last_insert_rowid: null };
  };
  const failure = (err: any) => ({ message: err.message, code: err.code ?? 'UNKNOWN' });

  const batch = (db: Database.Database, steps: any[]) => {
    const step_results: any[] = [];
    const step_errors: any[] = [];
    const holds = (c: any): boolean =>
      !c ? true
      : c.type === 'ok' ? !!step_results[c.step]
      : c.type === 'error' ? !!step_errors[c.step]
      : c.type === 'not' ? !holds(c.cond)
      : c.type === 'and' ? c.conds.every(holds)
      : c.type === 'or' ? c.conds.some(holds)
      : c.type === 'is_autocommit' ? !db.inTransaction
      : false;
    steps.forEach((step, i) => {
      step_results[i] = step_errors[i] = null;
      if (!holds(step.condition)) return;
      try {
        step_results[i] = execute(db, step.stmt);
      } catch (err) {
        step_errors[i] = failure(err);
      }
    });
    return { step_results, step_errors };
  };

  const server = http.createServer(async (req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (down) return reply(503, { message: 'down' });
    if (req.method === 'GET') return reply(req.url === '/v3' ? 200 : 404, {});
    if (req.headers.authorization !== `Bearer ${token}`) return reply(401, { message: 'Unauthorized' });
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const { baton, requests } = JSON.parse(raw);
    const id = baton ?? String(nextId++);
    const db = streams.get(id) ?? open();
    streams.set(id, db);
    let closed = false;
    const results = requests.map((r: any) => {
      try {
        let result: any = {};
        if (r.type === 'execute') result = execute(db, r.stmt);
        else if (r.type === 'batch') result = batch(db, r.batch.steps);
        else if (r.type === 'sequence') db.exec(sqlOf(db, r));
        else if (r.type === 'store_sql') stored.get(db)!.set(r.sql_id, r.sql);
        else if (r.type === 'close_sql') stored.get(db)!.delete(r.sql_id);
        else if (r.type === 'get_autocommit') result = { is_autocommit: !db.inTransaction };
        else if (r.type === 'close') closed = true;
        else throw new Error(`The stand-in doesn't know "${r.type}"`);
        return { type: 'ok', response: { type: r.type, result } };
      } catch (err) {
        return { type: 'error', error: failure(err) };
      }
    });
    if (closed) {
      if (db.inTransaction) db.exec('ROLLBACK');
      db.close();
      streams.delete(id);
    }
    return reply(200, { baton: closed ? null : id, base_url: null, results });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    setDown: (value: boolean) => (down = value),
    openStreams: () => streams.size,
    close() {
      server.close();
      server.closeAllConnections();
      for (const db of streams.values()) db.close();
    },
  };
}
