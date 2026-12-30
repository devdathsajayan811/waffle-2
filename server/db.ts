import { AsyncLocalStorage } from 'node:async_hooks';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import { broadcastEvent } from './events.js';
import { dbPath } from './paths.js';
import { demoLoginsAllowed, hasDemoPassword, isBlockedPassword, tursoUrl } from './security.js';

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}
export interface Queries {
  all(sql: string, params: any[]): Promise<any[]>;
  get(sql: string, params: any[]): Promise<any | undefined>;
  /** Throws if the change could not be saved, so nobody is told that a lost change worked. */
  run(sql: string, params: any[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
}
/** Where the data is kept: a file on this computer (localDb.ts) or online (tursoDb.ts). */
export interface Driver extends Queries {
  transaction<T>(work: (tx: Queries) => Promise<T>): Promise<T>;
  close(): void;
}

let driver: Driver | null = null;
/** Set while the code running is inside a transaction, so its queries join that transaction and nobody else's do. */
const openTransaction = new AsyncLocalStorage<Queries>();

function target(): Queries {
  const found = openTransaction.getStore() ?? driver;
  if (!found) throw new Error('Database not initialized');
  return found;
}

export function closeDb() {
  driver?.close();
  driver = null;
}

/** SQLite has no true/false or undefined. */
const toSql = (params: any[]) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? Number(p) : p));

export const dbQuery = {
  all: (sql: string, params: any[] = []) => target().all(sql, toSql(params)),
  get: (sql: string, params: any[] = []) => target().get(sql, toSql(params)),
  run: (sql: string, params: any[] = []) => target().run(sql, toSql(params)),
  exec: (sql: string) => target().exec(sql),

  /**
   * All of it happens or none of it does. A transaction inside another joins the outer one. Await everything inside,
   * and keep it quick: the online database gives up on a transaction after 5 seconds.
   */
  transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (openTransaction.getStore()) return fn();
    if (!driver) throw new Error('Database not initialized');
    return driver.transaction((tx) => openTransaction.run(tx, fn));
  },
};

/** Fills in `items` (or another list) on each row with one query, however many rows there are. */
export async function attachRows(rows: any[], key: string, table: 'hq_order_items' | 'hq_order_status_history') {
  if (rows.length === 0) return [];
  const found = await dbQuery.all(
    `SELECT * FROM ${table} WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY id ASC`,
    [JSON.stringify(rows.map((r) => r.id))]
  );
  const byOrder = new Map<number, any[]>(rows.map((r) => [r.id, []]));
  for (const row of found) byOrder.get(row.order_id)!.push(row);
  return rows.map((r) => ({ ...r, [key]: byOrder.get(r.id)! }));
}

async function migrateUsersTableIfNeeded() {
  const tableInfo = await dbQuery.get(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`);
  if (tableInfo && typeof tableInfo.sql === 'string' && !tableInfo.sql.includes('branch_id')) {
    console.log('Migrating users table to support 2-role Waffle HQ accounts (ADMIN, BRANCH)...');
    const existingUsers = await dbQuery.all('SELECT * FROM users');
    await dbQuery.exec(`
      DROP TABLE IF EXISTS users_new;
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        phone TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('ADMIN', 'BRANCH', 'SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'CART_MANAGER', 'CART_EMPLOYEE', 'STAFF')),
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'DISABLED')),
        assigned_cart_id INTEGER,
        branch_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME
      );
    `);

    for (const u of existingUsers) {
      const nextRole = u.role === 'ADMIN' || u.role === 'SUPER_ADMIN' ? 'ADMIN' : 'BRANCH';
      await dbQuery.run(
        `INSERT INTO users_new (id, name, email, username, phone, password_hash, role, status, assigned_cart_id, branch_id, created_at, last_login)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.name,
          u.email,
          u.username,
          u.phone || '',
          u.password_hash,
          nextRole,
          u.status || 'ACTIVE',
          u.assigned_cart_id || null,
          null,
          u.created_at || new Date().toISOString(),
          u.last_login || null,
        ]
      );
    }

    await dbQuery.exec(`
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
  }
}

export async function initDb() {
  if (tursoUrl) return initOnline(tursoUrl);

  console.log('Initializing Waffle HQ Database Schema...');
  // Loaded only here: they need a compiled part and a disk, and an online host has no use for either
  const { applyPendingRestore, backupIfDue, scheduleBackups } = await import('./backup.js');
  const { openLocal } = await import('./localDb.js');
  applyPendingRestore();
  // Before anything below changes it. A failed backup must not keep the shop closed.
  let backupError: unknown;
  if (fs.existsSync(dbPath)) await backupIfDue().catch((err) => (backupError = err));
  driver ??= openLocal();

  await createSchema();
  await dbQuery.transaction(async () => {
    // Sample branches, stock and orders are for development only
    if (demoLoginsAllowed) {
      await seedData();
      await seedHqData();
    } else {
      await createLiveBasics();
    }
    await tidyAccounts();
  });
  await dbQuery.exec('PRAGMA foreign_keys = ON');

  if (backupError) await reportBackupFailure(backupError);
  else await backupIfDue().catch(reportBackupFailure); // a brand-new database has none yet
  scheduleBackups(reportBackupFailure);
}

/** Raise this whenever createSchema() changes, or an online database will not get the change. */
const SCHEMA_VERSION = 1;

/** Serverless hosts start new copies of the server all day, so this does nothing slow once the database is ready. */
async function initOnline(url: string) {
  if (!driver) {
    const { openTurso } = await import('./tursoDb.js');
    driver = openTurso(url, process.env.TURSO_AUTH_TOKEN);
  }
  await dbQuery.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  const isReady = async () => {
    const meta = Object.fromEntries((await dbQuery.all('SELECT key, value FROM app_meta')).map((r) => [r.key, r.value]));
    return meta.schema_version === SCHEMA_VERSION && meta.admin_ready === 1;
  };
  if (await isReady()) return;

  // Several copies can start at once; only the first finds work to do
  await dbQuery.transaction(async () => {
    if (await isReady()) return;
    console.log('Preparing the online database...');
    await createSchema();
    await createLiveBasics();
    const adminReady = await tidyAccounts();
    await dbQuery.run(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schema_version', ?), ('admin_ready', ?)`, [SCHEMA_VERSION, adminReady]);
  });
}

