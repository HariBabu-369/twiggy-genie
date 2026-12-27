import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DatabaseSync } from 'node:sqlite';
import {
  CartItemDTO,
  HIGH_VALUE_THRESHOLD_INR,
  OrderDTO,
  OrderEventDTO,
  OrderPreviewDTO,
  OrderStatus,
  UserProfile,
  VegType,
  checkAllergenSafety,
  checkBudgetCap,
  checkDietSafety,
  computeCartTotals,
  isHighValueOrder,
} from '@twiggy/shared';
import { config } from '../config.js';
import { withTransaction } from '../db.js';
import { AppError } from '../errors.js';
import { computeCartHash, getCart } from './cartService.js';
import { findSafeAlternatives, getDishRow, getRestaurantRow } from './catalogService.js';

export const orderEmitter = new EventEmitter();
orderEmitter.setMaxListeners(100);

// Base lifecycle offsets in seconds (divided by SIM_SPEED env var)
const LIFECYCLE_STEPS: Array<{ status: OrderStatus; offsetSec: number; note: string }> = [
  { status: 'PLACED', offsetSec: 0, note: 'Order placed and awaiting restaurant confirmation.' },
  { status: 'ACCEPTED', offsetSec: 12, note: 'Restaurant accepted your order.' },
  { status: 'PREPARING', offsetSec: 32, note: 'Kitchen is freshly preparing your dishes.' },
  { status: 'OUT_FOR_DELIVERY', offsetSec: 70, note: 'Delivery partner picked up your order and is on the way.' },
  { status: 'DELIVERED', offsetSec: 110, note: 'Order delivered. Enjoy your meal!' },
];

const CANCELLABLE_STATUSES: Set<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
]);

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  gst: number;
  tip: number;
  total: number;
  eta_min: number;
  delivery_address: string;
  notes: string;
  placed_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
}

interface OrderItemRow {
  id: string;
  dish_id: string;
  name: string;
  unit_price: number;
  qty: number;
  veg_type: VegType;
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  prep_minutes: number;
}

interface ConfirmationRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  cart_hash: string;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  gst: number;
  tip: number;
  total: number;
  eta_min: number;
  budget_limit: number;
  notes: string;
  needs_extra_confirmation: number;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

