// Shop, customer and GST details: what counts as valid. Used by both the API and the screens.

/** UNCONFIRMED until the owner has checked with an accountant. Only REGULAR shops may charge GST. */
export const GST_STATUSES = ['UNCONFIRMED', 'UNREGISTERED', 'COMPOSITION', 'REGULAR'] as const;
export type GstStatus = (typeof GST_STATUSES)[number];
export const isGstStatus = (s: unknown): s is GstStatus => (GST_STATUSES as readonly unknown[]).includes(s);

/** Main rates since 22 September 2025. The right one for each item comes from its HSN code. */
export const GST_RATES = [0, 5, 18, 40] as const;

export const STATES: Record<string, string> = {
  '35': 'Andaman and Nicobar Islands', '37': 'Andhra Pradesh', '12': 'Arunachal Pradesh', '18': 'Assam', '10': 'Bihar',
  '04': 'Chandigarh', '22': 'Chhattisgarh', '26': 'Dadra and Nagar Haveli and Daman and Diu', '07': 'Delhi', '30': 'Goa',
  '24': 'Gujarat', '06': 'Haryana', '02': 'Himachal Pradesh', '01': 'Jammu and Kashmir', '20': 'Jharkhand', '29': 'Karnataka',
  '32': 'Kerala', '38': 'Ladakh', '31': 'Lakshadweep', '23': 'Madhya Pradesh', '27': 'Maharashtra', '14': 'Manipur',
  '17': 'Meghalaya', '15': 'Mizoram', '13': 'Nagaland', '21': 'Odisha', '34': 'Puducherry', '03': 'Punjab', '08': 'Rajasthan',
  '11': 'Sikkim', '33': 'Tamil Nadu', '36': 'Telangana', '16': 'Tripura', '09': 'Uttar Pradesh', '05': 'Uttarakhand', '19': 'West Bengal',
};
/** For dropdowns. A plain object would put codes like "24" before "04". */
export const STATE_OPTIONS = Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]));

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Checks the pattern, the state code and the check character, which catches most typing mistakes. */
export function isValidGstin(gstin: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) || !STATES[gstin.slice(0, 2)]) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = DIGITS.indexOf(gstin[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return DIGITS[(36 - (sum % 36)) % 36] === gstin[14];
}

/** The first two digits of a GSTIN are its state. Returns what is wrong, or null. */
export function gstinProblem(gstin: string, stateCode: string): string | null {
  if (!gstin) return null;
  if (!isValidGstin(gstin)) return "That GSTIN isn't valid. Check all 15 characters.";
  if (gstin.slice(0, 2) !== stateCode) return `That GSTIN belongs to ${STATES[gstin.slice(0, 2)]}. Choose the matching state.`;
  return null;
}

/** An Indian mobile number as +91XXXXXXXXXX, or null. */
export function indianMobile(value: string): string | null {
  const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(value.replace(/[\s()-]/g, ''));
  return m ? `+91${m[1]}` : null;
}

/** Any phone, including landlines. */
export const looksLikePhone = (value: string) => /^\+?[\d\s()-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/\D/g, ''));
