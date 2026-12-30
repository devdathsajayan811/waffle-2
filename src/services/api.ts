import {
  User,
  BusinessSettings,
  SystemStatus,
  HqBranch,
  HqMaterial,
  HqOrder,
  OrderAmounts,
  HqStockMovement,
  HqNotification,
  Category,
  Product,
  InventoryItem,
  InventoryMovement,
  Order,
  Receipt,
  MaterialRequest,
  Cart,
  CartItem,
} from '../types';

const API_BASE = '/api';

export function getAuthToken(): string | null {
  return localStorage.getItem('waffle_token');
}

export function setAuthToken(token: string) {
  localStorage.setItem('waffle_token', token);
}

export function removeAuthToken() {
  localStorage.removeItem('waffle_token');
}

/** Why a session ended and where the person was, kept across the reload to the login page. */
const ENDED_KEY = 'waffle_session_ended';
export interface SessionEnded {
  reason: string;
  from: string;
}
export function readSessionEnded(): SessionEnded | null {
  try {
    return JSON.parse(sessionStorage.getItem(ENDED_KEY) || 'null');
  } catch {
    return null;
  }
}
export const clearSessionEnded = () => sessionStorage.removeItem(ENDED_KEY);

/** Management and branches sign in on separate pages. */
export const loginPathFor = (pathname: string) => (/^\/admin(\/|$)/.test(pathname) ? '/admin/login' : '/login');

