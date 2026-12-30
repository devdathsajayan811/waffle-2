import { GstStatus } from '../shared/gst.js';
import { Amounts, TaxRules, priceLine, saleProblem, sumAmounts } from '../shared/pricing.js';
import { dbQuery } from './db.js';
import { HttpError } from './http.js';

export async function shopTax(): Promise<Omit<TaxRules, 'place_state'>> {
  const s = await dbQuery.get(`SELECT gst_status, price_includes_gst, state_code FROM business_settings WHERE id = 1`);
  return {
    gst_status: (s?.gst_status || 'UNCONFIRMED') as GstStatus,
    price_includes_gst: !!s?.price_includes_gst,
    shop_state: s?.state_code || '',
  };
}

export interface PricedOrder {
  rules: TaxRules;
  lines: Map<number, Amounts & { price_paise: number; gst_rate: number | null; hsn_code: string }>;
  totals: Amounts;
}

/** What a customer pays for these quantities, from the saved prices only. Null for the shop's own carts: that is a stock transfer. */
export async function priceOrder(branch: { ownership: string; state_code: string }, quantities: Map<number, number>): Promise<PricedOrder | null> {
  if (branch.ownership !== 'CUSTOMER') return null;
  const rules: TaxRules = { ...await shopTax(), place_state: branch.state_code };
  if (rules.gst_status === 'REGULAR' && !rules.place_state) {
    throw new HttpError(409, 'Your state is missing, so GST can\'t be worked out. Ask the warehouse to add it.');
  }
  const lines: PricedOrder['lines'] = new Map();
  for (const [id, quantity] of quantities) {
    const m = await dbQuery.get(`SELECT name, is_active, price_paise, gst_rate, hsn_code FROM hq_materials WHERE id = ?`, [id]);
    if (!m) throw new HttpError(409, 'One of these materials no longer exists. Please remove it and try again.');
    if (!m.is_active) throw new HttpError(409, `${m.name} is no longer offered. Please remove it from your basket.`);
    if (saleProblem(m, rules.gst_status)) throw new HttpError(409, `${m.name} has no price yet. Please remove it, or ask the warehouse.`);
    const gst_rate = rules.gst_status === 'REGULAR' ? Number(m.gst_rate) : null;
    lines.set(id, { price_paise: m.price_paise, gst_rate, hsn_code: m.hsn_code, ...priceLine(quantity, m.price_paise, gst_rate, rules) });
  }
  return { rules, lines, totals: sumAmounts([...lines.values()]) };
}
