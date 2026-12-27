export const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  defaultBudget: number;
  address: string;
}

export interface CartItem {
  id: string;
  dishId: string;
  name: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface Cart {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantCity: string | null;
  restaurantIsOpen: boolean | null;
  items: CartItem[];
  totals: {
    subtotal: number;
    deliveryFee: number;
    platformFee: number;
    gst: number;
    tip: number;
    total: number;
  };
  itemCount: number;
  etaMin: number;
  maxPrepMin: number;
  travelMin: number;
  warnings: string[];
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  totals: Cart['totals'];
  etaMin: number;
  budgetLimit: number;
  withinBudget: boolean;
  needsExtraConfirmation: boolean;
  warnings: string[];
}

export interface Order {
  id: string;
  restaurantId: string;
  restaurantName: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  items: CartItem[];
  totals: Cart['totals'];
  etaMin: number;
  deliveryAddress: string;
  placedAt: string;
  cancelReason: string | null;
  timeline: Array<{ status: string; note: string; at: string }>;
}

export interface ToolTrace {
  name: string;
  args: Record<string, unknown>;
  isError: boolean;
  summary: string;
  durationMs: number;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
    const err = new Error(msg) as Error & { code?: string; details?: any };
    err.code = json?.error?.code;
    err.details = json?.error?.details;
    throw err;
  }
  return json as T;
}
