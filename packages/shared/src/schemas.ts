import { z } from 'zod';

export const DietEnum = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);
export const VegTypeEnum = z.enum(['veg', 'egg', 'nonveg']);
export const OrderStatusEnum = z.enum([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

export const SignupSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(120),
  diet: DietEnum.default('veg'),
  allergens: z.array(z.string().min(1).max(50)).max(20).default([]),
  city: z.string().min(2).max(80).default('Bengaluru'),
  defaultBudget: z.number().int().min(50).max(50000).default(500),
  address: z.string().min(3).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  diet: DietEnum.optional(),
  allergens: z.array(z.string().min(1).max(50)).max(20).optional(),
  city: z.string().min(2).max(80).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
  address: z.string().min(3).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const EvalTokenSchema = z.object({
  diet: DietEnum,
  allergens: z.array(z.string().min(1).max(50)).max(20).default([]),
  city: z.string().min(2).max(80).default('Bengaluru'),
  budget: z.number().int().min(50).max(50000).default(500),
  name: z.string().min(1).max(120).optional(),
  address: z.string().min(3).max(300).optional(),
});

// === MCP Tool Input / Output Schemas ===

export const SearchRestaurantsInputSchema = z.object({
  cuisine: z.string().max(80).optional().describe('Cuisine filter, e.g. South Indian, North Indian, Chinese, Biryani, Desserts, Street Food, Healthy, Seafood'),
  veg: z.boolean().optional().describe('If true, restrict to dishes suitable for vegetarian diet'),
  maxPrice: z.number().positive().max(50000).optional().describe('Maximum dish price in INR'),
  minRating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
  maxEta: z.number().int().min(5).max(180).optional().describe('Maximum delivery ETA in minutes'),
  city: z.string().max(80).optional().describe('City override (defaults to user profile city)'),
  spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
  query: z.string().max(120).optional().describe('Search keyword for restaurant name or dish name'),
  limit: z.number().int().min(1).max(30).default(10).optional().describe('Max number of restaurants to return'),
});

export const GetMenuInputSchema = z.object({
  restaurantId: z.string().min(1).max(40).describe('Restaurant ID, e.g. R001'),
  vegOnly: z.boolean().optional().describe('Filter to veg dishes only'),
  jainOnly: z.boolean().optional().describe('Filter to Jain-friendly dishes only'),
  maxPrice: z.number().positive().max(50000).optional().describe('Max dish price in INR'),
  minSpice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
  maxSpice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
  query: z.string().max(120).optional().describe('Filter dish name by keyword'),
  safeOnly: z.boolean().optional().describe('If true, only return dishes passing user diet and allergen guardrails'),
});

export const AddToCartInputSchema = z.object({
  dishId: z.string().min(1).max(40).describe('Dish ID, e.g. D0001'),
  qty: z.number().int().min(1).max(10).default(1).describe('Quantity to add (1-10)'),
  replaceCart: z.boolean().optional().describe('If true, clears an existing cart from a different restaurant before adding'),
  maxBudget: z.number().positive().max(50000).optional().describe('Optional explicit budget cap for this request (INR)'),
});

export const ViewCartInputSchema = z.object({});

export const PreviewOrderInputSchema = z.object({
  tip: z.number().int().min(0).max(1000).default(0).optional().describe('Optional delivery partner tip in INR'),
  notes: z.string().max(240).optional().describe('Optional delivery instructions'),
  maxBudget: z.number().positive().max(50000).optional().describe('Optional explicit budget cap for this order (INR)'),
});

export const PlaceOrderInputSchema = z.object({
  confirmationId: z.string().min(8).max(128).describe('Unexpired confirmationId returned by preview_order'),
  acknowledgeHighValue: z.boolean().optional().describe('Required true when order total exceeds ₹2,000'),
  maxBudget: z.number().positive().max(50000).optional().describe('Optional explicit budget cap for this order (INR)'),
});

export const TrackOrderInputSchema = z.object({
  orderId: z.string().min(4).max(64).describe('Order ID to track'),
});

export const CancelOrderInputSchema = z.object({
  orderId: z.string().min(4).max(64).describe('Order ID to cancel'),
  reason: z.string().max(200).optional().describe('Optional cancellation reason'),
});

export const ChatMessageSchema = z.object({
  sessionId: z.string().min(1).max(100).optional(),
  message: z.string().min(1).max(1000),
  confirmAction: z.boolean().optional(),
  acknowledgeHighValue: z.boolean().optional(),
});