/** Creates whatever is missing. Safe to repeat. */
async function createSchema() {
  await dbQuery.exec(`
    -- Users Table (Role A: ADMIN, Role B: BRANCH)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'BRANCH', 'SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'CART_MANAGER', 'CART_EMPLOYEE', 'STAFF')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'DISABLED')),
      assigned_cart_id INTEGER,
      branch_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login DATETIME
    );
  `);

  await migrateUsersTableIfNeeded();
  // Raising an account's token_version cancels every login token it was given before
  if (!(await dbQuery.all(`PRAGMA table_info(users)`)).some((c) => c.name === 'token_version')) {
    await dbQuery.exec(`ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0`);
  }

  await dbQuery.exec(`
    -- Legacy & POS Tables (Preserved)
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      display_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE,
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      description TEXT,
      image_url TEXT,
      price REAL NOT NULL,
      discount_price REAL,
      tax_percent REAL DEFAULT 5.0,
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      unit TEXT DEFAULT 'pcs',
      availability TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(availability IN ('AVAILABLE', 'UNAVAILABLE', 'OUT_OF_STOCK')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      old_price REAL NOT NULL,
      new_price REAL NOT NULL,
      updated_by INTEGER NOT NULL REFERENCES users(id),
      updated_by_name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      current_quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL,
      minimum_stock REAL NOT NULL DEFAULT 5,
      cost_per_unit REAL NOT NULL DEFAULT 0,
      supplier TEXT,
      last_restocked DATETIME,
      expiry_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('IN', 'OUT', 'SALE_DEDUCTION', 'ADJUSTMENT')),
      quantity REAL NOT NULL,
      reason TEXT NOT NULL,
      cost REAL DEFAULT 0,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT UNIQUE NOT NULL,
      customer_name TEXT DEFAULT 'Walk-in Customer',
      customer_phone TEXT,
      notes TEXT,
      subtotal REAL NOT NULL,
      discount REAL DEFAULT 0,
      tax REAL DEFAULT 0,
      grand_total REAL NOT NULL,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH', 'UPI', 'CARD', 'OTHER')),
      payment_status TEXT NOT NULL CHECK(payment_status IN ('PAID', 'PENDING', 'FAILED', 'REFUNDED')),
      payment_ref TEXT,
      amount_received REAL,
      change_returned REAL,
      staff_id INTEGER NOT NULL REFERENCES users(id),
      staff_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK(status IN ('COMPLETED', 'HOLD', 'CANCELLED', 'REFUNDED')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      total_price REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT UNIQUE NOT NULL,
      order_id INTEGER UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      customer_name TEXT,
      customer_phone TEXT,
      grand_total REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      receipt_data_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      business_name TEXT DEFAULT 'Waffle & Whisk',
      logo_url TEXT DEFAULT '/waffle_logo.png',
      address TEXT DEFAULT 'Central Kitchen, Food Street Hub, City Center',
      phone TEXT DEFAULT '+91 98765 43210',
      email TEXT DEFAULT 'ops@waffleandwhisk.com',
      gstin TEXT DEFAULT '27AABCT3518Q1ZB',
      currency_symbol TEXT DEFAULT '₹',
      receipt_footer TEXT DEFAULT 'Freshly baked, always stocked. Waffle & Whisk!',
      default_gst_percent REAL DEFAULT 5.0,
      low_stock_threshold_default INTEGER DEFAULT 5,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id),
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      description TEXT NOT NULL,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS material_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL REFERENCES users(id),
      staff_name TEXT NOT NULL,
      cart_id INTEGER,
      cart_number TEXT,
      material TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Approved', 'Completed')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS carts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_number TEXT UNIQUE NOT NULL,
      staff_id INTEGER REFERENCES users(id),
      staff_name TEXT NOT NULL,
      customer_name TEXT DEFAULT 'Walk-in Customer',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
      total REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      item_name_snapshot TEXT NOT NULL,
      price_snapshot REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      subtotal REAL NOT NULL
    );

    -- =================================================================
    -- WAFFLE & WHISK OPERATIONS SCHEMA (Warehouses, Carts, Raw Materials)
    -- =================================================================

    CREATE TABLE IF NOT EXISTS stock_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('WAREHOUSE', 'CART')),
      location_area TEXT NOT NULL,
      manager_id INTEGER REFERENCES users(id),
      manager_name TEXT,
      assigned_staff TEXT,
      operational_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(operational_status IN ('ACTIVE', 'MAINTENANCE', 'CLOSED')),
      last_stock_update DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      materials_supplied TEXT,
      lead_time_days INTEGER DEFAULT 2,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      base_unit TEXT NOT NULL,
      conversion_factor REAL NOT NULL DEFAULT 1,
      pack_size REAL DEFAULT 1,
      pack_label TEXT,
      min_stock_warehouse REAL NOT NULL DEFAULT 10,
      min_stock_cart REAL NOT NULL DEFAULT 2,
      cost_per_unit REAL NOT NULL DEFAULT 0,
      illustration_key TEXT NOT NULL DEFAULT 'premix',
      storage_notes TEXT,
      supplier_id INTEGER REFERENCES suppliers(id),
      supplier_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS location_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location_id INTEGER NOT NULL REFERENCES stock_locations(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      quantity REAL NOT NULL DEFAULT 0 CHECK(quantity >= 0),
      reserved_quantity REAL NOT NULL DEFAULT 0 CHECK(reserved_quantity >= 0),
      min_stock REAL NOT NULL DEFAULT 2,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(location_id, ingredient_id)
    );

    CREATE TABLE IF NOT EXISTS ingredient_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      location_id INTEGER NOT NULL REFERENCES stock_locations(id) ON DELETE CASCADE,
      batch_number TEXT NOT NULL,
      quantity REAL NOT NULL,
      remaining_quantity REAL NOT NULL CHECK(remaining_quantity >= 0),
      unit_cost REAL DEFAULT 0,
      expiry_date DATE,
      received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      supplier_id INTEGER REFERENCES suppliers(id),
      purchase_order_id INTEGER,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      location_id INTEGER NOT NULL REFERENCES stock_locations(id) ON DELETE CASCADE,
      batch_id INTEGER REFERENCES ingredient_batches(id),
      type TEXT NOT NULL CHECK(type IN ('RECEIVE', 'TRANSFER_OUT', 'TRANSFER_IN', 'RESERVE', 'RELEASE', 'CONSUMPTION', 'WASTAGE', 'RECONCILIATION_ADJ', 'ADJUSTMENT')),
      quantity REAL NOT NULL,
      unit_cost REAL DEFAULT 0,
      reference_type TEXT,
      reference_id INTEGER,
      reason TEXT NOT NULL,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stock_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transfer_number TEXT UNIQUE NOT NULL,
      from_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      to_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      request_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft', 'Awaiting approval', 'Approved', 'Dispatched', 'Received', 'Cancelled')),
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_by_name TEXT,
      approved_by INTEGER REFERENCES users(id),
      approved_by_name TEXT,
      dispatched_at DATETIME,
      received_by INTEGER REFERENCES users(id),
      received_by_name TEXT,
      received_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stock_transfer_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transfer_id INTEGER NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit TEXT NOT NULL,
      batch_id INTEGER REFERENCES ingredient_batches(id),
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS stock_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_number TEXT UNIQUE NOT NULL,
      cart_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      requested_by INTEGER REFERENCES users(id),
      requested_by_name TEXT NOT NULL,
      urgency TEXT NOT NULL DEFAULT 'Normal' CHECK(urgency IN ('Normal', 'High', 'Urgent')),
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Partially Approved', 'Approved', 'Rejected', 'Fulfilled')),
      notes TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_by_name TEXT,
      transfer_id INTEGER REFERENCES stock_transfers(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stock_request_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES stock_requests(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
      requested_qty REAL NOT NULL CHECK(requested_qty > 0),
      approved_qty REAL DEFAULT 0,
      unit TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_reconciliations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reconciliation_date DATE NOT NULL,
      cart_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      submitted_by INTEGER REFERENCES users(id),
      submitted_by_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('DRAFT', 'SUBMITTED')),
      notes TEXT,
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(reconciliation_date, cart_location_id)
    );

    CREATE TABLE IF NOT EXISTS daily_reconciliation_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reconciliation_id INTEGER NOT NULL REFERENCES daily_reconciliations(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
      opening_stock REAL NOT NULL DEFAULT 0,
      received_stock REAL NOT NULL DEFAULT 0,
      transferred_out_stock REAL NOT NULL DEFAULT 0,
      consumed_stock REAL NOT NULL DEFAULT 0,
      wastage_stock REAL NOT NULL DEFAULT 0,
      expected_closing REAL NOT NULL DEFAULT 0,
      actual_closing REAL NOT NULL DEFAULT 0,
      variance REAL NOT NULL DEFAULT 0,
      explanation TEXT
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_item_name TEXT NOT NULL,
      sku TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL DEFAULT 'Signature Waffles',
      selling_price REAL NOT NULL DEFAULT 120,
      description TEXT,
      illustration_key TEXT DEFAULT 'golden-waffle',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS recipe_ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS consumption_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      recipe_id INTEGER NOT NULL REFERENCES recipes(id),
      menu_item_name TEXT NOT NULL,
      portions_sold INTEGER NOT NULL CHECK(portions_sold > 0),
      deductions_json TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      recorded_by INTEGER REFERENCES users(id),
      recorded_by_name TEXT NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wastage_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
      cart_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      batch_id INTEGER REFERENCES ingredient_batches(id),
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit TEXT NOT NULL,
      estimated_cost REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      notes TEXT,
      image_url TEXT,
      recorded_by INTEGER REFERENCES users(id),
      recorded_by_name TEXT NOT NULL,
      wastage_date DATE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT UNIQUE NOT NULL,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
      destination_location_id INTEGER NOT NULL REFERENCES stock_locations(id),
      status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled')),
      total_cost REAL NOT NULL DEFAULT 0,
      expected_date DATE,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
      ordered_qty REAL NOT NULL CHECK(ordered_qty > 0),
      received_qty REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL,
      unit_cost REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      target_role TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- =================================================================
    -- WAFFLE HQ: SHARED CENTRAL INVENTORY & BRANCH ORDERING SCHEMA
    -- =================================================================

    CREATE TABLE IF NOT EXISTS hq_branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS hq_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      image_path TEXT NOT NULL DEFAULT '/assets/premix.jpg',
      unit TEXT NOT NULL,
      quantity_increment REAL NOT NULL DEFAULT 1,
      low_stock_threshold REAL NOT NULL DEFAULT 5,
      internal_cost REAL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS central_inventory (
      material_id INTEGER PRIMARY KEY REFERENCES hq_materials(id) ON DELETE CASCADE,
      physical_quantity REAL NOT NULL DEFAULT 0 CHECK(physical_quantity >= 0),
      reserved_quantity REAL NOT NULL DEFAULT 0 CHECK(reserved_quantity >= 0),
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      CHECK(reserved_quantity <= physical_quantity)
    );

    CREATE TABLE IF NOT EXISTS hq_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT UNIQUE NOT NULL,
      branch_id INTEGER NOT NULL REFERENCES hq_branches(id),
      requested_by_user_id INTEGER REFERENCES users(id),
      requested_by_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Order Placed' CHECK(status IN (
        'Order Placed', 'Approved', 'Preparing', 'Dispatched', 'Delivered', 'Cancelled', 'Rejected'
      )),
      notes TEXT,
      idempotency_key TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      approved_at DATETIME,
      preparing_at DATETIME,
      dispatched_at DATETIME,
      delivered_at DATETIME,
      delivered_by_name TEXT,
      cancelled_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS hq_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES hq_orders(id) ON DELETE CASCADE,
      material_id INTEGER NOT NULL REFERENCES hq_materials(id),
      material_name_snapshot TEXT NOT NULL,
      image_path_snapshot TEXT,
      quantity REAL NOT NULL CHECK(quantity > 0),
      unit_snapshot TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hq_order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES hq_orders(id) ON DELETE CASCADE,
      previous_status TEXT,
      updated_status TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS hq_stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id INTEGER NOT NULL REFERENCES hq_materials(id) ON DELETE CASCADE,
      transaction_type TEXT NOT NULL CHECK(transaction_type IN (
        'Stock added', 'Stock adjusted', 'Stock reserved', 'Reservation released', 'Stock dispatched', 'Stock returned'
      )),
      physical_delta REAL NOT NULL DEFAULT 0,
      reserved_delta REAL NOT NULL DEFAULT 0,
      previous_physical REAL NOT NULL DEFAULT 0,
      updated_physical REAL NOT NULL DEFAULT 0,
      previous_reserved REAL NOT NULL DEFAULT 0,
      updated_reserved REAL NOT NULL DEFAULT 0,
      order_id INTEGER REFERENCES hq_orders(id),
      branch_id INTEGER REFERENCES hq_branches(id),
      responsible_account TEXT NOT NULL,
      reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS hq_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_role TEXT NOT NULL CHECK(recipient_role IN ('ADMIN', 'BRANCH')),
      recipient_branch_id INTEGER REFERENCES hq_branches(id),
      type TEXT NOT NULL,
      related_order_id INTEGER,
      related_material_id INTEGER,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await dbQuery.exec(`
    -- Wrong passwords, counted here because an online host runs several copies of the server (see loginLimit.ts)
    CREATE TABLE IF NOT EXISTS login_failures (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );
    -- Single numbers the server keeps for itself. data_version goes up with every change (see events.ts)
    CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    INSERT OR IGNORE INTO app_meta (key, value) VALUES ('data_version', 0);
  `);

  await addSellingColumns();
}

/** Returns true once the admin has a password that works on a live site. */
async function tidyAccounts(): Promise<boolean> {
  // The sample GSTIN isn't this shop's, so it must never reach a bill
  await dbQuery.run(`UPDATE business_settings SET gstin = '' WHERE gstin = '27AABCT3518Q1ZB'`);
  await retireLegacyAccounts();
  return replaceDemoAdminPassword();
}

/** Backups that stop working must not go unnoticed until one is needed. */
async function reportBackupFailure(err: unknown) {
  console.error('BACKUP FAILED:', err);
  if (await dbQuery.get(`SELECT id FROM hq_notifications WHERE type = 'BACKUP_FAILED' AND is_read = 0`)) return;
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, type, title, message)
     VALUES ('ADMIN', 'BACKUP_FAILED', 'Daily backup failed', 'Orders still work, but today''s data has no backup. Check the server log and disk space.')`
  );
  await broadcastEvent('notification:created', {}, { role: 'ADMIN' });
}

