import type { GstStatus } from '../../shared/gst';

export type UserRole = 'ADMIN' | 'BRANCH' | 'SUPER_ADMIN' | 'WAREHOUSE_MANAGER' | 'CART_MANAGER' | 'CART_EMPLOYEE' | 'STAFF';
export type CanonicalRole = 'ADMIN' | 'BRANCH';
export type UserStatus = 'ACTIVE' | 'DISABLED';

export interface User {
  id: number;
  name: string;
  email: string;
  username: string;
  phone?: string;
  role: CanonicalRole;
  status: UserStatus;
  branch_id?: number | null;
  branch_code?: string | null;
  branch_name?: string | null;
  branch_location?: string | null;
  contact_person?: string | null;
  branch_phone?: string | null;
  branch_status?: 'Active' | 'Inactive' | null;
  branch_ownership?: 'OWN' | 'CUSTOMER' | null;
  created_at?: string;
  last_login?: string;
}

export interface BusinessSettings {
  id: number;
  business_name: string;
  logo_url: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  gst_status: GstStatus;
  state_code: string;
  price_includes_gst: number | boolean;
  currency_symbol: string;
  receipt_footer: string;
  default_gst_percent: number;
  low_stock_threshold_default: number;
  updated_at?: string;
}

// =======================================================
// WAFFLE HQ TYPES (Central Inventory + Branch Ordering)
// =======================================================

export interface HqBranch {
  id: number;
  branch_code: string;
  name: string;
  location: string;
  contact_person: string;
  phone?: string;
  status: 'Active' | 'Inactive';
  /** The shop's own cart (never charged) or a separate business (a customer) */
  ownership: 'OWN' | 'CUSTOMER';
  legal_name: string;
  gstin: string;
  state_code: string;
  billing_address: string;
  whatsapp: string;
  created_at: string;
  login_username?: string;
  login_email?: string;
  last_login?: string;
  total_orders?: number;
  pending_orders?: number;
  last_order_date?: string | null;
}

export interface HqMaterial {
  id: number;
  sku: string;
  name: string;
  category: string;
  description?: string;
  image_path: string;
  unit: string;
  quantity_increment: number;
  low_stock_threshold: number;
  internal_cost?: number;
  /** Left out for the shop's own carts */
  price_paise?: number | null;
  gst_rate?: number | null;
  hsn_code?: string;
  /** Why a customer can't buy it yet */
  sale_problem?: 'no-price' | 'no-rate' | null;
  is_active: number;
  physical_quantity?: number;
  reserved_quantity?: number;
  available_quantity: number;
  /** Available stock rounded down to whole order steps: the most a branch can order */
  orderable_quantity: number;
  stock_status: 'Available' | 'Low Stock' | 'Out of Stock';
  updated_at?: string;
  /** Latest entry in the stock history (management only) */
  last_change_at?: string | null;
  last_change_by?: string | null;
}

/** An ingredient whose stock moved between being counted and being saved */
export interface CountConflict {
  material_id: number;
  name: string;
  unit: string;
  physical_quantity: number;
  changed_at?: string | null;
  changed_by?: string | null;
}

export type HqOrderStatus =
  | 'Order Placed'
  | 'Approved'
  | 'Preparing'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected';

/** What an order or basket costs, in paise. Empty for the shop's own carts. */
export interface OrderAmounts {
  charge_type: 'TRANSFER' | 'SALE';
  gst_status?: GstStatus | null;
  price_includes_gst?: number | null;
  taxable_paise?: number | null;
  cgst_paise?: number | null;
  sgst_paise?: number | null;
  igst_paise?: number | null;
  total_paise?: number | null;
}

export interface HqOrderItem {
  id: number;
  order_id: number;
  material_id: number;
  material_name_snapshot: string;
  image_path_snapshot?: string;
  quantity: number;
  unit_snapshot: string;
  price_paise?: number | null;
  gst_rate?: number | null;
  taxable_paise?: number | null;
}

export interface HqOrderHistory {
  id: number;
  order_id: number;
  previous_status?: string | null;
  updated_status: string;
  updated_by: string;
  notes?: string;
  created_at: string;
}

export interface HqOrder extends OrderAmounts {
  id: number;
  order_number: string;
  branch_id: number;
  branch_code: string;
  branch_name: string;
  branch_location?: string;
  contact_person?: string;
  branch_phone?: string;
  requested_by_name: string;
  status: HqOrderStatus;
  notes?: string;
  created_at: string;
  approved_at?: string | null;
  preparing_at?: string | null;
  dispatched_at?: string | null;
  delivered_at?: string | null;
  delivered_by_name?: string | null;
  cancelled_at?: string | null;
  items: HqOrderItem[];
  history?: HqOrderHistory[];
}

export interface HqStockMovement {
  id: number;
  material_id: number;
  material_name: string;
  sku: string;
  unit: string;
  image_path?: string;
  transaction_type:
    | 'Stock added'
    | 'Stock adjusted'
    | 'Stock reserved'
    | 'Reservation released'
    | 'Stock dispatched'
    | 'Stock returned';
  physical_delta: number;
  reserved_delta: number;
  previous_physical: number;
  updated_physical: number;
  previous_reserved: number;
  updated_reserved: number;
  order_id?: number | null;
  order_number?: string | null;
  branch_id?: number | null;
  branch_code?: string | null;
  branch_name?: string | null;
  responsible_account: string;
  reason?: string;
  created_at: string;
}

