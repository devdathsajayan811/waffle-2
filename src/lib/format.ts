/** The API stores UTC as "YYYY-MM-DD HH:MM:SS". Without a zone the browser would read that as local time. */
export function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "Today, 4:15 PM", "Yesterday, 9:02 AM" or "12 Dec, 4:15 PM" */
export function formatDateTime(value?: string | null): string {
  const d = parseDate(value);
  if (!d) return '—';
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  if (isSameDay(d, now)) return `Today, ${time}`;
  if (isSameDay(d, yesterday)) return `Yesterday, ${time}`;
  return `${formatDate(value)}, ${time}`;
}

/** The same, for the middle of a sentence: "Placed today, 4:15 PM" */
export const dateInText = (value?: string | null) =>
  formatDateTime(value).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase());

export function formatDate(value?: string | null): string {
  const d = parseDate(value);
  if (!d) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** How long something has been waiting: "25 min", "3 h", "2 days" */
export function formatAge(value?: string | null): string {
  const d = parseDate(value);
  if (!d) return '';
  const min = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} days`;
}

/** Local calendar day (from a date input) as the instant it starts, optionally shifted by whole days. */
export function dayStartIso(day: string, addDays = 0): string | undefined {
  if (!day) return undefined;
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + addDays).toISOString();
}

/** Branch names all start with the brand; the short form is what people actually say. */
export const shortBranch = (name?: string | null) => (name || '').replace(/^Waffle & Whisk\s*[—-]\s*/, '') || 'Branch';

/** Names are stored in full, as "Waffle & Whisk — Cart 05" */
export const fullBranch = (name: string) => `Waffle & Whisk — ${shortBranch(name.trim())}`;

/** "5 Kilograms" → "5 kg", "1 Bottles" → "1 bottle" */
export function formatQty(qty: number, unit: string): string {
  const abbreviations: Record<string, string> = { Kilograms: 'kg', Grams: 'g', Litres: 'L', Millilitres: 'ml' };
  const n = Number(qty.toFixed(2)).toLocaleString('en-IN');
  if (abbreviations[unit]) return `${n} ${abbreviations[unit]}`;
  const singular: Record<string, string> = { Boxes: 'box', Bottles: 'bottle', Packets: 'packet', Pieces: 'piece' };
  return `${n} ${qty === 1 && singular[unit] ? singular[unit] : unit.toLowerCase()}`;
}

/** 11850 → "₹118.50" */
export const formatMoney = (paise: number) =>
  (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** "₹118.50 per bottle" */
export const formatPrice = (paise: number, unit: string) => `${formatMoney(paise)} per ${formatQty(1, unit).replace(/^1 /, '')}`;

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const cell = (v: string | number | null | undefined) => {
    if (typeof v === 'number') return String(v);
    // A leading = + - @ would run as a formula when the file is opened in a spreadsheet
    const s = /^[=+\-@\t\r]/.test(v || '') ? `'${v}` : v || '';
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  // The byte-order mark makes Excel read — and ₹ correctly
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}_${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