/** Prices, tax and customer details came after the first databases were made. Money is in paise. */
async function addSellingColumns() {
  const add = async (table: string, columns: Record<string, string>) => {
    const existing = new Set((await dbQuery.all(`PRAGMA table_info(${table})`)).map((c) => c.name));
    const missing = Object.entries(columns).filter(([name]) => !existing.has(name));
    if (missing.length) await dbQuery.exec(missing.map(([name, type]) => `ALTER TABLE ${table} ADD COLUMN ${name} ${type};`).join('\n'));
  };
  const amounts = { cgst_paise: 'INTEGER', sgst_paise: 'INTEGER', igst_paise: 'INTEGER', taxable_paise: 'INTEGER', total_paise: 'INTEGER' };

  await dbQuery.transaction(async () => {
    // NULL means "not decided yet", which is different from 0%
    await add('hq_materials', { price_paise: 'INTEGER', gst_rate: 'REAL', hsn_code: "TEXT NOT NULL DEFAULT ''" });
    // Existing branches stay as they were: the shop's own carts, which are not charged
    await add('hq_branches', {
      ownership: "TEXT NOT NULL DEFAULT 'OWN' CHECK(ownership IN ('OWN', 'CUSTOMER'))",
      legal_name: "TEXT NOT NULL DEFAULT ''",
      gstin: "TEXT NOT NULL DEFAULT ''",
      state_code: "TEXT NOT NULL DEFAULT ''",
      billing_address: "TEXT NOT NULL DEFAULT ''",
      whatsapp: "TEXT NOT NULL DEFAULT ''",
    });
    await add('business_settings', {
      gst_status: "TEXT NOT NULL DEFAULT 'UNCONFIRMED'",
      state_code: "TEXT NOT NULL DEFAULT ''",
      price_includes_gst: 'INTEGER NOT NULL DEFAULT 0',
    });
    // Copied onto each order, so later changes to prices or settings never alter it
    await add('hq_orders', {
      charge_type: "TEXT NOT NULL DEFAULT 'TRANSFER' CHECK(charge_type IN ('TRANSFER', 'SALE'))",
      gst_status: 'TEXT',
      price_includes_gst: 'INTEGER',
      shop_state: 'TEXT',
      place_state: 'TEXT',
      ...amounts,
    });
    await add('hq_order_items', { price_paise: 'INTEGER', gst_rate: 'REAL', hsn_code: 'TEXT', ...amounts });
  });
}

/**
 * The old point-of-sale demo logins don't belong to a cart. One of them ("staff") was linked to WW-001 as a
 * second login, which broke signing in as WW-001, listed that branch twice and sent password resets to the wrong account.
 */
async function retireLegacyAccounts() {
  await dbQuery.run(
    `UPDATE users SET status = 'DISABLED', branch_id = NULL
     WHERE role != 'ADMIN' AND email IN ('staff@wafflewisk.com', 'rahul@wafflewisk.com', 'warehouse@waffleandwhisk.com', 'manager@waffleandwhisk.com')`
  );
}

/**
 * First sign-in on a live site: ADMIN_PASSWORD replaces the demo password. Once the admin has a password of their
 * own it is left alone, so the variable can't undo a later change.
 */
async function replaceDemoAdminPassword(): Promise<boolean> {
  if (demoLoginsAllowed) return true;
  const admins = (await dbQuery
    .all(`SELECT id, password_hash FROM users WHERE role IN ('ADMIN', 'SUPER_ADMIN') AND status = 'ACTIVE'`))
    .filter((u) => hasDemoPassword(u.password_hash));
  if (admins.length === 0) return true;

  const password = process.env.ADMIN_PASSWORD || '';
  if (password.length < 8 || isBlockedPassword(password)) {
    console.warn('The admin cannot sign in yet: set ADMIN_PASSWORD (at least 8 characters, not a demo password) and restart.');
    return false;
  }
  const hash = bcrypt.hashSync(password, 10);
  for (const a of admins) {
    await dbQuery.run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, a.id]);
  }
  return true;
}