export interface HqNotification {
  id: number;
  recipient_role: 'ADMIN' | 'BRANCH';
  recipient_branch_id?: number | null;
  type: string;
  related_order_id?: number | null;
  related_material_id?: number | null;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface BasketItem {
  material_id: number;
  name: string;
  unit: string;
  image_path: string;
  quantity: number;
  increment: number;
}

// Legacy preserved types for existing files
export interface SystemStatus {
  internetStatus: 'Connected' | 'Offline';
  databaseStatus: 'Connected' | 'Disconnected' | 'Error';
  serverStatus: 'Online' | 'Offline';
  lastSyncTime: string;
  applicationHealth: 'Healthy' | 'Warning' | 'Error';
  uptimeSeconds: number;
}
export interface Category { id: number; name: string; slug: string; display_order: number; }
export type ProductAvailability = 'AVAILABLE' | 'UNAVAILABLE' | 'OUT_OF_STOCK';
export interface Product {
  id: number; sku: string; name: string; category_id: number; category_name?: string;
  description?: string; image_url?: string; price: number; discount_price?: number | null;
  tax_percent: number; stock_quantity: number; low_stock_threshold: number; unit: string;
  availability: ProductAvailability;
}
export interface PriceHistory { id: number; product_id: number; old_price: number; new_price: number; updated_by_name: string; created_at: string; }
export interface InventoryItem {
  id: number; name: string; category: string; current_quantity: number; unit: string;
  minimum_stock: number; cost_per_unit: number; supplier?: string; last_restocked?: string; expiry_date?: string | null;
}
export interface InventoryMovement {
  id: number; inventory_item_id: number; item_name?: string; item_unit?: string;
  type: string; quantity: number; reason: string; cost?: number; notes?: string;
  created_by_name?: string; created_at: string;
}
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'OTHER';
export type PaymentStatus = 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED';
export type OrderStatus = 'COMPLETED' | 'HOLD' | 'CANCELLED' | 'REFUNDED';
export interface Order {
  id: number; order_number: string; customer_name: string; grand_total: number;
  payment_method: PaymentMethod; payment_status: PaymentStatus; staff_name: string;
  status: OrderStatus; created_at: string;
}
export interface ReceiptData {
  receiptNumber: string; orderNumber: string; date: string; customerName: string;
  items: Array<{ name: string; qty: number; price: number; total: number }>;
  subtotal: number; discount: number; tax: number; grandTotal: number;
  paymentMethod: PaymentMethod; paymentStatus: PaymentStatus; staffName: string;
}
export interface Receipt {
  id: number; receipt_number: string; order_id: number; order_number?: string;
  customer_name?: string; customer_phone?: string; grand_total: number;
  payment_method: PaymentMethod; payment_status: PaymentStatus;
  receipt_data_json: string; receipt_data?: ReceiptData; created_at: string;
}
export type RequestStatus = 'Pending' | 'Approved' | 'Completed';
export interface MaterialRequest {
  id: number; staff_id: number; staff_name: string; cart_id?: number; cart_number?: string;
  material: string; quantity: number; unit: string; note?: string; status: RequestStatus; created_at: string;
}
export type CartStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export interface CartItem {
  id?: number; cart_id?: number; product_id: number; item_name_snapshot: string;
  price_snapshot: number; quantity: number; subtotal: number;
}
export interface Cart {
  id: number; cart_number: string; staff_id: number; staff_name: string;
  customer_name?: string; status: CartStatus; total: number; created_at: string;
  completed_at?: string; items?: CartItem[]; itemCount?: number; receipt?: any;
}
export interface AuditLog {
  id: number; action: string; user_id: number; user_name: string;
  user_role: UserRole; description: string; created_at: string;
}
export interface StockLocation {
  id: number; code: string; name: string; type: 'WAREHOUSE' | 'CART'; location_area: string;
  manager_name?: string; assigned_staff?: string; operational_status: string;
  last_stock_update: string; stock_health_pct: number; stock_status: string;
  low_stock_count: number; out_of_stock_count: number; pending_requests_count: number; inventory_value: number;
}
export interface Ingredient { id: number; sku: string; name: string; category: string; unit: string; illustration_key: string; available_stock: number; min_required_stock: number; cost_per_unit: number; warehouse_stock: number; warehouse_reserved: number; storage_location: string; stock_status: string; nearest_expiry?: string | null; }
export interface StockTransfer { id: number; transfer_number: string; from_location_id: number; to_location_id: number; from_location_name: string; to_location_name: string; status: string; created_at: string; items: any[]; }
export interface StockRequest { id: number; request_number: string; cart_location_id: number; cart_name: string; requested_by_name: string; urgency: string; status: string; created_at: string; items: any[]; }
export interface Recipe { id: number; menu_item_name: string; sku: string; category: string; selling_price: number; illustration_key: string; ingredients: any[]; }
export interface WastageRecord { id: number; ingredient_name: string; cart_name: string; quantity: number; unit: string; estimated_cost: number; reason: string; wastage_date: string; illustration_key: string; recorded_by_name: string; notes?: string; }
export interface Supplier { id: number; name: string; contact_person?: string; phone?: string; email?: string; materials_supplied?: string; lead_time_days: number; notes?: string; supplied_items?: any[]; }
export interface PurchaseOrder { id: number; po_number: string; supplier_name: string; destination_name: string; status: string; total_cost: number; expected_date?: string; items: any[]; }
export interface NotificationItem { id: number; type: string; title: string; message: string; link?: string; is_read: number; created_at: string; }
