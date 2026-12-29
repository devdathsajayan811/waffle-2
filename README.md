# Waffle HQ — Waffle & Whisk Internal Inventory & Branch Ordering Platform

**Fresh stock. Happy carts.**

Waffle HQ is an internal raw-material ordering and shared central inventory web application connecting one central administrator (`ADMIN`) with multiple physical Waffle & Whisk food carts and branches (`BRANCH`).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 3, Framer Motion, Lucide React, `qrcode.react`
- **Backend:** Express, TypeScript (`tsx`), JWT authentication, Server-Sent Events (SSE) real-time sync (`/api/hq/events`)
- **Database:** SQLite on disk (`better-sqlite3`) in `waffle_wisk.db`, with `CHECK` constraints and `BEGIN IMMEDIATE` atomic transactions. A change is on the disk before anyone is told it worked. Checked backups are made daily.

---

## Quick Setup & Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start development servers (Express API on port `5000` + Vite UI on port `7000`):**
   ```bash
   npm run dev
   ```
   Open [http://localhost:7000](http://localhost:7000) in your browser.

3. **Build for production & run type-checking:**
   ```bash
   npm run build
   ```

4. **Individual server / client commands:**
   - Backend only: `npm run server`
   - Frontend only: `npm run client`

5. **Run the API tests** (they use a temporary database, never `waffle_wisk.db`):
   ```bash
   npm test
   ```

### Environment variables

| Name | Purpose |
| :--- | :--- |
| `JWT_SECRET` | Signs login tokens. Use 32 or more random characters. **Set this on any deployed server.** Without it a live server makes up a random key, so everyone is signed out at each restart. |
| `ADMIN_PASSWORD` | **Needed for the first sign-in on a live site** (8+ characters). Replaces the demo admin password at startup; ignored once the admin has their own. |
| `WAFFLE_DB_PATH` | Where the SQLite file is kept. **On a live server this must be on a permanent disk.** Default: `waffle_wisk.db` in the project folder. |
| `WAFFLE_BACKUP_DIR` | Where backups are kept. Default: a `backups` folder beside the database. |
| `PORT` | API port. Default: `5000`. |
| `TRUST_PROXY` | How many proxies sit in front of the server (ask your host). Without it, everyone behind a proxy shares one address, and so one wrong-password limit. Default: none. |
| `ALLOWED_ORIGINS` | Other websites that may call the API, separated by commas. Default: none. |

Put these in a file named `.env` (copy `.env.example`). Git ignores `.env`, so keys stay out of the repository.

### Sign-in protection

- 10 wrong passwords for an account from one address, or 50 across all accounts, block that address for up to 15 minutes. Restarting the server clears this.
- Changing or resetting a password, or switching a branch off, signs that account out everywhere. The device that changed its own password stays signed in.
- Pages may only load content from this site and Google Fonts. Allow anything new in `server/headers.ts`.

### Putting it online

Use one always-on server with a permanent disk. **Vercel and similar serverless hosts won't work:** they have no permanent disk and run several copies at once.

`render.yaml` holds the setup for Render: a paid web service in Singapore with a 1 GB disk.

1. Push the project to GitHub, then in Render choose **New → Blueprint** and pick the repository.
2. Enter an `ADMIN_PASSWORD` when asked. The login key is made for you.
3. When it is live, sign in at `/admin/login` as `admin`, then add your branches and stock. A live site starts empty.
4. Check how many proxies the host uses and set `TRUST_PROXY`.

Updates take the site offline for a few seconds, because only one server can use the disk.

### Backups

The server makes a checked backup every 24 hours and keeps the newest 14. Settings shows the last one, and the admin gets a notification if one fails.

```bash
npm run backup                 # make one now
npm run restore                # list them
npm run restore -- latest      # choose one (or give its name), then restart the server
npm run restore -- cancel      # changed your mind before restarting
```

A restore replaces everything since that backup. The data it replaces is kept as `backups/before-restore-….db`, which can be restored the same way.

**These backups sit on the same disk as the database.** They cover mistakes and damage, but not losing the disk or the hosting account. Download a copy regularly and keep it private: it holds all orders and password hashes.

---

## Order Lifecycle

The rules live in `shared/rules.ts` and are used by both the server and the screens.

`Order Placed → Approved → Preparing → Dispatched → Delivered`

| Change | Who | Effect on stock |
| :--- | :--- | :--- |
| Order Placed | Branch | Reserves the items |
| Approved, Preparing | Admin | None |
| Dispatched | Admin | Takes the items off the shelf and out of the reservation |
| Delivered | Branch (or Admin) | None |
| Cancelled | Branch, any time before dispatch | Releases the reservation |
| Rejected (reason required) | Admin, any time before dispatch | Releases the reservation |

Steps can't be skipped or undone. Bottles, boxes, packets and pieces are whole numbers only, and orders must be a multiple of the ingredient's order step.

---

## Prices, Customers and GST

- **Whose cart:** every branch is either the shop's own cart (stock moves, nothing is charged, no prices shown) or a separate business (sees prices and is charged). Branches made before this was added count as own carts.
- **Prices** are per unit. An item with no selling price can't be ordered by a separate business. Own carts are unaffected.
- **GST** is charged only when Settings → GST says the shop is registered under the regular scheme. The default is "Not confirmed yet", which charges none. Then each item needs a GST rate, and the tax is CGST + SGST within the shop's state or IGST outside it.
- **Totals** are worked out on the server in whole paise (`shared/pricing.ts`), and an order is refused if its total no longer matches what the person was shown. Prices and tax are copied onto the order, so later changes never alter it.

---

## Database Schema, Migrations & Real-Time Inventory Model

On startup, `initDb()` in `server/db.ts`:
1. Initializes `waffle_wisk.db` (if absent) and runs schema creation + automatic `users` table migration (`branch_id`, strict `'ADMIN' | 'BRANCH'` role normalization).
2. Enforces central inventory integrity constraints:
   - `physical_quantity >= 0`
   - `reserved_quantity >= 0`
   - `reserved_quantity <= physical_quantity`
   - `available_quantity = physical_quantity - reserved_quantity`
3. In development only, seeds demo data via `seedHqData()` when `hq_branches` is empty (a new live site starts with just the admin account):
   - 1 Main Administrator account
   - 4 Branch accounts (`WW-001` through `WW-004`)
   - 16 Central raw materials (`MAT-001` through `MAT-016` across 8 categories)
   - 4 Sample branch orders (`WW-ORD-0001` through `WW-ORD-0004`)
4. Uses `BEGIN IMMEDIATE` transactions, conditional stock updates, and `idempotency_key` deduplication so simultaneous branch orders cannot oversell stock or create duplicate reservations.
5. Uses an append-only `hq_stock_movements` ledger (`Added`, `Adjusted`, `Reserved`, `Released`, `Dispatched`, `Returned`).

To reset the local database back to the clean seeded state, stop the server, remove `waffle_wisk.db` (and `waffle_wisk.db-wal` / `-shm` if present), then start `npm run dev` again.

---

## Test Accounts

These are filled in by buttons on the login page during development only; production builds leave the buttons out. **These passwords work only with `npm run dev` or `npm run server`.** Everywhere else (`npm start`, `NODE_ENV=production`) they are refused: set `ADMIN_PASSWORD` to sign in as admin, then give each branch a new password from its page under Branches.

Branches sign in at `/login` and management at `/admin/login`. Both use `POST /api/auth/login`, and the account's role decides which side opens:

| Role | Account Name | Login ID / Username | Password | Scope |
| :--- | :--- | :--- | :--- | :--- |
| **Main Admin** | Central Administrator | `admin` | `admin123` | Central Inventory, All Orders, Branches, Stock History, Settings |
| **Branch** | Cart 01 (`WW-001`) | `ww001` (or `WW-001`) | `cart123` | Shared Availability, Order Basket, Own Orders & Tracking |
| **Branch** | Cart 02 (`WW-002`) | `ww002` (or `WW-002`) | `cart123` | Shared Availability, Order Basket, Own Orders & Tracking |
| **Branch** | Cart 03 (`WW-003`) | `ww003` (or `WW-003`) | `cart123` | Shared Availability, Order Basket, Own Orders & Tracking |
| **Branch** | Cart 04 (`WW-004`) | `ww004` (or `WW-004`) | `cart123` | Shared Availability, Order Basket, Own Orders & Tracking |

---

## Asset & Component Notes

- **Brand Logo & Illustrations:** Stored locally in `public/assets/` (`public/waffle_logo.png` and `public/assets/waffle-logo.png` serve as the Waffle & Whisk emblem; replace those files directly if swapping in a master vector/PNG logo).
- **Supplied Tracker Components:** `src/components/ui/order-status-tracker.tsx` (`OrderStatusTracker`, status and five-step progress) and `src/components/ui/tracker-card.tsx` (`PackageTrackerCard`, the parcel label with a local `QRCodeSVG` and `.conveyor-bg`) are used on the branch order tracking page.
- **Shared UI:** `src/components/shared.tsx` holds the pieces used on most screens (stock meter, quantity stepper, order progress, notices, toasts and confirmations).