/** A new live site starts empty: one admin, and business details for them to fill in. Existing data is left alone. */
async function createLiveBasics() {
  if (!await dbQuery.get(`SELECT id FROM users WHERE role IN ('ADMIN', 'SUPER_ADMIN')`)) {
    // The demo password can't be used on a live site; replaceDemoAdminPassword() swaps it for ADMIN_PASSWORD
    await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES ('Main Admin', 'admin', 'admin', '', ?, 'ADMIN', 'ACTIVE')`,
      [bcrypt.hashSync('admin123', 10)]
    );
  }
  await dbQuery.run(
    `INSERT OR IGNORE INTO business_settings (id, business_name, logo_url, address, phone, email, gstin)
     VALUES (1, 'Waffle & Whisk', '/waffle_logo.png', '', '', '', '')`
  );
}

async function seedData() {
  const userRes = await dbQuery.get('SELECT count(*) as count FROM users');
  const userCount = userRes ? Number(userRes.count) : 0;

  if (userCount === 0) {
    console.log('Seeding base users & POS tables...');
    const adminPasswordHash = bcrypt.hashSync('admin123', 10);
    const staffPasswordHash = bcrypt.hashSync('staff123', 10);

    const adminRes = await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Aarav Mehta', 'admin@wafflewisk.com', 'admin', '+91 98765 00001', adminPasswordHash, 'SUPER_ADMIN', 'ACTIVE']
    );
    const adminId = adminRes.lastInsertRowid;

    await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Priya Sharma', 'staff@wafflewisk.com', 'staff', '+91 98765 00002', staffPasswordHash, 'CART_EMPLOYEE', 'ACTIVE']
    );

    await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Rahul Verma', 'rahul@wafflewisk.com', 'rahul', '+91 98765 00003', staffPasswordHash, 'CART_EMPLOYEE', 'ACTIVE']
    );

    await dbQuery.run(`
      INSERT OR REPLACE INTO business_settings (id, business_name, logo_url, address, phone, email, gstin, currency_symbol, receipt_footer, default_gst_percent, low_stock_threshold_default)
      VALUES (1, 'Waffle & Whisk', '/waffle_logo.png', 'Central Kitchen, Food Street Hub, City Center', '+91 98765 43210', 'ops@waffleandwhisk.com', '27AABCT3518Q1ZB', '₹', 'Freshly baked, always stocked. Waffle & Whisk!', 5.0, 5)
    `);

    await dbQuery.run('INSERT INTO categories (name, slug, display_order) VALUES (?, ?, ?)', ['Classic Waffles', 'classic-waffles', 1]);
    await dbQuery.run('INSERT INTO categories (name, slug, display_order) VALUES (?, ?, ?)', ['Chocolate Waffles', 'chocolate-waffles', 2]);
    await dbQuery.run('INSERT INTO categories (name, slug, display_order) VALUES (?, ?, ?)', ['Fruit Waffles', 'fruit-waffles', 3]);
    await dbQuery.run('INSERT INTO categories (name, slug, display_order) VALUES (?, ?, ?)', ['Drinks', 'drinks', 4]);

    const sqlProd = `INSERT INTO products (sku, name, category_id, description, image_url, price, discount_price, tax_percent, stock_quantity, low_stock_threshold, unit, availability) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await dbQuery.run(sqlProd, ['WFL-001', 'Classic Belgian Waffle', 1, 'Golden crispy waffle dusted with icing sugar and butter.', '/illustrations/golden-waffle.jpg', 99, null, 5.0, 45, 5, 'plate', 'AVAILABLE']);
    await dbQuery.run(sqlProd, ['WFL-002', 'Double Chocolate Waffle', 2, 'Rich chocolate waffle loaded with dark & milk chocolate drizzle.', '/illustrations/waffle-chocolate.jpg', 129, 119, 5.0, 30, 5, 'plate', 'AVAILABLE']);
    await dbQuery.run(sqlProd, ['WFL-003', 'Strawberry Delight Waffle', 3, 'Fresh strawberry slices on vanilla waffle with strawberry glaze.', '/illustrations/strawberry-topping.jpg', 149, null, 5.0, 12, 5, 'plate', 'AVAILABLE']);

    await dbQuery.run(
      `INSERT INTO audit_logs (action, user_id, user_name, user_role, description) VALUES (?, ?, ?, ?, ?)`,
      ['SYSTEM_INIT', adminId, 'Aarav Mehta', 'SUPER_ADMIN', 'Initialized Waffle & Whisk operations system.']
    );
  }

  // Ensure business_settings displays clean Waffle & Whisk identity & valid logo path
  await dbQuery.run(
    `UPDATE business_settings SET business_name = 'Waffle & Whisk', logo_url = '/waffle_logo.png' WHERE id = 1 AND (business_name = 'Waffle Wisk Cart' OR logo_url = '')`
  );

  // Ensure Warehouse Manager & Cart Manager demo accounts exist
  const whHash = bcrypt.hashSync('warehouse123', 10);
  const cmHash = bcrypt.hashSync('manager123', 10);
  if (!await dbQuery.get('SELECT id FROM users WHERE username = ?', ['warehouse'])) {
    await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Kabir Nair', 'warehouse@waffleandwhisk.com', 'warehouse', '+91 98765 00004', whHash, 'WAREHOUSE_MANAGER', 'ACTIVE']
    );
  }
  if (!await dbQuery.get('SELECT id FROM users WHERE username = ?', ['manager'])) {
    await dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Meera Joshi', 'manager@waffleandwhisk.com', 'manager', '+91 98765 00005', cmHash, 'CART_MANAGER', 'ACTIVE']
    );
  }

  // Seed Operations Data (Locations, Suppliers, Ingredients, Batches, Transfers, Requests, Recipes, Wastage)
  const locCount = Number((await dbQuery.get('SELECT count(*) as count FROM stock_locations'))?.count || 0);
  if (locCount === 0) {
    console.log('Seeding Waffle & Whisk operations data...');
    const adminUser = await dbQuery.get('SELECT id, name FROM users WHERE username = ?', ['admin']) || { id: 1, name: 'Aarav Mehta' };
    const whUser = await dbQuery.get('SELECT id, name FROM users WHERE username = ?', ['warehouse']) || adminUser;
    const cmUser = await dbQuery.get('SELECT id, name FROM users WHERE username = ?', ['manager']) || adminUser;
    const staffUser = await dbQuery.get('SELECT id, name FROM users WHERE username = ?', ['staff']) || adminUser;
    const rahulUser = await dbQuery.get('SELECT id, name FROM users WHERE username = ?', ['rahul']) || staffUser;

    // 1. Locations: 1 Central Stockroom + 4 Physical Carts
    const whRes = await dbQuery.run(
      `INSERT INTO stock_locations (code, name, type, location_area, manager_id, manager_name, assigned_staff, operational_status)
       VALUES (?, ?, 'WAREHOUSE', ?, ?, ?, ?, 'ACTIVE')`,
      ['WH-CENTRAL', 'Central Ingredient Stockroom', 'Industrial Hub, Sector 4', whUser.id, whUser.name, 'Kabir Nair, Dispatch Team']
    );
    const whId = whRes.lastInsertRowid;

    const c1Res = await dbQuery.run(
      `INSERT INTO stock_locations (code, name, type, location_area, manager_id, manager_name, assigned_staff, operational_status)
       VALUES (?, ?, 'CART', ?, ?, ?, ?, 'ACTIVE')`,
      ['WW-CART-01', 'Food Street Kiosk #1', 'Stall #14, Food Street', cmUser.id, cmUser.name, 'Priya Sharma, Meera Joshi']
    );
    const c1Id = c1Res.lastInsertRowid;

    const c2Res = await dbQuery.run(
      `INSERT INTO stock_locations (code, name, type, location_area, manager_id, manager_name, assigned_staff, operational_status)
       VALUES (?, ?, 'CART', ?, ?, ?, ?, 'ACTIVE')`,
      ['WW-CART-02', 'Riverside Express Cart #2', 'Promenade Deck B', cmUser.id, cmUser.name, 'Rahul Verma']
    );
    const c2Id = c2Res.lastInsertRowid;

    const c3Res = await dbQuery.run(
      `INSERT INTO stock_locations (code, name, type, location_area, manager_id, manager_name, assigned_staff, operational_status)
       VALUES (?, ?, 'CART', ?, ?, ?, ?, 'ACTIVE')`,
      ['WW-CART-03', 'Campus Plaza Cart #3', 'University South Gate', cmUser.id, cmUser.name, 'Priya Sharma']
    );
    const c3Id = c3Res.lastInsertRowid;

    const c4Res = await dbQuery.run(
      `INSERT INTO stock_locations (code, name, type, location_area, manager_id, manager_name, assigned_staff, operational_status)
       VALUES (?, ?, 'CART', ?, ?, ?, ?, 'ACTIVE')`,
      ['WW-CART-04', 'Mall Atrium Cart #4', 'Orion Galleria Ground', cmUser.id, cmUser.name, 'Rahul Verma']
    );
    const c4Id = c4Res.lastInsertRowid;

    // Assign cart IDs to cart manager & staff
    await dbQuery.run('UPDATE users SET assigned_cart_id = ? WHERE id IN (?, ?)', [c1Id, cmUser.id, staffUser.id]);
    await dbQuery.run('UPDATE users SET assigned_cart_id = ? WHERE id = ?', [c2Id, rahulUser.id]);

    // 2. Suppliers
    const s1 = (await dbQuery.run(
      `INSERT INTO suppliers (name, contact_person, phone, email, materials_supplied, lead_time_days, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Golden Bake Supplies', 'Rohan Kulkarni', '+91 98201 11223', 'orders@goldenbake.in', 'Waffle Premix, Refined Flour, Sugar', 2, 'Reliable bulk dry goods vendor, morning deliveries before 9 AM.']
    )).lastInsertRowid;

    const s2 = (await dbQuery.run(
      `INSERT INTO suppliers (name, contact_person, phone, email, materials_supplied, lead_time_days, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Dairy Fresh India', 'Anjali Menon', '+91 98201 44556', 'dispatch@dairyfresh.in', 'Fresh Whole Milk, Unsalted Butter, Vanilla Ice Cream, Eggs', 1, 'Chilled van delivery daily at 7:00 AM.']
    )).lastInsertRowid;

    const s3 = (await dbQuery.run(
      `INSERT INTO suppliers (name, contact_person, phone, email, materials_supplied, lead_time_days, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['ChocoCraft Artisanal', 'Siddharth Rao', '+91 98201 77889', 'supply@chococraft.co', 'Dark Chocolate Sauce, Strawberry Topping, Maple Syrup', 3, 'Minimum order 10 bottles per SKU.']
    )).lastInsertRowid;

    const s4 = (await dbQuery.run(
      `INSERT INTO suppliers (name, contact_person, phone, email, materials_supplied, lead_time_days, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['EcoPack Solutions', 'Neha Desai', '+91 98201 99001', 'hello@ecopack.in', 'Waffle Clamshell Boxes, Paper Cups, Wooden Cutlery, Napkins', 2, '100% compostable food-grade packaging.']
    )).lastInsertRowid;

    // 3. Raw Materials / Ingredients (covering all 10 categories)
    const ingList = [
      { sku: 'WW-ING-01', name: 'Belgian Waffle Premix', cat: 'Waffle ingredients', unit: 'kg', base: 'g', factor: 1000, pack: 5, packLabel: '5kg bag', whMin: 20, cartMin: 4, cost: 190, ill: 'premix', notes: 'Store sealed in cool dry shelf', supId: s1, supName: 'Golden Bake Supplies', whQty: 48, c1: 7.5, c2: 2.5, c3: 5.0, c4: 6.0, expDays: 140 },
      { sku: 'WW-ING-02', name: 'Artisanal Pastry Flour', cat: 'Waffle ingredients', unit: 'kg', base: 'g', factor: 1000, pack: 10, packLabel: '10kg sack', whMin: 15, cartMin: 3, cost: 65, ill: 'flour', notes: 'Keep off floor on pallet', supId: s1, supName: 'Golden Bake Supplies', whQty: 35, c1: 5.0, c2: 4.0, c3: 1.8, c4: 4.5, expDays: 180 },
      { sku: 'WW-ING-03', name: 'Fresh Whole Milk', cat: 'Dairy products', unit: 'L', base: 'ml', factor: 1000, pack: 1, packLabel: '1L carton', whMin: 18, cartMin: 4, cost: 68, ill: 'milk', notes: 'Refrigerate at 2–4°C strictly', supId: s2, supName: 'Dairy Fresh India', whQty: 26, c1: 6.0, c2: 3.0, c3: 5.0, c4: 7.0, expDays: 3 },
      { sku: 'WW-ING-04', name: 'Cultured Unsalted Butter', cat: 'Dairy products', unit: 'kg', base: 'g', factor: 1000, pack: 0.5, packLabel: '500g block', whMin: 10, cartMin: 2, cost: 520, ill: 'butter', notes: 'Keep chilled; melt in small batches', supId: s2, supName: 'Dairy Fresh India', whQty: 14, c1: 3.5, c2: 1.5, c3: 2.5, c4: 3.0, expDays: 18 },
      { sku: 'WW-ING-05', name: 'Farm Fresh Eggs', cat: 'Dairy products', unit: 'trays', base: 'unit', factor: 30, pack: 1, packLabel: '30-egg tray', whMin: 8, cartMin: 2, cost: 210, ill: 'eggs', notes: 'FEFO rotation required', supId: s2, supName: 'Dairy Fresh India', whQty: 15, c1: 3, c2: 2, c3: 2.5, c4: 3, expDays: 6 },
      { sku: 'WW-ING-06', name: 'Belgian Dark Chocolate Sauce', cat: 'Chocolate and spreads', unit: 'L', base: 'ml', factor: 1000, pack: 1, packLabel: '1L squeeze bottle', whMin: 12, cartMin: 3, cost: 340, ill: 'chocolate-sauce', notes: 'Keep warm in bain-marie during shift', supId: s3, supName: 'ChocoCraft Artisanal', whQty: 22, c1: 4.5, c2: 1.8, c3: 0, c4: 4.0, expDays: 95 },
      { sku: 'WW-ING-07', name: 'Ruby Strawberry Compote', cat: 'Fruits', unit: 'kg', base: 'g', factor: 1000, pack: 1, packLabel: '1kg jar', whMin: 8, cartMin: 2, cost: 290, ill: 'strawberry-topping', notes: 'Refrigerate after opening', supId: s3, supName: 'ChocoCraft Artisanal', whQty: 14, c1: 2.5, c2: 2.0, c3: 1.2, c4: 3.0, expDays: 10 },
      { sku: 'WW-ING-08', name: 'Pure Amber Maple Syrup', cat: 'Toppings and syrups', unit: 'L', base: 'ml', factor: 1000, pack: 1, packLabel: '1L jug', whMin: 8, cartMin: 2, cost: 480, ill: 'maple-syrup', notes: 'Seal tightly after pouring', supId: s3, supName: 'ChocoCraft Artisanal', whQty: 12, c1: 2.8, c2: 1.5, c3: 2.2, c4: 2.5, expDays: 240 },
      { sku: 'WW-ING-09', name: 'Madagascar Vanilla Ice Cream', cat: 'Frozen ingredients', unit: 'tubs', base: 'ml', factor: 4000, pack: 1, packLabel: '4L tub', whMin: 6, cartMin: 1.5, cost: 640, ill: 'ice-cream', notes: 'Store at -18°C freezer', supId: s2, supName: 'Dairy Fresh India', whQty: 11, c1: 2.5, c2: 2.0, c3: 1.5, c4: 2.0, expDays: 60 },
      { sku: 'WW-ING-10', name: 'Fine Icing & Castor Sugar', cat: 'Other consumables', unit: 'kg', base: 'g', factor: 1000, pack: 2, packLabel: '2kg jar', whMin: 10, cartMin: 2, cost: 75, ill: 'sugar-jar', notes: 'Moisture-free airtight jar', supId: s1, supName: 'Golden Bake Supplies', whQty: 24, c1: 3.0, c2: 2.5, c3: 2.0, c4: 3.5, expDays: 300 },
      { sku: 'WW-ING-11', name: 'Disposable Waffle Clamshell Box', cat: 'Packaging', unit: 'packs', base: 'unit', factor: 50, pack: 1, packLabel: '50-box pack', whMin: 16, cartMin: 3, cost: 240, ill: 'waffle-packaging', notes: 'Stack dry away from steam', supId: s4, supName: 'EcoPack Solutions', whQty: 38, c1: 5, c2: 2, c3: 4, c4: 5, expDays: null },
      { sku: 'WW-ING-12', name: 'Cold Brew & Shake Paper Cups', cat: 'Beverages', unit: 'packs', base: 'unit', factor: 50, pack: 1, packLabel: '50-cup sleeve', whMin: 12, cartMin: 2, cost: 185, ill: 'paper-cups', notes: 'Includes dome lids', supId: s4, supName: 'EcoPack Solutions', whQty: 28, c1: 4, c2: 3, c3: 3, c4: 4, expDays: null },
      { sku: 'WW-ING-13', name: 'Birchwood Spoons & Forks', cat: 'Packaging', unit: 'packs', base: 'unit', factor: 100, pack: 1, packLabel: '100-pc bundle', whMin: 14, cartMin: 2, cost: 130, ill: 'cutlery', notes: 'Food-grade biodegradable wood', supId: s4, supName: 'EcoPack Solutions', whQty: 32, c1: 4, c2: 3, c3: 3, c4: 4, expDays: null },
      { sku: 'WW-ING-14', name: '2-Ply Café Serviette Napkins', cat: 'Cleaning supplies', unit: 'packs', base: 'unit', factor: 100, pack: 1, packLabel: '100-sheet pack', whMin: 15, cartMin: 3, cost: 60, ill: 'napkins', notes: 'Include sanitizer wipes at station', supId: s4, supName: 'EcoPack Solutions', whQty: 40, c1: 6, c2: 4, c3: 3, c4: 5, expDays: null },
    ];

    const today = new Date();
    const ingIds: Record<string, number> = {};

    for (const item of ingList) {
      const res = await dbQuery.run(
        `INSERT INTO ingredients (sku, name, category, unit, base_unit, conversion_factor, pack_size, pack_label, min_stock_warehouse, min_stock_cart, cost_per_unit, illustration_key, storage_notes, supplier_id, supplier_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.sku, item.name, item.cat, item.unit, item.base, item.factor, item.pack, item.packLabel, item.whMin, item.cartMin, item.cost, item.ill, item.notes, item.supId, item.supName]
      );
      const ingId = res.lastInsertRowid;
      ingIds[item.sku] = ingId;

      // Location inventory for warehouse and 4 carts
      await dbQuery.run(`INSERT INTO location_inventory (location_id, ingredient_id, quantity, reserved_quantity, min_stock) VALUES (?, ?, ?, 0, ?)`, [whId, ingId, item.whQty, item.whMin]);
      await dbQuery.run(`INSERT INTO location_inventory (location_id, ingredient_id, quantity, reserved_quantity, min_stock) VALUES (?, ?, ?, 0, ?)`, [c1Id, ingId, item.c1, item.cartMin]);
      await dbQuery.run(`INSERT INTO location_inventory (location_id, ingredient_id, quantity, reserved_quantity, min_stock) VALUES (?, ?, ?, 0, ?)`, [c2Id, ingId, item.c2, item.cartMin]);
      await dbQuery.run(`INSERT INTO location_inventory (location_id, ingredient_id, quantity, reserved_quantity, min_stock) VALUES (?, ?, ?, 0, ?)`, [c3Id, ingId, item.c3, item.cartMin]);
      await dbQuery.run(`INSERT INTO location_inventory (location_id, ingredient_id, quantity, reserved_quantity, min_stock) VALUES (?, ?, ?, 0, ?)`, [c4Id, ingId, item.c4, item.cartMin]);

      // Batch record
      const expStr = item.expDays !== null ? new Date(today.getTime() + item.expDays * 86400000).toISOString().slice(0, 10) : null;
      const batchNo = `BCH-${item.sku.slice(-2)}-2612`;
      await dbQuery.run(
        `INSERT INTO ingredient_batches (ingredient_id, location_id, batch_number, quantity, remaining_quantity, unit_cost, expiry_date, supplier_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ingId, whId, batchNo, item.whQty, item.whQty, item.cost, expStr, item.supId, 'Primary stockroom lot']
      );
    }

    // Reserve 2 L of Dark Chocolate Sauce in WH for an approved transfer (demo!)
    await dbQuery.run(`UPDATE location_inventory SET reserved_quantity = 2 WHERE location_id = ? AND ingredient_id = ?`, [whId, ingIds['WW-ING-06']]);

    // 4. Seed Stock Requests
    const trRes = await dbQuery.run(
      `INSERT INTO stock_transfers (transfer_number, from_location_id, to_location_id, request_id, status, notes, created_by, created_by_name, approved_by, approved_by_name)
       VALUES (?, ?, ?, ?, 'Approved', ?, ?, ?, ?, ?)`,
      ['TRF-2601', whId, c3Id, 1, 'Urgent replenishment for Campus Plaza Cart #3', whUser.id, whUser.name, whUser.id, whUser.name]
    );
    const tr1Id = trRes.lastInsertRowid;
    await dbQuery.run(
      `INSERT INTO stock_transfer_items (transfer_id, ingredient_id, quantity, unit, notes) VALUES (?, ?, ?, ?, ?)`,
      [tr1Id, ingIds['WW-ING-06'], 2, 'L', 'Dark chocolate sauce out of stock at Cart #3']
    );

    const req1Res = await dbQuery.run(
      `INSERT INTO stock_requests (request_number, cart_location_id, requested_by, requested_by_name, urgency, status, notes, reviewed_by, reviewed_by_name, transfer_id)
       VALUES (?, ?, ?, ?, 'Urgent', 'Approved', ?, ?, ?, ?)`,
      ['REQ-401', c3Id, staffUser.id, staffUser.name, 'Completely out of dark chocolate sauce before evening rush', whUser.id, whUser.name, tr1Id]
    );
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 2, 2, 'L')`, [req1Res.lastInsertRowid, ingIds['WW-ING-06']]);
    await dbQuery.run(`UPDATE stock_transfers SET request_id = ? WHERE id = ?`, [req1Res.lastInsertRowid, tr1Id]);

    const req2Res = await dbQuery.run(
      `INSERT INTO stock_requests (request_number, cart_location_id, requested_by, requested_by_name, urgency, status, notes)
       VALUES (?, ?, ?, ?, 'High', 'Pending', ?)`,
      ['REQ-402', c2Id, rahulUser.id, rahulUser.name, 'Weekend crowd expected at Riverside Promenade']
    );
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 5, 0, 'kg')`, [req2Res.lastInsertRowid, ingIds['WW-ING-01']]);
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 3, 0, 'L')`, [req2Res.lastInsertRowid, ingIds['WW-ING-03']]);
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 4, 0, 'packs')`, [req2Res.lastInsertRowid, ingIds['WW-ING-11']]);

    const req3Res = await dbQuery.run(
      `INSERT INTO stock_requests (request_number, cart_location_id, requested_by, requested_by_name, urgency, status, notes)
       VALUES (?, ?, ?, ?, 'Normal', 'Pending', ?)`,
      ['REQ-403', c1Id, cmUser.id, cmUser.name, 'Regular mid-week fruit compote & butter top-up']
    );
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 2, 0, 'kg')`, [req3Res.lastInsertRowid, ingIds['WW-ING-07']]);
    await dbQuery.run(`INSERT INTO stock_request_items (request_id, ingredient_id, requested_qty, approved_qty, unit) VALUES (?, ?, 2, 0, 'kg')`, [req3Res.lastInsertRowid, ingIds['WW-ING-04']]);

    // Also add a completed transfer
    const tr2Res = await dbQuery.run(
      `INSERT INTO stock_transfers (transfer_number, from_location_id, to_location_id, status, notes, created_by, created_by_name, approved_by, approved_by_name, dispatched_at, received_by, received_by_name, received_at)
       VALUES (?, ?, ?, 'Received', ?, ?, ?, ?, ?, datetime('now', '-1 day'), ?, ?, datetime('now', '-22 hours'))`,
      ['TRF-2600', whId, c4Id, 'Morning dispatch to Mall Atrium Cart #4', whUser.id, whUser.name, whUser.id, whUser.name, rahulUser.id, rahulUser.name]
    );
    await dbQuery.run(`INSERT INTO stock_transfer_items (transfer_id, ingredient_id, quantity, unit) VALUES (?, ?, 4, 'kg')`, [tr2Res.lastInsertRowid, ingIds['WW-ING-01']]);
    await dbQuery.run(`INSERT INTO stock_transfer_items (transfer_id, ingredient_id, quantity, unit) VALUES (?, ?, 4, 'L')`, [tr2Res.lastInsertRowid, ingIds['WW-ING-03']]);

    // 5. Seed Recipes (with g/ml/unit -> converts automatically to kg/L/packs!)
    const r1 = (await dbQuery.run(
      `INSERT INTO recipes (menu_item_name, sku, category, selling_price, description, illustration_key) VALUES (?, ?, ?, ?, ?, ?)`,
      ['Classic Belgian Waffle', 'RCP-BELGIAN', 'Classic Waffles', 119, 'Crispy golden waffle brushed with cultured butter and maple drizzle.', 'golden-waffle']
    )).lastInsertRowid;
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 100, 'g')`, [r1, ingIds['WW-ING-01']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 60, 'ml')`, [r1, ingIds['WW-ING-03']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 15, 'g')`, [r1, ingIds['WW-ING-04']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 20, 'ml')`, [r1, ingIds['WW-ING-08']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 1, 'unit')`, [r1, ingIds['WW-ING-11']]);

    const r2 = (await dbQuery.run(
      `INSERT INTO recipes (menu_item_name, sku, category, selling_price, description, illustration_key) VALUES (?, ?, ?, ?, ?, ?)`,
      ['Chocolate Overload Waffle', 'RCP-CHOCO', 'Chocolate Waffles', 149, 'Warm Belgian waffle generously drizzled with dark chocolate sauce.', 'waffle-chocolate']
    )).lastInsertRowid;
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 100, 'g')`, [r2, ingIds['WW-ING-01']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 50, 'ml')`, [r2, ingIds['WW-ING-03']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 10, 'g')`, [r2, ingIds['WW-ING-04']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 35, 'ml')`, [r2, ingIds['WW-ING-06']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 1, 'unit')`, [r2, ingIds['WW-ING-11']]);

    const r3 = (await dbQuery.run(
      `INSERT INTO recipes (menu_item_name, sku, category, selling_price, description, illustration_key) VALUES (?, ?, ?, ?, ?, ?)`,
      ['Strawberry Sundae Waffle', 'RCP-BERRY', 'Fruit Waffles', 179, 'Topped with ruby strawberry compote and vanilla ice cream scoop.', 'strawberry-topping']
    )).lastInsertRowid;
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 100, 'g')`, [r3, ingIds['WW-ING-01']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 50, 'ml')`, [r3, ingIds['WW-ING-03']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 40, 'g')`, [r3, ingIds['WW-ING-07']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 120, 'ml')`, [r3, ingIds['WW-ING-09']]);
    await dbQuery.run(`INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, 1, 'unit')`, [r3, ingIds['WW-ING-11']]);

    // 6. Seed 7 days of historical stock movements & consumption for real interactive charts
    const dayOffsets = [6, 5, 4, 3, 2, 1, 0];
    const cartCycle = [c1Id, c2Id, c3Id, c4Id];
    for (const dOff of dayOffsets) {
      const dStr = new Date(today.getTime() - dOff * 86400000).toISOString().slice(0, 10);
      for (const cId of cartCycle) {
        const premixQty = Number((1.2 + ((dOff + cId) % 3) * 0.45).toFixed(2));
        const milkQty = Number((0.9 + ((dOff + cId) % 2) * 0.4).toFixed(2));
        const chocoQty = Number((0.5 + ((dOff + cId) % 3) * 0.25).toFixed(2));
        await dbQuery.run(
          `INSERT INTO stock_movements (ingredient_id, location_id, type, quantity, unit_cost, reason, notes, created_by, created_by_name, created_at)
           VALUES (?, ?, 'CONSUMPTION', ?, ?, 'Daily Waffle Prep', 'Auto recipe deduction', ?, ?, ?)`,
          [ingIds['WW-ING-01'], cId, premixQty, 190, staffUser.id, staffUser.name, `${dStr} 15:30:00`]
        );
        await dbQuery.run(
          `INSERT INTO stock_movements (ingredient_id, location_id, type, quantity, unit_cost, reason, notes, created_by, created_by_name, created_at)
           VALUES (?, ?, 'CONSUMPTION', ?, ?, 'Daily Waffle Prep', 'Auto recipe deduction', ?, ?, ?)`,
          [ingIds['WW-ING-03'], cId, milkQty, 68, staffUser.id, staffUser.name, `${dStr} 16:00:00`]
        );
        await dbQuery.run(
          `INSERT INTO stock_movements (ingredient_id, location_id, type, quantity, unit_cost, reason, notes, created_by, created_by_name, created_at)
           VALUES (?, ?, 'CONSUMPTION', ?, ?, 'Daily Waffle Prep', 'Auto recipe deduction', ?, ?, ?)`,
          [ingIds['WW-ING-06'], cId, chocoQty, 340, staffUser.id, staffUser.name, `${dStr} 18:15:00`]
        );
      }
    }

    // 7. Seed Wastage Records
    const d1 = new Date(today.getTime() - 2 * 86400000).toISOString().slice(0, 10);
    const d0 = today.toISOString().slice(0, 10);
    await dbQuery.run(
      `INSERT INTO wastage_records (ingredient_id, cart_location_id, quantity, unit, estimated_cost, reason, notes, recorded_by, recorded_by_name, wastage_date)
       VALUES (?, ?, 1.5, 'L', 102, 'Spoiled dairy products', 'Cart chiller door left slightly ajar', ?, ?, ?)`,
      [ingIds['WW-ING-03'], c2Id, rahulUser.id, rahulUser.name, d1]
    );
    await dbQuery.run(
      `INSERT INTO wastage_records (ingredient_id, cart_location_id, quantity, unit, estimated_cost, reason, notes, recorded_by, recorded_by_name, wastage_date)
       VALUES (?, ?, 0.4, 'L', 136, 'Spilled ingredients', 'Dispenser bottle slipped during rush hour', ?, ?, ?)`,
      [ingIds['WW-ING-06'], c1Id, staffUser.id, staffUser.name, d0]
    );

    // 8. Seed Purchase Orders
    const po1 = (await dbQuery.run(
      `INSERT INTO purchase_orders (po_number, supplier_id, destination_location_id, status, total_cost, expected_date, notes, created_by, created_by_name)
       VALUES (?, ?, ?, 'Ordered', ?, ?, ?, ?, ?)`,
      ['PO-8801', s2, whId, 2850, new Date(today.getTime() + 86400000).toISOString().slice(0, 10), 'Morning chilled milk & butter replenishment', whUser.id, whUser.name]
    )).lastInsertRowid;
    await dbQuery.run(`INSERT INTO purchase_order_items (po_id, ingredient_id, ordered_qty, received_qty, unit, unit_cost) VALUES (?, ?, 25, 0, 'L', 68)`, [po1, ingIds['WW-ING-03']]);
    await dbQuery.run(`INSERT INTO purchase_order_items (po_id, ingredient_id, ordered_qty, received_qty, unit, unit_cost) VALUES (?, ?, 2, 0, 'kg', 520)`, [po1, ingIds['WW-ING-04']]);

    // 9. Seed Notifications
    await dbQuery.run(
      `INSERT INTO notifications (target_role, type, title, message, link) VALUES (?, 'OUT_OF_STOCK', ?, ?, ?)`,
      ['ALL', 'Dark Chocolate Sauce out at Cart #3', 'Campus Plaza Cart #3 has 0 L remaining. Approved transfer TRF-2601 is ready to dispatch.', '/transfers']
    );
    await dbQuery.run(
      `INSERT INTO notifications (target_role, type, title, message, link) VALUES (?, 'EXPIRY', ?, ?, ?)`,
      ['ALL', 'Milk batch nearing expiry', 'Fresh Whole Milk batch BCH-03-2612 expires in 3 days. Prioritize FEFO dispatch.', '/wastage']
    );
    await dbQuery.run(
      `INSERT INTO notifications (target_role, type, title, message, link) VALUES (?, 'REQUEST', ?, ?, ?)`,
      ['WAREHOUSE_MANAGER', '2 pending cart restock requests', 'Riverside Express Cart #2 and Food Street Kiosk #1 are waiting for approval.', '/requests']
    );

    console.log('Waffle & Whisk operations seed complete!');
  }
}

async function seedHqData() {
  const branchCount = Number((await dbQuery.get('SELECT COUNT(*) as c FROM hq_branches'))?.c || 0);
  if (branchCount > 0) return;

  console.log('Seeding Waffle HQ central inventory & branch accounts...');
  const branchPassHash = bcrypt.hashSync('cart123', 10);

  // Ensure main admin account has role ADMIN
  await dbQuery.run(`UPDATE users SET role = 'ADMIN', name = 'Main Admin' WHERE username = 'admin'`);

  const branches = [
    { code: 'WW-001', name: 'Waffle & Whisk — Cart 01', location: 'Food Street Hub, Stall #14', contact: 'Priya Sharma', phone: '+91 98765 00101', user: 'ww001', email: 'cart01@waffleandwhisk.com' },
    { code: 'WW-002', name: 'Waffle & Whisk — Cart 02', location: 'Riverside Promenade Deck', contact: 'Rahul Verma', phone: '+91 98765 00102', user: 'ww002', email: 'cart02@waffleandwhisk.com' },
    { code: 'WW-003', name: 'Waffle & Whisk — Cart 03', location: 'Campus South Plaza', contact: 'Ananya Roy', phone: '+91 98765 00103', user: 'ww003', email: 'cart03@waffleandwhisk.com' },
    { code: 'WW-004', name: 'Waffle & Whisk — Cart 04', location: 'Orion Galleria Atrium', contact: 'Kabir Nair', phone: '+91 98765 00104', user: 'ww004', email: 'cart04@waffleandwhisk.com' },
  ];

  const branchIds: Record<string, number> = {};
  for (const b of branches) {
    const bRes = await dbQuery.run(
      `INSERT INTO hq_branches (branch_code, name, location, contact_person, phone, status) VALUES (?, ?, ?, ?, ?, 'Active')`,
      [b.code, b.name, b.location, b.contact, b.phone]
    );
    const bId = bRes.lastInsertRowid;
    branchIds[b.code] = bId;

    const existingUser = await dbQuery.get(`SELECT id FROM users WHERE username = ? OR email = ?`, [b.user, b.email]);
    if (existingUser) {
      await dbQuery.run(`UPDATE users SET role = 'BRANCH', branch_id = ?, name = ? WHERE id = ?`, [bId, b.name, existingUser.id]);
    } else {
      await dbQuery.run(
        `INSERT INTO users (name, email, username, phone, password_hash, role, status, branch_id) VALUES (?, ?, ?, ?, ?, 'BRANCH', 'ACTIVE', ?)`,
        [b.name, b.email, b.user, b.phone, branchPassHash, bId]
      );
    }
  }

  // Seed 16 central raw materials across the 8 categories
  const mats = [
    { sku: 'MAT-001', name: 'Chocolate Sauce', cat: 'Chocolate and spreads', desc: 'Rich Belgian chocolate drizzle (500 ml squeeze bottle)', img: '/assets/chocolate-sauce.jpg', unit: 'Bottles', inc: 1, min: 4, cost: 165, phys: 10 },
    { sku: 'MAT-002', name: 'White Chocolate Sauce', cat: 'Chocolate and spreads', desc: 'Silky ivory cocoa topping (500 ml bottle)', img: '/assets/white-chocolate-sauce.svg', unit: 'Bottles', inc: 1, min: 3, cost: 175, phys: 8 },
    { sku: 'MAT-003', name: 'Dark Chocolate Sauce', cat: 'Chocolate and spreads', desc: '70% Belgian dark ganache sauce (500 ml bottle)', img: '/assets/dark-chocolate-sauce.svg', unit: 'Bottles', inc: 1, min: 3, cost: 185, phys: 2 }, // LOW STOCK: Only 2 left
    { sku: 'MAT-004', name: 'Belgian Waffle Premix', cat: 'Waffle ingredients', desc: 'Signature crisp-golden waffle batter mix (5 kg pack)', img: '/assets/premix.jpg', unit: 'Kilograms', inc: 1, min: 10, cost: 190, phys: 40 },
    { sku: 'MAT-005', name: 'Artisanal Pastry Flour', cat: 'Waffle ingredients', desc: 'Fine sifted baking flour', img: '/assets/flour.jpg', unit: 'Kilograms', inc: 1, min: 8, cost: 65, phys: 30 },
    { sku: 'MAT-006', name: 'Fresh Whole Milk', cat: 'Dairy', desc: 'Chilled full-cream milk (1 L carton)', img: '/assets/milk.jpg', unit: 'Litres', inc: 1, min: 8, cost: 68, phys: 22 },
    { sku: 'MAT-007', name: 'Unsalted Cultured Butter', cat: 'Dairy', desc: 'Creamery butter blocks (500 g)', img: '/assets/butter.jpg', unit: 'Kilograms', inc: 0.5, min: 4, cost: 520, phys: 12 },
    { sku: 'MAT-008', name: 'Farm Fresh Eggs', cat: 'Dairy', desc: 'Grade-A fresh eggs (30 pcs tray)', img: '/assets/eggs.svg', unit: 'Packets', inc: 1, min: 4, cost: 210, phys: 14 },
    { sku: 'MAT-009', name: 'Fine Castor Sugar', cat: 'Other materials', desc: 'Dissolves smoothly for batters & dusting', img: '/assets/sugar-jar.svg', unit: 'Kilograms', inc: 1, min: 5, cost: 75, phys: 18 },
    { sku: 'MAT-010', name: 'Strawberry Compote Topping', cat: 'Fruits', desc: 'Chunky ruby strawberry fruit glaze', img: '/assets/strawberry-topping.jpg', unit: 'Bottles', inc: 1, min: 3, cost: 240, phys: 0 }, // OUT OF STOCK example
    { sku: 'MAT-011', name: 'Pure Amber Maple Syrup', cat: 'Syrups', desc: 'Canadian Grade-A amber maple syrup (1 L)', img: '/assets/maple-syrup.svg', unit: 'Litres', inc: 1, min: 4, cost: 480, phys: 11 },
    { sku: 'MAT-012', name: 'Madagascar Vanilla Ice Cream', cat: 'Toppings', desc: 'Scoopable artisan gelato tub (4 L)', img: '/assets/ice-cream.svg', unit: 'Boxes', inc: 1, min: 3, cost: 640, phys: 10 },
    { sku: 'MAT-013', name: 'Waffle Packaging Boxes', cat: 'Packaging', desc: 'Ventilated eco kraft clamshell (50 pcs/box)', img: '/assets/waffle-packaging.svg', unit: 'Boxes', inc: 1, min: 6, cost: 240, phys: 24 },
    { sku: 'MAT-014', name: 'Beverage Paper Cups', cat: 'Packaging', desc: '350 ml insulated cups with lids (50 pcs/pack)', img: '/assets/paper-cups.svg', unit: 'Packets', inc: 1, min: 5, cost: 185, phys: 20 },
    { sku: 'MAT-015', name: 'Disposable Wooden Spoons', cat: 'Packaging', desc: 'Food-grade birchwood dessert spoons (100 pcs/pack)', img: '/assets/cutlery.svg', unit: 'Packets', inc: 1, min: 5, cost: 130, phys: 20 },
    { sku: 'MAT-016', name: 'Café Serviette Napkins', cat: 'Other materials', desc: '2-ply embossed table napkins (100 pcs/pack)', img: '/assets/napkins.svg', unit: 'Packets', inc: 1, min: 6, cost: 60, phys: 28 },
  ];

  const matIds: Record<string, number> = {};
  const moveStock = async (
    sku: string,
    type: string,
    physDelta: number,
    resDelta: number,
    when: string,
    reason: string,
    ref?: { orderId: number; branchId: number; actor: string }
  ) => {
    if (!physDelta && !resDelta) return;
    const inv = await dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [matIds[sku]]);
    const phys = Number(inv.physical_quantity);
    const res = Number(inv.reserved_quantity);
    await dbQuery.run(`UPDATE central_inventory SET physical_quantity = ?, reserved_quantity = ? WHERE material_id = ?`, [
      phys + physDelta,
      res + resDelta,
      matIds[sku],
    ]);
    await dbQuery.run(
      `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`,
      [matIds[sku], type, physDelta, resDelta, phys, phys + physDelta, res, res + resDelta, ref?.orderId ?? null, ref?.branchId ?? null, ref?.actor ?? 'Main Admin', reason, when]
    );
  };
  for (const m of mats) {
    const mRes = await dbQuery.run(
      `INSERT INTO hq_materials (sku, name, category, description, image_path, unit, quantity_increment, low_stock_threshold, internal_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [m.sku, m.name, m.cat, m.desc, m.img, m.unit, m.inc, m.min, m.cost]
    );
    const mId = mRes.lastInsertRowid;
    matIds[m.sku] = mId;

    await dbQuery.run(`INSERT INTO central_inventory (material_id, physical_quantity, reserved_quantity) VALUES (?, 0, 0)`, [mId]);
    await moveStock(m.sku, 'Stock added', m.phys, 0, '-2 days', 'Opening warehouse stock');
  }

  // Sample orders. Each one is replayed step by step so that order times, stock levels and the ledger all agree.
  type Step = [status: string, when: string, by: 'HQ' | 'BRANCH', note?: string];
  const seedOrder = async (
    num: number,
    code: string,
    notes: string,
    lines: Array<[sku: string, qty: number]>,
    steps: Step[]
  ) => {
    const branchName = branches.find((b) => b.code === code)!.name;
    const orderNumber = `WW-ORD-${String(num).padStart(4, '0')}`;
    const orderId = (await dbQuery.run(
      `INSERT INTO hq_orders (order_number, branch_id, requested_by_name, status, notes, idempotency_key, created_at)
       VALUES (?, ?, ?, 'Order Placed', ?, ?, datetime('now', ?))`,
      [orderNumber, branchIds[code], branchName, notes, `SEED-ORD-${num}`, steps[0][1]]
    )).lastInsertRowid;
    for (const [sku, qty] of lines) {
      const m = mats.find((x) => x.sku === sku)!;
      await dbQuery.run(
        `INSERT INTO hq_order_items (order_id, material_id, material_name_snapshot, image_path_snapshot, quantity, unit_snapshot) VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, matIds[sku], m.name, m.img, qty, m.unit]
      );
    }
    for (const [i, [status, when, by, note]] of steps.entries()) {
      const actor = by === 'HQ' ? 'Main Admin' : branchName;
      await dbQuery.run(
        `INSERT INTO hq_order_status_history (order_id, previous_status, updated_status, updated_by, notes, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', ?))`,
        [orderId, i ? steps[i - 1][0] : null, status, actor, note || '', when]
      );
      const column: Record<string, string> = {
        Approved: 'approved_at',
        Preparing: 'preparing_at',
        Dispatched: 'dispatched_at',
        Delivered: 'delivered_at',
      };
      if (column[status]) {
        await dbQuery.run(`UPDATE hq_orders SET status = ?, ${column[status]} = datetime('now', ?) WHERE id = ?`, [status, when, orderId]);
      }
      if (status === 'Delivered') await dbQuery.run(`UPDATE hq_orders SET delivered_by_name = ? WHERE id = ?`, [actor, orderId]);
      for (const [sku, qty] of lines) {
        const ref = { orderId, branchId: branchIds[code], actor };
        if (status === 'Order Placed') await moveStock(sku, 'Stock reserved', 0, qty, when, `Reserved for ${orderNumber}`, ref);
        if (status === 'Dispatched') await moveStock(sku, 'Stock dispatched', -qty, -qty, when, `Dispatched ${orderNumber}`, ref);
      }
    }
    return orderId;
  };

  await seedOrder(1, 'WW-004', 'Weekend prep', [['MAT-014', 4]], [
    ['Order Placed', '-26 hours', 'BRANCH'],
    ['Approved', '-24 hours', 'HQ'],
    ['Preparing', '-23 hours', 'HQ'],
    ['Dispatched', '-22 hours', 'HQ'],
    ['Delivered', '-20 hours', 'BRANCH'],
  ]);
  const ord3 = await seedOrder(2, 'WW-003', 'Afternoon van delivery', [['MAT-011', 2]], [
    ['Order Placed', '-6 hours', 'BRANCH'],
    ['Approved', '-5 hours', 'HQ'],
    ['Preparing', '-4 hours', 'HQ'],
    ['Dispatched', '-40 minutes', 'HQ', 'Out for delivery'],
  ]);
  await seedOrder(3, 'WW-001', 'Morning rush replenishment', [['MAT-001', 5], ['MAT-004', 5]], [
    ['Order Placed', '-3 hours', 'BRANCH'],
    ['Approved', '-2 hours', 'HQ'],
    ['Preparing', '-1 hours', 'HQ', 'Packing crates in warehouse'],
  ]);
  const ord2 = await seedOrder(4, 'WW-002', 'Need chilled milk and boxes before 4 PM', [['MAT-006', 4], ['MAT-013', 2]], [
    ['Order Placed', '-25 minutes', 'BRANCH'],
  ]);

  // Seed Notifications
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, type, related_order_id, title, message) VALUES ('ADMIN', 'ORDER_NEW', ?, 'New order WW-ORD-0004', 'Waffle & Whisk — Cart 02 ordered Fresh Whole Milk (4 Litres) and Waffle Packaging Boxes (2 Boxes).')`,
    [ord2]
  );
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, type, related_material_id, title, message) VALUES ('ADMIN', 'OUT_OF_STOCK', ?, 'Strawberry Compote Topping is out of stock', 'Central inventory has 0 Bottles available.')`,
    [matIds['MAT-010']]
  );
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message) VALUES ('BRANCH', ?, 'ORDER_DISPATCHED', ?, 'WW-ORD-0002 is on the way', 'Your order has been dispatched from the central warehouse.')`,
    [branchIds['WW-003'], ord3]
  );

  console.log('Waffle HQ central inventory & branch accounts seeded!');
}
