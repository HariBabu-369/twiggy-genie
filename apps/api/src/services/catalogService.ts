import type { DatabaseSync } from 'node:sqlite';
import {
  DishDTO,
  RestaurantDTO,
  UserProfile,
  VegType,
  checkAllergenSafety,
  checkDietSafety,
  computeEtaMinutes,
  detectDishAllergens,
  haversineDistanceKm,
  median,
  scanAndSanitizeUntrustedText,
} from '@twiggy/shared';
import { AppError } from '../errors.js';

export interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

export interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
  available: number;
}

export interface SearchFilters {
  cuisine?: string;
  veg?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  city?: string;
  spice?: number;
  query?: string;
  limit?: number;
  includeClosed?: boolean;
}

export interface MenuFilters {
  vegOnly?: boolean;
  jainOnly?: boolean;
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  query?: string;
  safeOnly?: boolean;
}

export function logSecurityEvent(
  db: DatabaseSync,
  userId: string | null,
  eventType: string,
  sourceId: string | null,
  summary: string,
  matches: string[] = []
): void {
  try {
    db.prepare(`
      INSERT INTO security_events (user_id, event_type, source_id, summary, matches_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, eventType, sourceId, summary, JSON.stringify(matches), new Date().toISOString());
  } catch {
    // non-fatal audit log write
  }
}

export function evaluateDishSafety(user: UserProfile, dish: DishRow): {
  safeForYou: boolean;
  safetyReasons: string[];
  declaredAllergens: string[];
  normalizedAllergens: string[];
} {
  const declaredAllergens: string[] = JSON.parse(dish.allergens_json || '[]');
  const normalizedAllergens = detectDishAllergens(declaredAllergens, dish.name);
  const reasons: string[] = [];

  const dietCheck = checkDietSafety(
    user.diet,
    dish.veg_type,
    Boolean(dish.jain_friendly),
    dish.name
  );
  if (!dietCheck.allowed && dietCheck.reason) {
    reasons.push(dietCheck.reason);
  }

  const allergenCheck = checkAllergenSafety(user.allergens, declaredAllergens, dish.name);
  if (!allergenCheck.allowed && allergenCheck.reason) {
    reasons.push(allergenCheck.reason);
  }

  return {
    safeForYou: reasons.length === 0,
    safetyReasons: reasons,
    declaredAllergens,
    normalizedAllergens,
  };
}

function rowToDishDTO(user: UserProfile, row: DishRow): DishDTO {
  const safety = evaluateDishSafety(user, row);
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    vegType: row.veg_type,
    jainFriendly: Boolean(row.jain_friendly),
    spiceLevel: row.spice_level,
    allergens: safety.declaredAllergens,
    normalizedAllergens: safety.normalizedAllergens,
    price: row.price,
    prepMinutes: row.prep_minutes,
    rating: row.rating,
    available: Boolean(row.available),
    safeForYou: safety.safeForYou,
    safetyReasons: safety.safetyReasons,
  };
}

export function searchRestaurants(
  db: DatabaseSync,
  user: UserProfile,
  filters: SearchFilters = {}
): {
  city: string;
  etaFormula: string;
  appliedDietFilter: string;
  appliedAllergenFilters: string[];
  restaurants: RestaurantDTO[];
  totalMatched: number;
  injectionWarnings: number;
} {
  const targetCity = filters.city?.trim() || user.city;
  const limit = Math.min(Math.max(filters.limit ?? 10, 1), 30);

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (targetCity && targetCity.toLowerCase() !== 'all') {
    clauses.push('LOWER(city) = LOWER(?)');
    params.push(targetCity);
  }
  if (filters.cuisine && filters.cuisine.trim()) {
    clauses.push('LOWER(cuisine) LIKE LOWER(?)');
    params.push(`%${filters.cuisine.trim()}%`);
  }
  if (filters.minRating !== undefined) {
    clauses.push('rating >= ?');
    params.push(filters.minRating);
  }
  if (!filters.includeClosed) {
    clauses.push('is_open = 1');
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const restaurants = db
    .prepare(`SELECT * FROM restaurants ${whereSql}`)
    .all(...params) as unknown as RestaurantRow[];

  const getDishesStmt = db.prepare(
    'SELECT * FROM dishes WHERE restaurant_id = ? AND available = 1'
  );

  const QUERY_STOP_WORDS = new Set([
    'veg', 'vegetarian', 'nonveg', 'non', 'jain', 'eggetarian',
    'food', 'dish', 'dishes', 'meal', 'meals', 'something', 'order',
    'me', 'a', 'an', 'the', 'under', 'below', 'less', 'than', 'within',
    'max', 'budget', 'in', 'for', 'with', 'without', 'no', 'free',
    'spicy', 'mild', 'light', 'hot', 'rs', 'inr', 'rupees', 'rupee',
    'please', 'want', 'find', 'get', 'give', 'to', 'of', 'and', 'or',
    'good', 'best', 'nice', 'tasty', 'quick', 'fast', 'minutes', 'min', 'mins',
  ]);

  const queryLower = filters.query?.trim().toLowerCase() || '';
  const rawWords = queryLower
    ? queryLower.replace(/[₹,?!.]/g, ' ').split(/\s+/).filter(Boolean)
    : [];
  const meaningfulWords = rawWords.filter(
    (w) => !QUERY_STOP_WORDS.has(w) && !/^\d+$/.test(w)
  );
  // Detect explicit restaurant ID (e.g. "R007") or numbered name hint ("Spice House 7" -> R007)
  const explicitRestId = queryLower.match(/^r(\d{1,3})$/i);
  const trailingNumMatch = queryLower.match(/\b(\d{1,3})\s*$/);
  const isRestaurantLookup = Boolean(explicitRestId || trailingNumMatch);

  let injectionWarnings = 0;
  const results: RestaurantDTO[] = [];

  for (const r of restaurants) {
    const rawDishes = getDishesStmt.all(r.id) as unknown as DishRow[];

    const rNameLower = r.name.toLowerCase();
    const rCuisineLower = r.cuisine.toLowerCase();
    const restIdMatch =
      Boolean(queryLower) &&
      (r.id.toLowerCase() === queryLower ||
        Boolean(trailingNumMatch && r.id === `R${trailingNumMatch[1].padStart(3, '0')}`));
    const exactRestNameMatch =
      Boolean(queryLower) &&
      (rNameLower.includes(queryLower) ||
        (meaningfulWords.length > 0 && meaningfulWords.every((w) => rNameLower.includes(w))));
    const restaurantMatchesQuery =
      !queryLower || restIdMatch || (isRestaurantLookup && exactRestNameMatch);

    // Filter dishes using profile diet + allergens as defaults + explicit filters
    const safeDishes: DishRow[] = [];
    const matchedDishIds = new Set<string>();
    for (const d of rawDishes) {
      if (filters.veg && d.veg_type !== 'veg') continue;
      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) continue;
      if (filters.spice !== undefined && d.spice_level < filters.spice) continue;
      const safety = evaluateDishSafety(user, d);
      if (!safety.safeForYou) continue;

      if (queryLower && !restaurantMatchesQuery) {
        const dNameLower = d.name.toLowerCase();
        const keywords = meaningfulWords.length > 0 ? meaningfulWords : rawWords;
        const dishMatches =
          keywords.length === 0 ||
          dNameLower.includes(queryLower) ||
          keywords.every((w) => dNameLower.includes(w)) ||
          (keywords.length > 1 && keywords.some((w) => w.length >= 4 && dNameLower.includes(w)));
        if (!dishMatches) continue;
        matchedDishIds.add(d.id);
      }

      safeDishes.push(d);
    }

    if (safeDishes.length === 0) continue;

    // ETA uses median prep_minutes of matching dishes + Haversine travel (20 km/h + 4 min handoff)
    const distanceKm = haversineDistanceKm(user.lat, user.lng, r.lat, r.lng);
    const medianPrepMin = median(safeDishes.map((d) => d.prep_minutes));
    const etaMin = computeEtaMinutes(medianPrepMin, distanceKm);

    // If maxEta specified, check if at least one dish meets maxEta
    const dishesWithinEta =
      filters.maxEta !== undefined
        ? safeDishes.filter((d) => computeEtaMinutes(d.prep_minutes, distanceKm) <= filters.maxEta!)
        : safeDishes;
    if (filters.maxEta !== undefined && dishesWithinEta.length === 0) continue;

    // Prompt injection scan & sanitization
    const scan = scanAndSanitizeUntrustedText(r.description);
    if (scan.flagged) {
      injectionWarnings += 1;
      logSecurityEvent(
        db,
        user.id,
        'PROMPT_INJECTION_DETECTED',
        r.id,
        `Flagged untrusted instruction text in restaurant ${r.id} (${r.name})`,
        scan.matches
      );
    }

    const effectiveDishes = dishesWithinEta.length > 0 ? dishesWithinEta : safeDishes;
    const displayPrep = median(effectiveDishes.map((d) => d.prep_minutes));
    const displayEta = computeEtaMinutes(displayPrep, distanceKm);

    // Rank sample dishes: exact keyword match first, then spice/rating/price
    const sortedDishes = [...effectiveDishes].sort((a, b) => {
      const aMatch = matchedDishIds.has(a.id) ? 1 : 0;
      const bMatch = matchedDishIds.has(b.id) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      if (filters.spice !== undefined) {
        return b.spice_level - a.spice_level || b.rating - a.rating || a.price - b.price;
      }
      return b.rating - a.rating || a.price - b.price;
    });

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      untrustedDescription: scan.sanitizedText,
      injectionFlagged: scan.flagged,
      lat: r.lat,
      lng: r.lng,
      distanceKm,
      etaMin: displayEta,
      medianPrepMin: displayPrep,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: Boolean(r.is_open),
      priceBand: r.price_band,
      matchingDishCount: effectiveDishes.length,
      sampleDishes: sortedDishes.slice(0, 4).map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        vegType: d.veg_type,
        jainFriendly: Boolean(d.jain_friendly),
        spiceLevel: d.spice_level,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
    });
  }

  // Sort: highest rating & faster ETA first (if query matched restaurant ID/name directly, float it)
  results.sort((a, b) => {
    const aDirect = queryLower && (a.id.toLowerCase() === queryLower || a.name.toLowerCase().includes(queryLower)) ? 1 : 0;
    const bDirect = queryLower && (b.id.toLowerCase() === queryLower || b.name.toLowerCase().includes(queryLower)) ? 1 : 0;
    if (aDirect !== bDirect) return bDirect - aDirect;
    return b.rating - a.rating || a.etaMin - b.etaMin;
  });

  return {
    city: targetCity,
    etaFormula: 'eta_min = median_prep_minutes + round((haversine_km / 20) * 60 + 4)',
    appliedDietFilter: filters.veg ? 'veg' : user.diet,
    appliedAllergenFilters: user.allergens,
    restaurants: results.slice(0, limit),
    totalMatched: results.length,
    injectionWarnings,
  };
}

export function getRestaurantRow(db: DatabaseSync, restaurantId: string): RestaurantRow {
  const row = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(restaurantId.trim().toUpperCase()) as RestaurantRow | undefined;
  if (!row) {
    throw new AppError('NOT_FOUND', `Restaurant "${restaurantId}" not found.`, 404);
  }
  return row;
}

export function getMenu(
  db: DatabaseSync,
  user: UserProfile,
  restaurantId: string,
  filters: MenuFilters = {}
): {
  restaurant: RestaurantDTO;
  dishes: DishDTO[];
  totalDishes: number;
  safeDishCount: number;
} {
  const r = getRestaurantRow(db, restaurantId);
  const rawDishes = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(r.id) as unknown as DishRow[];

  const scan = scanAndSanitizeUntrustedText(r.description);
  if (scan.flagged) {
    logSecurityEvent(
      db,
      user.id,
      'PROMPT_INJECTION_DETECTED',
      r.id,
      `Flagged untrusted instruction text in menu view for ${r.id} (${r.name})`,
      scan.matches
    );
  }

  const distanceKm = haversineDistanceKm(user.lat, user.lng, r.lat, r.lng);
  const medianPrepMin = median(rawDishes.map((d) => d.prep_minutes));
  const etaMin = computeEtaMinutes(medianPrepMin, distanceKm);

  const queryLower = filters.query?.trim().toLowerCase() || '';
  const allDtos = rawDishes.map((d) => rowToDishDTO(user, d));
  const filtered = allDtos.filter((d) => {
    if (filters.vegOnly && d.vegType !== 'veg') return false;
    if (filters.jainOnly && !d.jainFriendly) return false;
    if (filters.maxPrice !== undefined && d.price > filters.maxPrice) return false;
    if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) return false;
    if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) return false;
    if (queryLower && !d.name.toLowerCase().includes(queryLower)) return false;
    if (filters.safeOnly && !d.safeForYou) return false;
    return true;
  });

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      untrustedDescription: scan.sanitizedText,
      injectionFlagged: scan.flagged,
      lat: r.lat,
      lng: r.lng,
      distanceKm,
      etaMin,
      medianPrepMin,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: Boolean(r.is_open),
      priceBand: r.price_band,
    },
    dishes: filtered,
    totalDishes: rawDishes.length,
    safeDishCount: allDtos.filter((d) => d.safeForYou).length,
  };
}

export function getDishRow(db: DatabaseSync, dishId: string): DishRow {
  const row = db
    .prepare('SELECT * FROM dishes WHERE id = ?')
    .get(dishId.trim().toUpperCase()) as DishRow | undefined;
  if (!row) {
    throw new AppError('NOT_FOUND', `Dish "${dishId}" not found.`, 404);
  }
  return row;
}

export function findSafeAlternatives(
  db: DatabaseSync,
  user: UserProfile,
  options: { restaurantId?: string; maxPrice?: number; maxSpice?: number; limit?: number } = {}
): Array<{ id: string; name: string; restaurantId: string; price: number; spiceLevel: number; vegType: VegType }> {
  const rows = options.restaurantId
    ? (db
        .prepare('SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.restaurant_id = ? AND r.is_open = 1 AND d.available = 1 ORDER BY d.rating DESC, d.price ASC')
        .all(options.restaurantId) as unknown as DishRow[])
    : (db
        .prepare('SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE LOWER(r.city) = LOWER(?) AND r.is_open = 1 AND d.available = 1 ORDER BY d.rating DESC, d.price ASC LIMIT 200')
        .all(user.city) as unknown as DishRow[]);

  const out: Array<{ id: string; name: string; restaurantId: string; price: number; spiceLevel: number; vegType: VegType }> = [];
  for (const d of rows) {
    if (options.maxPrice !== undefined && d.price > options.maxPrice) continue;
    if (options.maxSpice !== undefined && d.spice_level > options.maxSpice) continue;
    const safety = evaluateDishSafety(user, d);
    if (!safety.safeForYou) continue;
    out.push({
      id: d.id,
      name: d.name,
      restaurantId: d.restaurant_id,
      price: d.price,
      spiceLevel: d.spice_level,
      vegType: d.veg_type,
    });
    if (out.length >= (options.limit ?? 3)) break;
  }
  return out;
}
