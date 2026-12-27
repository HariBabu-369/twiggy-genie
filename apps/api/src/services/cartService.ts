import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CartDTO,
  CartItemDTO,
  HIGH_VALUE_THRESHOLD_INR,
  MAX_TOTAL_CART_ITEMS,
  UserProfile,
  VegType,
  checkAllergenSafety,
  checkBudgetCap,
  checkDietSafety,
  checkQuantityLimit,
  computeCartTotals,
  computeEtaMinutes,
  computeTravelMinutes,
  haversineDistanceKm,
} from '@twiggy/shared';
import { withTransaction } from '../db.js';
import { AppError } from '../errors.js';
import {
  findSafeAlternatives,
  getDishRow,
  getRestaurantRow,
  logSecurityEvent,
} from './catalogService.js';

interface CartJoinRow {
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
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_is_open: number;
  restaurant_lat: number;
  restaurant_lng: number;
}

/**
 * Computes a deterministic SHA-256 hash over the active cart state.
 * Any add, edit, remove, price change, or tip change invalidates prior confirmations.
 */
export function computeCartHash(cart: CartDTO, tip = 0): string {
  const canonical = {
    restaurantId: cart.restaurantId,
    items: [...cart.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({ dishId: i.dishId, qty: i.qty, unitPrice: i.unitPrice })),
    subtotal: cart.totals.subtotal,
    total: computeCartTotals(cart.totals.subtotal, tip).total,
    tip,
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function getCart(db: DatabaseSync, user: UserProfile): CartDTO {
  const rows = db
    .prepare(
      `SELECT
         ci.id,
         ci.dish_id,
         d.name,
         ci.unit_price,
         ci.qty,
         d.veg_type,
         d.jain_friendly,
         d.spice_level,
         d.allergens_json,
         d.prep_minutes,
         r.id AS restaurant_id,
         r.name AS restaurant_name,
         r.city AS restaurant_city,
         r.is_open AS restaurant_is_open,
         r.lat AS restaurant_lat,
         r.lng AS restaurant_lng
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE ci.user_id = ?
       ORDER BY ci.added_at ASC`
    )
    .all(user.id) as unknown as CartJoinRow[];

  if (rows.length === 0) {
    return {
      restaurantId: null,
      restaurantName: null,
      restaurantCity: null,
      restaurantIsOpen: null,
      items: [],
      totals: computeCartTotals(0, 0),
      itemCount: 0,
      etaMin: 0,
      maxPrepMin: 0,
      travelMin: 0,
      warnings: [],
    };
  }

  const first = rows[0];
  const items: CartItemDTO[] = rows.map((row) => ({
    id: row.id,
    dishId: row.dish_id,
    name: row.name,
    unitPrice: row.unit_price,
    qty: row.qty,
    lineTotal: row.unit_price * row.qty,
    vegType: row.veg_type,
    jainFriendly: Boolean(row.jain_friendly),
    spiceLevel: row.spice_level,
    allergens: JSON.parse(row.allergens_json || '[]'),
    prepMinutes: row.prep_minutes,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);
  const totals = computeCartTotals(subtotal, 0);
  const maxPrepMin = Math.max(...items.map((i) => i.prepMinutes));
  const distKm = haversineDistanceKm(user.lat, user.lng, first.restaurant_lat, first.restaurant_lng);
  const travelMin = computeTravelMinutes(distKm);
  const etaMin = computeEtaMinutes(maxPrepMin, distKm);

  const warnings: string[] = [];
  if (!first.restaurant_is_open) {
    warnings.push(`${first.restaurant_name} is currently closed and cannot accept orders.`);
  }
  if (totals.total > user.defaultBudget) {
    warnings.push(
      `Total ₹${totals.total} (with fees & GST) exceeds your default budget of ₹${user.defaultBudget}.`
    );
  }
  if (totals.total > HIGH_VALUE_THRESHOLD_INR) {
    warnings.push(
      `High-value order (above ₹${HIGH_VALUE_THRESHOLD_INR}): extra confirmation required before placing.`
    );
  }

  return {
    restaurantId: first.restaurant_id,
    restaurantName: first.restaurant_name,
    restaurantCity: first.restaurant_city,
    restaurantIsOpen: Boolean(first.restaurant_is_open),
    items,
    totals,
    itemCount,
    etaMin,
    maxPrepMin,
    travelMin,
    warnings,
  };
}

export function clearCart(db: DatabaseSync, userId: string): void {
  withTransaction(db, () => {
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
    db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE user_id = ?').run(
      new Date().toISOString(),
      userId
    );
  });
}

function invalidateOpenConfirmations(db: DatabaseSync, userId: string): void {
  db.prepare(
    'DELETE FROM confirmations WHERE user_id = ? AND used_at IS NULL'
  ).run(userId);
}

export function addToCart(
  db: DatabaseSync,
  user: UserProfile,
  input: { dishId: string; qty?: number; replaceCart?: boolean; maxBudget?: number }
): CartDTO {
  const qty = input.qty ?? 1;
  const qtyCheck = checkQuantityLimit(qty);
  if (!qtyCheck.allowed) {
    throw new AppError(qtyCheck.code!, qtyCheck.reason!, 400, qtyCheck.details);
  }

  const dish = getDishRow(db, input.dishId);
  if (!dish.available) {
    throw new AppError('NOT_FOUND', `"${dish.name}" is currently unavailable.`, 400);
  }
  const restaurant = getRestaurantRow(db, dish.restaurant_id);

  // Guardrail: Closed restaurants cannot take orders
  if (!restaurant.is_open) {
    throw new AppError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      400,
      { restaurantId: restaurant.id, restaurantName: restaurant.name }
    );
  }

  // Guardrail: Diet check (with text backstop)
  const dietCheck = checkDietSafety(
    user.diet,
    dish.veg_type,
    Boolean(dish.jain_friendly),
    dish.name
  );
  if (!dietCheck.allowed) {
    const alternatives = findSafeAlternatives(db, user, {
      restaurantId: restaurant.id,
      limit: 3,
    });
    logSecurityEvent(db, user.id, 'DIET_GUARDRAIL_BLOCK', dish.id, dietCheck.reason!);
    throw new AppError(dietCheck.code!, dietCheck.reason!, 400, {
      ...dietCheck.details,
      dishId: dish.id,
      alternatives,
    });
  }

  // Guardrail: Allergen check (with synonym normalization & name backstop)
  const declaredAllergens: string[] = JSON.parse(dish.allergens_json || '[]');
  const allergenCheck = checkAllergenSafety(user.allergens, declaredAllergens, dish.name);
  if (!allergenCheck.allowed) {
    const alternatives = findSafeAlternatives(db, user, {
      restaurantId: restaurant.id,
      limit: 3,
    });
    logSecurityEvent(db, user.id, 'ALLERGEN_GUARDRAIL_BLOCK', dish.id, allergenCheck.reason!);
    throw new AppError(allergenCheck.code!, allergenCheck.reason!, 400, {
      ...allergenCheck.details,
      dishId: dish.id,
      alternatives,
    });
  }

  const now = new Date().toISOString();

  withTransaction(db, () => {
    const existingCart = db
      .prepare('SELECT restaurant_id FROM carts WHERE user_id = ?')
      .get(user.id) as { restaurant_id: string | null } | undefined;

    if (
      existingCart?.restaurant_id &&
      existingCart.restaurant_id !== restaurant.id
    ) {
      if (!input.replaceCart) {
        throw new AppError(
          'DIFFERENT_RESTAURANT',
          `Your cart has items from another restaurant (${existingCart.restaurant_id}). Pass replaceCart=true or clear your cart first.`,
          409,
          { currentRestaurantId: existingCart.restaurant_id, requestedRestaurantId: restaurant.id }
        );
      }
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    }

    const existingItem = db
      .prepare('SELECT id, qty FROM cart_items WHERE user_id = ? AND dish_id = ?')
      .get(user.id, dish.id) as { id: string; qty: number } | undefined;

    const newQty = existingItem ? existingItem.qty + qty : qty;
    const newQtyCheck = checkQuantityLimit(newQty);
    if (!newQtyCheck.allowed) {
      throw new AppError(newQtyCheck.code!, newQtyCheck.reason!, 400, newQtyCheck.details);
    }

    const otherItemsSum = db
      .prepare(
        'SELECT COALESCE(SUM(qty), 0) AS total FROM cart_items WHERE user_id = ? AND dish_id != ?'
      )
      .get(user.id, dish.id) as { total: number };
    if (otherItemsSum.total + newQty > MAX_TOTAL_CART_ITEMS) {
      throw new AppError(
        'QUANTITY_LIMIT_EXCEEDED',
        `Cart cannot exceed ${MAX_TOTAL_CART_ITEMS} total items.`,
        400
      );
    }

    // Check explicit budget cap if provided on add_to_cart (projected total WITH fees & GST!)
    if (input.maxBudget !== undefined) {
      const otherSubtotal = db
        .prepare(
          'SELECT COALESCE(SUM(unit_price * qty), 0) AS subtotal FROM cart_items WHERE user_id = ? AND dish_id != ?'
        )
        .get(user.id, dish.id) as { subtotal: number };
      const projectedTotal = computeCartTotals(otherSubtotal.subtotal + dish.price * newQty).total;
      const budgetCheck = checkBudgetCap(projectedTotal, input.maxBudget);
      if (!budgetCheck.allowed) {
        const alternatives = findSafeAlternatives(db, user, {
          restaurantId: restaurant.id,
          maxPrice: Math.max(50, input.maxBudget - 40),
          limit: 3,
        });
        throw new AppError(budgetCheck.code!, budgetCheck.reason!, 400, {
          ...budgetCheck.details,
          alternatives,
        });
      }
    }

    db.prepare(`
      INSERT INTO carts (user_id, restaurant_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        restaurant_id = excluded.restaurant_id,
        updated_at = excluded.updated_at
    `).run(user.id, restaurant.id, now);

    if (existingItem) {
      db.prepare('UPDATE cart_items SET qty = ?, unit_price = ? WHERE id = ? AND user_id = ?').run(
        newQty,
        dish.price,
        existingItem.id,
        user.id
      );
    } else {
      const itemId = `CI_${crypto.randomBytes(6).toString('hex')}`;
      db.prepare(`
        INSERT INTO cart_items (id, user_id, dish_id, unit_price, qty, added_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(itemId, user.id, dish.id, dish.price, newQty, now);
    }

    invalidateOpenConfirmations(db, user.id);
  });

  return getCart(db, user);
}

export function updateCartItemQty(
  db: DatabaseSync,
  user: UserProfile,
  itemIdOrDishId: string,
  qty: number
): CartDTO {
  const existing = db
    .prepare('SELECT id, dish_id FROM cart_items WHERE user_id = ? AND (id = ? OR dish_id = ?)')
    .get(user.id, itemIdOrDishId, itemIdOrDishId.toUpperCase()) as { id: string; dish_id: string } | undefined;

  if (!existing) {
    throw new AppError('NOT_FOUND', `Cart item "${itemIdOrDishId}" not found.`, 404);
  }

  if (qty <= 0) {
    return removeCartItem(db, user, existing.id);
  }

  const qtyCheck = checkQuantityLimit(qty);
  if (!qtyCheck.allowed) {
    throw new AppError(qtyCheck.code!, qtyCheck.reason!, 400, qtyCheck.details);
  }

  withTransaction(db, () => {
    const otherSum = db
      .prepare('SELECT COALESCE(SUM(qty), 0) AS total FROM cart_items WHERE user_id = ? AND id != ?')
      .get(user.id, existing.id) as { total: number };
    if (otherSum.total + qty > MAX_TOTAL_CART_ITEMS) {
      throw new AppError(
        'QUANTITY_LIMIT_EXCEEDED',
        `Cart cannot exceed ${MAX_TOTAL_CART_ITEMS} total items.`,
        400
      );
    }

    db.prepare('UPDATE cart_items SET qty = ? WHERE id = ? AND user_id = ?').run(
      qty,
      existing.id,
      user.id
    );
    db.prepare('UPDATE carts SET updated_at = ? WHERE user_id = ?').run(
      new Date().toISOString(),
      user.id
    );
    invalidateOpenConfirmations(db, user.id);
  });

  return getCart(db, user);
}

export function removeCartItem(
  db: DatabaseSync,
  user: UserProfile,
  itemIdOrDishId: string
): CartDTO {
  withTransaction(db, () => {
    const info = db
      .prepare('DELETE FROM cart_items WHERE user_id = ? AND (id = ? OR dish_id = ?)')
      .run(user.id, itemIdOrDishId, itemIdOrDishId.toUpperCase());
    if (info.changes === 0) {
      throw new AppError('NOT_FOUND', `Cart item "${itemIdOrDishId}" not found.`, 404);
    }

    const remaining = db
      .prepare('SELECT COUNT(*) AS cnt FROM cart_items WHERE user_id = ?')
      .get(user.id) as { cnt: number };
    if (remaining.cnt === 0) {
      db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE user_id = ?').run(
        new Date().toISOString(),
        user.id
      );
    }
    invalidateOpenConfirmations(db, user.id);
  });

  return getCart(db, user);
}
