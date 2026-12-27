export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type AllergenKey =
  | 'peanut'
  | 'tree_nut'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'shellfish'
  | 'egg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_EXISTS'
  | 'INVALID_DIET'
  | 'DIET_VIOLATION'
  | 'ALLERGEN_VIOLATION'
  | 'BUDGET_EXCEEDED'
  | 'NEEDS_EXTRA_CONFIRMATION'
  | 'RESTAURANT_CLOSED'
  | 'DIFFERENT_RESTAURANT'
  | 'QUANTITY_LIMIT_EXCEEDED'
  | 'CART_EMPTY'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_USED'
  | 'CART_CHANGED'
  | 'CANCELLATION_NOT_ALLOWED'
  | 'ORIGIN_REJECTED';

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type CityName = (typeof CITIES)[number];

export const DEFAULT_CITY_COORDS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: 'MG Road, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, address: 'Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, address: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: 'Banjara Hills, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, address: 'T. Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, address: 'Koregaon Park, Pune' },
};

export const CUISINES = [
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
] as const;

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const MAX_QTY_PER_DISH = 10;
export const MAX_TOTAL_CART_ITEMS = 30;
export const DELIVERY_FEE_INR = 25;
export const PLATFORM_FEE_INR = 5;
export const GST_RATE = 0.05;
export const AVG_SPEED_KMH = 20;
export const HANDOFF_MINUTES = 4;

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  diet: DietType;
  allergens: string[];
  city: string;
  defaultBudget: number;
  address: string;
  lat: number;
  lng: number;
  createdAt: string;
}

export interface RestaurantDTO {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  untrustedDescription: string;
  injectionFlagged: boolean;
  lat: number;
  lng: number;
  distanceKm: number;
  etaMin: number;
  medianPrepMin: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  matchingDishCount?: number;
  sampleDishes?: Array<{
    id: string;
    name: string;
    price: number;
    vegType: VegType;
    jainFriendly: boolean;
    spiceLevel: number;
    prepMinutes: number;
    rating: number;
  }>;
}

export interface DishDTO {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  normalizedAllergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  available: boolean;
  safeForYou: boolean;
  safetyReasons: string[];
}

export interface CartItemDTO {
  id: string;
  dishId: string;
  name: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface CartTotals {
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  gst: number;
  tip: number;
  total: number;
}

export interface CartDTO {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantCity: string | null;
  restaurantIsOpen: boolean | null;
  items: CartItemDTO[];
  totals: CartTotals;
  itemCount: number;
  etaMin: number;
  maxPrepMin: number;
  travelMin: number;
  warnings: string[];
}

export interface OrderPreviewDTO {
  confirmationId: string;
  expiresAt: string;
  cartHash: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItemDTO[];
  totals: CartTotals;
  etaMin: number;
  budgetLimit: number;
  withinBudget: boolean;
  needsExtraConfirmation: boolean;
  warnings: string[];
  notes: string;
}

export interface OrderEventDTO {
  status: OrderStatus;
  at: string;
  note: string;
}

export interface OrderDTO {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  items: CartItemDTO[];
  totals: CartTotals;
  etaMin: number;
  deliveryAddress: string;
  notes: string;
  placedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  timeline: OrderEventDTO[];
}

export interface GuardrailResult {
  allowed: boolean;
  code?: ErrorCode;
  reason?: string;
  details?: Record<string, unknown>;
}
