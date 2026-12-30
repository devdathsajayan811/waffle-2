// Business rules used by BOTH the API and the UI, so the two can never disagree.

export const UNITS = ['Pieces', 'Bottles', 'Packets', 'Boxes', 'Kilograms', 'Grams', 'Litres', 'Millilitres'] as const;

export const CATEGORIES = [
  'Waffle ingredients',
  'Dairy',
  'Chocolate and spreads',
  'Toppings',
  'Syrups',
  'Fruits',
  'Packaging',
  'Other materials',
] as const;

/** Units you can only hold whole numbers of: there is no such thing as 1.37 bottles. */
const COUNTED_UNITS = new Set<string>(['Pieces', 'Bottles', 'Packets', 'Boxes']);
export const isCountedUnit = (unit: string) => COUNTED_UNITS.has(unit);

export type OrderStatus =
  | 'Order Placed'
  | 'Approved'
  | 'Preparing'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected';

export const ORDER_FLOW: OrderStatus[] = ['Order Placed', 'Approved', 'Preparing', 'Dispatched', 'Delivered'];

/** Orders that hold a reservation on central stock. */
export const RESERVING_STATUSES: OrderStatus[] = ['Order Placed', 'Approved', 'Preparing'];
/** Orders that are not finished yet. */
export const OPEN_STATUSES: OrderStatus[] = [...RESERVING_STATUSES, 'Dispatched'];

type Role = 'ADMIN' | 'BRANCH';

/** The complete order lifecycle: which status can follow which, and who may do it. */
const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, Role[]>>> = {
  'Order Placed': { Approved: ['ADMIN'], Rejected: ['ADMIN'], Cancelled: ['BRANCH'] },
  Approved: { Preparing: ['ADMIN'], Rejected: ['ADMIN'], Cancelled: ['BRANCH'] },
  Preparing: { Dispatched: ['ADMIN'], Rejected: ['ADMIN'], Cancelled: ['BRANCH'] },
  Dispatched: { Delivered: ['ADMIN', 'BRANCH'] },
  Delivered: {},
  Cancelled: {},
  Rejected: {},
};

export const isOrderStatus = (s: unknown): s is OrderStatus => typeof s === 'string' && s in TRANSITIONS;

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return !!TRANSITIONS[from]?.[to];
}

export function roleMayTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return !!TRANSITIONS[from]?.[to]?.includes(role);
}

/** Quantities are stored to 4 decimals; rounding here keeps 0.1 + 0.2 equal to 0.3. */
export const roundQty = (n: number) => Number(n.toFixed(4));

export function isMultipleOfStep(qty: number, step: number): boolean {
  const ratio = qty / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

/** The most a branch can order: available stock rounded DOWN to a whole number of order steps. */
export function orderableQuantity(available: number, step: number): number {
  const s = step > 0 ? step : 1;
  return Math.max(0, roundQty(Math.floor(available / s + 1e-6) * s));
}

export function stockStatus(available: number, threshold: number, step: number): 'Available' | 'Low Stock' | 'Out of Stock' {
  if (orderableQuantity(available, step) <= 0) return 'Out of Stock';
  return available <= threshold ? 'Low Stock' : 'Available';
}
