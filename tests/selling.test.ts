import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { gstinProblem, indianMobile, isValidGstin } from '../shared/gst';
import { TaxRules, priceLine, rupeesToPaise, sumAmounts } from '../shared/pricing';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-selling-'));
process.env.NODE_ENV = 'test';
process.env.WAFFLE_DB_PATH = path.join(dir, 'test.db');

const MH = '27AAPFU0939F1ZV'; // a valid Maharashtra GSTIN
let server: Server;
let base = '';
let admin = '';
let own = '';
let customer = '';
let flour: any;
let milk: any;

async function call(token: string, method: string, url: string, body?: unknown) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const login = async (identifier: string, password: string) => (await call('', 'POST', '/auth/login', { identifier, password })).body.token;
const price = (id: number, body: unknown) => call(admin, 'PUT', `/hq/inventory/${id}`, body);
const settings = (body: unknown) => call(admin, 'PUT', '/settings', body);
const quote = (token: string, items: unknown) => call(token, 'POST', '/hq/orders/quote', { items });
const order = (token: string, items: unknown, expected_total_paise?: number) => call(token, 'POST', '/hq/orders', { items, expected_total_paise });

before(async () => {
  const { app } = await import('../server/index');
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  admin = await login('admin', 'admin123');
  own = await login('WW-001', 'cart123');
  const created = await call(admin, 'POST', '/hq/branches', {
    name: 'Sana Cafe', location: 'Beach', contact_person: 'Sana', username: 'sana', password: 'secret1',
    ownership: 'CUSTOMER', state_code: '27', whatsapp: '098765 43210',
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.whatsapp, '+919876543210');
  customer = await login('sana', 'secret1');
  const all = (await call(admin, 'GET', '/hq/inventory')).body;
  flour = all.find((m: any) => m.sku === 'MAT-005');
  milk = all.find((m: any) => m.sku === 'MAT-006');
});
after(async () => {
  server.close();
  server.closeAllConnections();
  (await import('../server/db')).closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

const rules = (r: Partial<TaxRules> = {}): TaxRules => ({ gst_status: 'REGULAR', price_includes_gst: false, shop_state: '27', place_state: '27', ...r });
const amounts = (a: any) => [a.taxable_paise, a.cgst_paise, a.sgst_paise, a.igst_paise, a.total_paise];

test('tax is worked out correctly for each kind of sale', () => {
  assert.deepEqual(amounts(priceLine(1, 10000, 18, rules())), [10000, 900, 900, 0, 11800], 'same state');
  assert.deepEqual(amounts(priceLine(1, 10000, 18, rules({ place_state: '29' }))), [10000, 0, 0, 1800, 11800], 'another state');
  assert.deepEqual(amounts(priceLine(1, 11800, 18, rules({ price_includes_gst: true }))), [10000, 900, 900, 0, 11800], 'included');
  assert.deepEqual(amounts(priceLine(2.5, 3999, 5, rules())), [9998, 250, 250, 0, 10498], 'part quantities round once');
  for (const gst_status of ['UNCONFIRMED', 'UNREGISTERED', 'COMPOSITION'] as const)
    assert.deepEqual(amounts(priceLine(1, 10000, 18, rules({ gst_status }))), [10000, 0, 0, 0, 10000], gst_status);
});

test('every amount adds up to the paisa, whatever the price', () => {
  for (const included of [true, false]) for (const place_state of ['27', '29']) for (const rate of [0, 5, 18, 40]) {
    const lines = [];
    for (let p = 1; p < 3000; p += 7) {
      const l = priceLine(0.3, p, rate, rules({ price_includes_gst: included, place_state }));
      assert.equal(l.taxable_paise + l.cgst_paise + l.sgst_paise + l.igst_paise, l.total_paise);
      assert.equal(l.cgst_paise, l.sgst_paise);
      lines.push(l);
    }
    const t = sumAmounts(lines);
    assert.equal(t.taxable_paise + t.cgst_paise + t.sgst_paise + t.igst_paise, t.total_paise);
  }
});

test('prices, GSTINs and phone numbers are checked', async () => {
  assert.deepEqual(['118.5', '0.29', 1.1, '0', '-5', '1.234', '', 'abc'].map(rupeesToPaise), [11850, 29, 110, null, null, null, null, null]);
  assert.ok(isValidGstin(MH));
  assert.ok(!isValidGstin('27AAPFU0939F1ZW'), 'one wrong character');
  assert.match(gstinProblem(MH, '29')!, /Maharashtra/);
  assert.deepEqual(['9876543210', '+91 98765-43210', '1234567890', 'abc'].map(indianMobile), ['+919876543210', '+919876543210', null, null]);

  for (const bad of [{ selling_price: -1 }, { selling_price: '1.999' }, { gst_rate: 999 }, { hsn_code: '12' }]) assert.equal((await price(flour.id, bad)).status, 400, JSON.stringify(bad));
  for (const bad of [{ gstin: 'NOT-A-GSTIN' }, { default_gst_percent: 999 }, { phone: 'abc' }, { gst_status: 'REGULAR' }, { state_code: '99' }])
    assert.equal((await settings(bad)).status, 400, JSON.stringify(bad));
  const branch = { name: 'X', location: 'Y', contact_person: 'Z', username: 'xyz', password: 'secret1' };
  for (const bad of [{}, { ownership: 'CUSTOMER' }, { ownership: 'CUSTOMER', state_code: '27', whatsapp: 'abc' }, { ownership: 'OWN', phone: 'abc' }])
    assert.equal((await call(admin, 'POST', '/hq/branches', { ...branch, ...bad })).status, 400, JSON.stringify(bad));
});

test("the shop's own carts order as before: no prices shown and nothing charged", async () => {
  await price(flour.id, { selling_price: '50' });
  const seen = (await call(own, 'GET', '/hq/inventory')).body.find((m: any) => m.id === flour.id);
  for (const k of ['price_paise', 'gst_rate', 'hsn_code', 'sale_problem']) assert.ok(!(k in seen), k);
  assert.deepEqual((await quote(own, [{ material_id: flour.id, quantity: 1 }])).body, { charge_type: 'TRANSFER' });
  const placed = await order(own, [{ material_id: milk.id, quantity: 1 }]); // has no price
  assert.equal(placed.status, 201);
  assert.deepEqual([placed.body.charge_type, placed.body.total_paise], ['TRANSFER', null]);
});

test('a customer pays the saved price, with no GST until it is confirmed', async () => {
  await price(flour.id, { selling_price: '50.50', gst_rate: 5, hsn_code: '1101' });
  const items = [{ material_id: flour.id, quantity: 2 }];
  const q = (await quote(customer, items)).body;
  assert.deepEqual([q.charge_type, ...amounts(q)], ['SALE', 10100, 0, 0, 0, 10100]);
  assert.equal((await quote(customer, [{ material_id: milk.id, quantity: 1 }])).status, 409, 'not priced yet');

  assert.equal((await order(customer, items)).status, 409, 'the total must have been shown');
  assert.equal((await order(customer, items, 1)).status, 409, "a made-up total doesn't work");
  const tampered = await call(customer, 'POST', '/hq/orders', { items: [{ ...items[0], price_paise: 1 }], expected_total_paise: 2 });
  assert.equal(tampered.status, 409, 'prices in the request are ignored');

  const before = (await call(admin, 'GET', '/hq/inventory')).body.find((m: any) => m.id === flour.id).reserved_quantity;
  await price(flour.id, { selling_price: '60' });
  assert.equal((await order(customer, items, q.total_paise)).status, 409, 'price went up meanwhile');
  assert.equal((await call(admin, 'GET', '/hq/inventory')).body.find((m: any) => m.id === flour.id).reserved_quantity, before);

  const placed = (await order(customer, items, 12000)).body;
  await price(flour.id, { selling_price: '999' });
  const later = (await call(customer, 'GET', `/hq/orders/${placed.id}`)).body;
  assert.deepEqual([later.total_paise, later.items[0].price_paise], [12000, 6000], 'a placed order keeps its price');
});

test('a regular shop charges GST by state, and only on items with a rate', async () => {
  assert.equal((await settings({ gst_status: 'REGULAR', gstin: MH, state_code: '29' })).status, 400, 'state must match the GSTIN');
  assert.equal((await settings({ gst_status: 'REGULAR', gstin: MH, state_code: '27' })).status, 200);
  await price(flour.id, { selling_price: '100', gst_rate: 18 });
  await price(milk.id, { selling_price: '70' });
  const items = [{ material_id: flour.id, quantity: 1 }];

  assert.deepEqual(amounts((await quote(customer, items)).body), [10000, 900, 900, 0, 11800]);
  assert.equal((await quote(customer, [{ material_id: milk.id, quantity: 1 }])).status, 409, 'no GST rate');

  const id = (await call(admin, 'GET', '/hq/branches')).body.find((b: any) => b.name === 'Sana Cafe').id;
  await call(admin, 'PUT', `/hq/branches/${id}`, { state_code: '29' });
  const placed = (await order(customer, items, 11800)).body;
  assert.deepEqual([...amounts(placed), placed.items[0].gst_rate], [10000, 0, 0, 1800, 11800, 18]);

  await settings({ price_includes_gst: true });
  assert.equal((await quote(customer, items)).body.total_paise, 10000);
});