/** status 0 means the server could not be reached at all. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any = null) {
    super(message);
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(0, "Can't reach Waffle HQ. Check your connection and try again.");
  }

  const isLoginRequest = endpoint.startsWith('/auth/login');

  if (response.status === 401 && !isLoginRequest) {
    // The password was changed on this device while this request was on its way: the new session is fine
    if (token && getAuthToken() && getAuthToken() !== token) throw new ApiError(0, 'Please try that again.');
    removeAuthToken();
    const reason: string = (await response.json().catch(() => null))?.error || 'Your session has expired. Please sign in again.';
    const { pathname, search } = window.location;
    const loginPath = loginPathFor(pathname);
    if (pathname !== loginPath) {
      if (token) sessionStorage.setItem(ENDED_KEY, JSON.stringify({ reason, from: pathname + search } satisfies SessionEnded));
      window.location.href = loginPath;
    }
    throw new ApiError(401, reason);
  }

  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();

  if (!contentType.includes('application/json') || rawText.trim().startsWith('<!DOCTYPE') || rawText.trim().startsWith('<html')) {
    console.error(`Non-JSON response from ${API_BASE}${endpoint} (HTTP ${response.status}):`, rawText.slice(0, 300));
    throw new ApiError(response.ok ? 502 : response.status, 'Waffle HQ is not responding properly. Please try again in a moment.');
  }

  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new ApiError(502, 'Waffle HQ is not responding properly. Please try again in a moment.');
  }

  if (!response.ok) {
    throw new ApiError(response.status, data.error || `Request failed (${response.status})`, data);
  }

  return data as T;
}

export const api = {
  // Auth
  login: (identifier: string, password: string) =>
    request<{ token: string; user: User; settings: BusinessSettings }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  getCurrentUser: () => request<{ user: User; settings: BusinessSettings }>('/auth/me'),
  changePassword: (data: any) =>
    request<{ message: string; token: string }>('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),
  getStreamTicket: () => request<{ ticket: string }>('/auth/stream-ticket', { method: 'POST' }),

  // Waffle HQ Overview & Branches
  hqGetOverview: () => request<any>('/hq/branches/overview'),
  hqGetBranches: () => request<HqBranch[]>('/hq/branches'),
  hqGetBranch: (id: number) => request<any>(`/hq/branches/${id}`),
  hqCreateBranch: (data: any) =>
    request<HqBranch>('/hq/branches', { method: 'POST', body: JSON.stringify(data) }),
  hqUpdateBranch: (id: number, data: any) =>
    request<HqBranch>(`/hq/branches/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  hqResetBranchPassword: (id: number, new_password: string) =>
    request<{ message: string }>(`/hq/branches/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password }),
    }),

  // Waffle HQ Central Inventory
  hqGetInventory: (params?: { category?: string; search?: string; available_only?: boolean; sort?: string }) => {
    const q = new URLSearchParams();
    if (params?.category) q.append('category', params.category);
    if (params?.search) q.append('search', params.search);
    if (params?.available_only) q.append('available_only', 'true');
    if (params?.sort) q.append('sort', params.sort);
    return request<HqMaterial[]>(`/hq/inventory?${q.toString()}`);
  },
  hqCreateMaterial: (data: any) =>
    request<HqMaterial>('/hq/inventory', { method: 'POST', body: JSON.stringify(data) }),
  hqUpdateMaterial: (id: number, data: any) =>
    request<HqMaterial>(`/hq/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  hqAddStock: (id: number, quantity: number, notes?: string) =>
    request<HqMaterial>(`/hq/inventory/${id}/add-stock`, {
      method: 'POST',
      body: JSON.stringify({ quantity, notes }),
    }),
  hqAdjustStock: (id: number, delta: number, reason: string) =>
    request<HqMaterial>(`/hq/inventory/${id}/adjust`, {
      method: 'POST',
      body: JSON.stringify({ delta, reason }),
    }),
  /** Saves shelf counts together. Refused as a whole (409, with `conflicts`) if any `expected` figure has moved since. */
  hqSaveCounts: (counts: Array<{ material_id: number; counted: number; expected: number; reason: string }>) =>
    request<HqMaterial[]>('/hq/inventory/counts', { method: 'POST', body: JSON.stringify({ counts }) }),
  hqGetMovements: (params?: { type?: string; material_id?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.type) q.append('type', params.type);
    if (params?.material_id) q.append('material_id', params.material_id);
    if (params?.search) q.append('search', params.search);
    return request<HqStockMovement[]>(`/hq/inventory/movements?${q.toString()}`);
  },

  // Waffle HQ Orders
  hqGetOrders: (params?: { status?: string; branch_id?: string; search?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append('status', params.status);
    if (params?.branch_id) q.append('branch_id', params.branch_id);
    if (params?.search) q.append('search', params.search);
    if (params?.from) q.append('from', params.from);
    if (params?.to) q.append('to', params.to);
    return request<HqOrder[]>(`/hq/orders?${q.toString()}`);
  },
  hqGetOrder: (id: string | number) => request<HqOrder>(`/hq/orders/${id}`),
  hqQuote: (items: Array<{ material_id: number; quantity: number }>) =>
    request<OrderAmounts & { items?: Array<{ material_id: number; taxable_paise: number }> }>('/hq/orders/quote', { method: 'POST', body: JSON.stringify({ items }) }),
  hqPlaceOrder: (data: { items: Array<{ material_id: number; quantity: number }>; notes?: string; idempotency_key: string; expected_total_paise?: number; branch_id?: number }) =>
    request<HqOrder>('/hq/orders', { method: 'POST', body: JSON.stringify(data) }),
  hqUpdateOrderStatus: (id: number, status: string, notes?: string) =>
    request<HqOrder>(`/hq/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),

  // Notifications
  hqGetNotifications: () => request<{ notifications: HqNotification[]; unreadCount: number }>('/hq/notifications'),
  hqMarkNotificationRead: (id: number) => request<any>(`/hq/notifications/${id}/read`, { method: 'PATCH' }),
  hqMarkAllNotificationsRead: () => request<any>('/hq/notifications/read-all', { method: 'POST' }),

  // Settings & System Status
  getSettings: () => request<BusinessSettings>('/settings'),
  updateSettings: (data: Partial<BusinessSettings>) =>
    request<BusinessSettings>('/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getBackups: () => request<{ online: boolean; count: number; last: string | null }>('/settings/backups'),
  getSystemStatus: () => request<SystemStatus>('/status'),

  // Legacy endpoints preserved for any unused pages
  getCategories: () => request<Category[]>('/products/categories'),
  getProducts: (params?: any) => request<Product[]>('/products'),
  getProduct: (id: number) => request<{ product: Product; priceHistory: any[] }>(`/products/${id}`),
  createProduct: (data: Partial<Product>) => request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: number, data: Partial<Product>) => request<Product>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateProductPrice: (id: number, price: number, discount_price?: number | null) =>
    request<any>(`/products/${id}/price`, { method: 'PATCH', body: JSON.stringify({ price, discount_price }) }),
  toggleProductStatus: (id: number) => request<any>(`/products/${id}/toggle-status`, { method: 'PATCH' }),
  deleteProduct: (id: number) => request<any>(`/products/${id}`, { method: 'DELETE' }),
  uploadProductImage: async (file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return request<{ imageUrl: string }>('/products/upload-image', { method: 'POST', body: fd });
  },
  getInventory: (params?: any) => request<InventoryItem[]>('/inventory'),
  getMovements: (params?: any) => request<InventoryMovement[]>('/inventory/movements'),
  createInventoryItem: (data: any) => request<InventoryItem>('/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateInventoryItem: (id: number, data: any) => request<InventoryItem>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  recordMovement: (data: any) => request<any>('/inventory/movements', { method: 'POST', body: JSON.stringify(data) }),
  createOrder: (data: any) => request<any>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  getOrders: (params?: any) => request<Order[]>('/orders'),
  getReceipts: (params?: any) => request<Receipt[]>('/receipts'),
  getMaterialRequests: () => request<MaterialRequest[]>('/material-requests'),
  createMaterialRequest: (data: any) => request<MaterialRequest>('/material-requests', { method: 'POST', body: JSON.stringify(data) }),
  updateMaterialRequestStatus: (id: number, status: string) =>
    request<any>(`/material-requests/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getCarts: (params?: any) => request<Cart[]>('/carts'),
  getCartStatsToday: () => request<{ activeCarts: number; completedCarts: number; todayTotal: number }>('/carts/stats/today'),
  createCart: (customerName?: string) => request<Cart>('/carts', { method: 'POST', body: JSON.stringify({ customer_name: customerName }) }),
  getCart: (id: number) => request<Cart>(`/carts/${id}`),
  updateCartItems: (id: number, items: Array<{ product_id: number; quantity: number }>) =>
    request<Cart>(`/carts/${id}/items`, { method: 'PUT', body: JSON.stringify({ items }) }),
  completeCart: (id: number) =>
    request<{ cart: Cart; items: CartItem[]; receiptNumber: string; receiptData: any }>(`/carts/${id}/complete`, { method: 'POST' }),
};