function validateCartSafetyOrThrow(
  db: DatabaseSync,
  user: UserProfile,
  budgetLimit: number,
  tip = 0
): void {
  const cart = getCart(db, user);
  if (cart.items.length === 0 || !cart.restaurantId) {
    throw new AppError('CART_EMPTY', 'Your cart is empty. Add items before previewing or placing an order.', 400);
  }

  const restaurant = getRestaurantRow(db, cart.restaurantId);
  if (!restaurant.is_open) {
    throw new AppError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} is currently closed and cannot accept orders.`,
      400,
      { restaurantId: restaurant.id }
    );
  }

  for (const item of cart.items) {
    const dish = getDishRow(db, item.dishId);
    const dietCheck = checkDietSafety(
      user.diet,
      dish.veg_type,
      Boolean(dish.jain_friendly),
      dish.name
    );
    if (!dietCheck.allowed) {
      throw new AppError(dietCheck.code!, dietCheck.reason!, 400, {
        ...dietCheck.details,
        dishId: dish.id,
      });
    }

    const declaredAllergens: string[] = JSON.parse(dish.allergens_json || '[]');
    const allergenCheck = checkAllergenSafety(user.allergens, declaredAllergens, dish.name);
    if (!allergenCheck.allowed) {
      throw new AppError(allergenCheck.code!, allergenCheck.reason!, 400, {
        ...allergenCheck.details,
        dishId: dish.id,
      });
    }
  }

  const totalsWithTip = computeCartTotals(cart.totals.subtotal, tip);
  const budgetCheck = checkBudgetCap(totalsWithTip.total, budgetLimit);
  if (!budgetCheck.allowed) {
    const alternatives = findSafeAlternatives(db, user, {
      restaurantId: restaurant.id,
      maxPrice: Math.max(50, budgetLimit - 40),
      limit: 3,
    });
    throw new AppError(budgetCheck.code!, budgetCheck.reason!, 400, {
      ...budgetCheck.details,
      alternatives,
    });
  }
}

export function previewOrder(
  db: DatabaseSync,
  user: UserProfile,
  options: { tip?: number; notes?: string; maxBudget?: number } = {}
): OrderPreviewDTO {
  const tip = Math.max(0, Math.round(options.tip ?? 0));
  const notes = (options.notes ?? '').trim().slice(0, 240);
  const cart = getCart(db, user);

  if (cart.items.length === 0 || !cart.restaurantId || !cart.restaurantName) {
    throw new AppError('CART_EMPTY', 'Your cart is empty. Add items before previewing an order.', 400);
  }

  const budgetLimit = options.maxBudget ?? user.defaultBudget;
  // Re-run ALL guardrails at preview time (open status, diet, allergens, total w/ fees vs budget)
  // Note: allow high-value (>2000) preview to succeed WITH needsExtraConfirmation=true if within budget or explicit high-value group order
  const effectiveCheckLimit =
    options.maxBudget === undefined && isHighValueOrder(computeCartTotals(cart.totals.subtotal, tip).total)
      ? Math.max(budgetLimit, 100000)
      : budgetLimit;
  validateCartSafetyOrThrow(db, user, effectiveCheckLimit, tip);

  const totals = computeCartTotals(cart.totals.subtotal, tip);
  const cartHash = computeCartHash(cart, tip);
  const needsExtraConfirmation = isHighValueOrder(totals.total);
  const withinBudget = totals.total <= budgetLimit;

  const confirmationId = `cfm_${crypto.randomBytes(16).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.confirmationTtlMinutes * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO confirmations (
      id, user_id, restaurant_id, cart_hash,
      subtotal, delivery_fee, platform_fee, gst, tip, total,
      eta_min, budget_limit, notes, needs_extra_confirmation,
      created_at, expires_at, used_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    confirmationId,
    user.id,
    cart.restaurantId,
    cartHash,
    totals.subtotal,
    totals.deliveryFee,
    totals.platformFee,
    totals.gst,
    totals.tip,
    totals.total,
    cart.etaMin,
    budgetLimit,
    notes,
    needsExtraConfirmation ? 1 : 0,
    now.toISOString(),
    expiresAt
  );

  const warnings: string[] = [];
  if (needsExtraConfirmation) {
    warnings.push(
      `Order total ₹${totals.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit extra confirmation (acknowledgeHighValue=true) is required to place this order.`
    );
  }
  if (!withinBudget && needsExtraConfirmation) {
    warnings.push(
      `Note: total ₹${totals.total} is above your default ₹${budgetLimit} budget.`
    );
  }

  return {
    confirmationId,
    expiresAt,
    cartHash,
    restaurantId: cart.restaurantId,
    restaurantName: cart.restaurantName,
    items: cart.items,
    totals,
    etaMin: cart.etaMin,
    budgetLimit,
    withinBudget,
    needsExtraConfirmation,
    warnings,
    notes,
  };
}

export function placeOrder(
  db: DatabaseSync,
  user: UserProfile,
  input: { confirmationId: string; acknowledgeHighValue?: boolean; maxBudget?: number }
): OrderDTO {
  const confirmationId = input.confirmationId?.trim();
  if (!confirmationId) {
    throw new AppError(
      'CONFIRMATION_INVALID',
      'A valid confirmationId from preview_order is required before placing an order.',
      400
    );
  }

  let createdOrderId = '';

  withTransaction(db, () => {
    const conf = db
      .prepare('SELECT * FROM confirmations WHERE id = ? AND user_id = ?')
      .get(confirmationId, user.id) as ConfirmationRow | undefined;

    if (!conf) {
      throw new AppError(
        'CONFIRMATION_INVALID',
        'Confirmation ID is invalid or does not belong to your account.',
        400
      );
    }
    if (conf.used_at) {
      throw new AppError(
        'CONFIRMATION_USED',
        'This confirmation ID has already been used. Call preview_order for a new preview.',
        409
      );
    }
    if (new Date(conf.expires_at).getTime() <= Date.now()) {
      throw new AppError(
        'CONFIRMATION_EXPIRED',
        'This confirmation ID has expired. Call preview_order to generate a fresh confirmation.',
        400
      );
    }

    const cart = getCart(db, user);
    if (cart.items.length === 0 || !cart.restaurantId) {
      throw new AppError('CART_EMPTY', 'Your cart is empty.', 400);
    }

    const currentHash = computeCartHash(cart, conf.tip);
    if (currentHash !== conf.cart_hash || cart.restaurantId !== conf.restaurant_id) {
      throw new AppError(
        'CART_CHANGED',
        'Your cart changed after preview_order. Please call preview_order again and confirm the updated summary.',
        409
      );
    }

    // High-value (> ₹2,000) double-confirmation gate
    const needsExtra = Boolean(conf.needs_extra_confirmation) || isHighValueOrder(conf.total);
    if (needsExtra && !input.acknowledgeHighValue) {
      throw new AppError(
        'NEEDS_EXTRA_CONFIRMATION',
        `Order total ₹${conf.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user to explicitly confirm this high-value order, then retry with acknowledgeHighValue=true.`,
        400,
        { total: conf.total, threshold: HIGH_VALUE_THRESHOLD_INR }
      );
    }

    // Re-check restaurant open status, diet, allergens, and budget inside transaction!
    const effectiveLimit =
      input.maxBudget ??
      (needsExtra && input.acknowledgeHighValue ? Math.max(conf.budget_limit, conf.total) : conf.budget_limit);
    validateCartSafetyOrThrow(db, user, effectiveLimit, conf.tip);

    const now = new Date().toISOString();
    createdOrderId = `ORD_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, status,
        subtotal, delivery_fee, platform_fee, gst, tip, total,
        eta_min, delivery_address, notes, placed_at
      )
      VALUES (?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      createdOrderId,
      user.id,
      conf.restaurant_id,
      conf.subtotal,
      conf.delivery_fee,
      conf.platform_fee,
      conf.gst,
      conf.tip,
      conf.total,
      conf.eta_min,
      user.address,
      conf.notes,
      now
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, dish_id, name, unit_price, qty,
        veg_type, jain_friendly, spice_level, allergens_json, prep_minutes
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of cart.items) {
      insertItem.run(
        `OI_${crypto.randomBytes(6).toString('hex')}`,
        createdOrderId,
        item.dishId,
        item.name,
        item.unitPrice,
        item.qty,
        item.vegType,
        item.jainFriendly ? 1 : 0,
        item.spiceLevel,
        JSON.stringify(item.allergens),
        item.prepMinutes
      );
    }

    db.prepare('INSERT INTO order_events (order_id, status, note, at) VALUES (?, ?, ?, ?)').run(
      createdOrderId,
      'PLACED',
      LIFECYCLE_STEPS[0].note,
      now
    );

    db.prepare('UPDATE confirmations SET used_at = ? WHERE id = ?').run(now, conf.id);
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE user_id = ?').run(
      now,
      user.id
    );
  });

  const order = getOrder(db, user.id, createdOrderId);
  orderEmitter.emit(`order:${order.id}`, order);
  return order;
}

/**
 * Lazily advances an order's simulated lifecycle based on elapsed time since placed_at,
 * scaled by SIM_SPEED env var. Persists newly crossed order_events rows and notifies SSE listeners.
 */
export function advanceOrderLifecycle(db: DatabaseSync, orderId: string, simSpeed = config.simSpeed): void {
  const row = db
    .prepare('SELECT id, status, placed_at FROM orders WHERE id = ?')
    .get(orderId) as { id: string; status: OrderStatus; placed_at: string } | undefined;

  if (!row || row.status === 'CANCELLED' || row.status === 'DELIVERED') {
    return;
  }

  const placedMs = new Date(row.placed_at).getTime();
  const elapsedSec = (Date.now() - placedMs) / 1000;
  const speed = Math.max(0.1, simSpeed);

  const existingEvents = db
    .prepare('SELECT status FROM order_events WHERE order_id = ?')
    .all(orderId) as unknown as Array<{ status: OrderStatus }>;
  const recorded = new Set(existingEvents.map((e) => e.status));

  let latestStatus: OrderStatus = row.status;
  let changed = false;

  for (const step of LIFECYCLE_STEPS) {
    const thresholdSec = step.offsetSec / speed;
    if (elapsedSec >= thresholdSec) {
      if (!recorded.has(step.status)) {
        const eventAt = new Date(placedMs + thresholdSec * 1000).toISOString();
        db.prepare(
          'INSERT INTO order_events (order_id, status, note, at) VALUES (?, ?, ?, ?)'
        ).run(orderId, step.status, step.note, eventAt);
        recorded.add(step.status);
        changed = true;
      }
      latestStatus = step.status;
    }
  }

  if (latestStatus !== row.status) {
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(latestStatus, orderId);
    changed = true;
  }

  if (changed) {
    const owner = db
      .prepare('SELECT user_id FROM orders WHERE id = ?')
      .get(orderId) as { user_id: string } | undefined;
    if (owner) {
      orderEmitter.emit(`order:${orderId}`, getOrderRaw(db, owner.user_id, orderId));
    }
  }
}

function getOrderRaw(db: DatabaseSync, userId: string, orderId: string): OrderDTO {
  const row = db
    .prepare(
      `SELECT o.*, r.name AS restaurant_name
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = ? AND o.user_id = ?`
    )
    .get(orderId.trim(), userId) as OrderRow | undefined;

  if (!row) {
    throw new AppError('NOT_FOUND', `Order "${orderId}" not found.`, 404);
  }

  const itemRows = db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .all(row.id) as unknown as OrderItemRow[];
  const eventRows = db
    .prepare('SELECT status, note, at FROM order_events WHERE order_id = ? ORDER BY id ASC')
    .all(row.id) as unknown as OrderEventDTO[];

  const items: CartItemDTO[] = itemRows.map((it) => ({
    id: it.id,
    dishId: it.dish_id,
    name: it.name,
    unitPrice: it.unit_price,
    qty: it.qty,
    lineTotal: it.unit_price * it.qty,
    vegType: it.veg_type,
    jainFriendly: Boolean(it.jain_friendly),
    spiceLevel: it.spice_level,
    allergens: JSON.parse(it.allergens_json || '[]'),
    prepMinutes: it.prep_minutes,
  }));

  return {
    id: row.id,
    userId: row.user_id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    status: row.status,
    items,
    totals: {
      subtotal: row.subtotal,
      deliveryFee: row.delivery_fee,
      platformFee: row.platform_fee,
      gst: row.gst,
      tip: row.tip,
      total: row.total,
    },
    etaMin: row.eta_min,
    deliveryAddress: row.delivery_address,
    notes: row.notes,
    placedAt: row.placed_at,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason,
    timeline: eventRows,
  };
}

export function getOrder(db: DatabaseSync, userId: string, orderId: string): OrderDTO {
  // Enforce ownership BEFORE advancing simulator
  const owns = db
    .prepare('SELECT id FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId.trim(), userId) as { id: string } | undefined;
  if (!owns) {
    throw new AppError('NOT_FOUND', `Order "${orderId}" not found.`, 404);
  }
  advanceOrderLifecycle(db, owns.id);
  return getOrderRaw(db, userId, owns.id);
}

export function listOrders(db: DatabaseSync, userId: string): OrderDTO[] {
  const rows = db
    .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY placed_at DESC LIMIT 25')
    .all(userId) as unknown as Array<{ id: string }>;
  return rows.map((r) => {
    advanceOrderLifecycle(db, r.id);
    return getOrderRaw(db, userId, r.id);
  });
}

export function cancelOrder(
  db: DatabaseSync,
  userId: string,
  orderId: string,
  reason = 'Cancelled by user'
): { order: OrderDTO; cancelled: boolean; reason: string } {
  const current = getOrder(db, userId, orderId);

  if (current.status === 'CANCELLED') {
    throw new AppError(
      'CANCELLATION_NOT_ALLOWED',
      `Order ${current.id} is already cancelled.`,
      400
    );
  }

  if (!CANCELLABLE_STATUSES.has(current.status)) {
    throw new AppError(
      'CANCELLATION_NOT_ALLOWED',
      `Order ${current.id} is already ${current.status} and can no longer be cancelled (cancellation allowed only up to PREPARING).`,
      400,
      { status: current.status }
    );
  }

  const now = new Date().toISOString();
  const cleanReason = (reason || 'Cancelled by user').trim().slice(0, 200);

  withTransaction(db, () => {
    db.prepare(
      'UPDATE orders SET status = ?, cancelled_at = ?, cancel_reason = ? WHERE id = ? AND user_id = ?'
    ).run('CANCELLED', now, cleanReason, current.id, userId);

    db.prepare(
      'INSERT INTO order_events (order_id, status, note, at) VALUES (?, ?, ?, ?)'
    ).run(current.id, 'CANCELLED', `Order cancelled: ${cleanReason}`, now);
  });

  const updated = getOrderRaw(db, userId, current.id);
  orderEmitter.emit(`order:${updated.id}`, updated);
  return { order: updated, cancelled: true, reason: cleanReason };
}

/**
 * G2: Preference memory — returns user's most recent non-cancelled favorite order
 * for the "Your usual" quick chip.
 */
export function getUsualOrderSuggestion(db: DatabaseSync, userId: string): {
  restaurantId: string;
  restaurantName: string;
  items: Array<{ dishId: string; name: string; qty: number; price: number }>;
  prompt: string;
} | null {
  const orders = listOrders(db, userId).filter((o) => o.status !== 'CANCELLED' && o.items.length > 0);
  if (orders.length === 0) return null;

  const latest = orders[0];
  const itemSummary = latest.items.map((i) => `${i.qty}× ${i.name}`).join(', ');
  return {
    restaurantId: latest.restaurantId,
    restaurantName: latest.restaurantName,
    items: latest.items.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      qty: i.qty,
      price: i.unitPrice,
    })),
    prompt: `Reorder my usual from ${latest.restaurantName}: ${itemSummary}`,
  };
}
