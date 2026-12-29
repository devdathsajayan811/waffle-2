// Money. Everything is in whole paise, because fractions of a rupee don't add up exactly in floating point.
import type { GstStatus } from './gst.js';

export interface TaxRules {
  gst_status: GstStatus;
  /** Whether the prices already contain GST. Only matters for a REGULAR shop. */
  price_includes_gst: boolean;
  shop_state: string;
  /** Where the goods are delivered */
  place_state: string;
}
export interface Amounts {
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
}

/** "118.5" → 11850. Null unless it is an amount above zero with at most two decimals. */
export function rupeesToPaise(value: unknown): number | null {
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) || null;
}

/** Why a customer can't buy this yet, or null. */
export function saleProblem(m: { price_paise?: number | null; gst_rate?: number | null }, status: GstStatus): 'no-price' | 'no-rate' | null {
  if (!m.price_paise) return 'no-price';
  return status === 'REGULAR' && (m.gst_rate === null || m.gst_rate === undefined) ? 'no-rate' : null;
}

export function priceLine(quantity: number, pricePaise: number, gstRate: number | null, rules: TaxRules): Amounts {
  // Quantities have at most 4 decimals, so this stays in whole numbers until the single rounding
  const amount = Math.round((Math.round(quantity * 10000) * pricePaise) / 10000);
  const none = { cgst_paise: 0, sgst_paise: 0, igst_paise: 0 };
  if (rules.gst_status !== 'REGULAR' || !gstRate) return { taxable_paise: amount, ...none, total_paise: amount };

  const share = rules.price_includes_gst ? gstRate / (100 + gstRate) : gstRate / 100;
  // Within a state the tax is two equal halves (CGST and SGST); between states it is one IGST amount
  const sameState = rules.shop_state === rules.place_state;
  const half = sameState ? Math.round((amount * share) / 2) : 0;
  const igst = sameState ? 0 : Math.round(amount * share);
  const tax = half * 2 + igst;
  return {
    taxable_paise: rules.price_includes_gst ? amount - tax : amount,
    cgst_paise: half,
    sgst_paise: half,
    igst_paise: igst,
    total_paise: rules.price_includes_gst ? amount : amount + tax,
  };
}

/** The order's figures are the sum of its lines, so a bill always adds up. */
export function sumAmounts(lines: Amounts[]): Amounts {
  const sum = (key: keyof Amounts) => lines.reduce((total, l) => total + l[key], 0);
  return {
    taxable_paise: sum('taxable_paise'),
    cgst_paise: sum('cgst_paise'),
    sgst_paise: sum('sgst_paise'),
    igst_paise: sum('igst_paise'),
    total_paise: sum('total_paise'),
  };
}
