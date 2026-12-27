import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import {
  DEFAULT_CITY_COORDS,
  computeCartTotals,
  computeEtaMinutes,
  haversineDistanceKm,
  scanAndSanitizeUntrustedText,
} from '@twiggy/shared';
import { config } from './config.js';
import { getDb, withTransaction } from './db.js';
import type { DatabaseSync } from 'node:sqlite';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(
  db: DatabaseSync = getDb(),
  datasetDir: string = config.datasetDir,
  quiet = false
): { restaurants: number; dishes: number; flaggedInjections: number } {
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  const rawRestaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(restaurantsPath, 'utf-8')
  );
  const rawDishes: RawDish[] = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  let flaggedInjections = 0;

  withTransaction(db, () => {
    const upsertRestaurant = db.prepare(`
      INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        city = excluded.city,
        cuisine = excluded.cuisine,
        description = excluded.description,
        lat = excluded.lat,
        lng = excluded.lng,
        rating = excluded.rating,
        open_hours = excluded.open_hours,
        is_open = excluded.is_open,
        price_band = excluded.price_band
    `);

    for (const r of rawRestaurants) {
      upsertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
      const scan = scanAndSanitizeUntrustedText(r.description);
      if (scan.flagged) flaggedInjections += 1;
    }

    const upsertDish = db.prepare(`
      INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating, available)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET
        restaurant_id = excluded.restaurant_id,
        name = excluded.name,
        veg_type = excluded.veg_type,
        jain_friendly = excluded.jain_friendly,
        spice_level = excluded.spice_level,
        allergens_json = excluded.allergens_json,
        price = excluded.price,
        prep_minutes = excluded.prep_minutes,
        rating = excluded.rating
    `);

    for (const d of rawDishes) {
      upsertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }

    // Seed a demo user if not present (for instant UI walkthrough + "Your usual" chip G2)
    const existingDemo = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('demo@twiggy.in') as { id: string } | undefined;

    if (!existingDemo) {
      const demoId = 'U_DEMO_001';
      const blr = DEFAULT_CITY_COORDS.Bengaluru;
      const hash = bcrypt.hashSync('twiggy123', 10);
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, default_budget, address, lat, lng, is_eval, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        demoId,
        'demo@twiggy.in',
        hash,
        'Arjun (Demo)',
        'veg',
        JSON.stringify(['peanut']),
        'Bengaluru',
        600,
        blr.address,
        blr.lat,
        blr.lng,
        now
      );

      // Seed one past delivered order from R001 so G2 "Your usual" works on first login
      const r001 = db
        .prepare('SELECT id, name, lat, lng FROM restaurants WHERE id = ?')
        .get('R001') as { id: string; name: string; lat: number; lng: number } | undefined;
      const d0001 = db
        .prepare(
          'SELECT id, name, price, veg_type, jain_friendly, spice_level, allergens_json, prep_minutes FROM dishes WHERE id = ?'
        )
        .get('D0001') as
        | {
            id: string;
            name: string;
            price: number;
            veg_type: string;
            jain_friendly: number;
            spice_level: number;
            allergens_json: string;
            prep_minutes: number;
          }
        | undefined;

      if (r001 && d0001) {
        const orderId = 'ORD_DEMO_001';
        const totals = computeCartTotals(d0001.price, 0);
        const dist = haversineDistanceKm(blr.lat, blr.lng, r001.lat, r001.lng);
        const eta = computeEtaMinutes(d0001.prep_minutes, dist);
        const past = new Date(Date.now() - 86400 * 1000 * 2).toISOString();

        db.prepare(`
          INSERT INTO orders (id, user_id, restaurant_id, status, subtotal, delivery_fee, platform_fee, gst, tip, total, eta_min, delivery_address, notes, placed_at)
          VALUES (?, ?, ?, 'DELIVERED', ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
        `).run(
          orderId,
          demoId,
          r001.id,
          totals.subtotal,
          totals.deliveryFee,
          totals.platformFee,
          totals.gst,
          totals.tip,
          totals.total,
          eta,
          blr.address,
          past
        );

        db.prepare(`
          INSERT INTO order_items (id, order_id, dish_id, name, unit_price, qty, veg_type, jain_friendly, spice_level, allergens_json, prep_minutes)
          VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
        `).run(
          'OI_DEMO_001',
          orderId,
          d0001.id,
          d0001.name,
          d0001.price,
          d0001.veg_type,
          d0001.jain_friendly,
          d0001.spice_level,
          d0001.allergens_json,
          d0001.prep_minutes
        );

        const statuses = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
        const insertEvent = db.prepare(
          'INSERT INTO order_events (order_id, status, note, at) VALUES (?, ?, ?, ?)'
        );
        statuses.forEach((st, i) => {
          insertEvent.run(
            orderId,
            st,
            `Order ${st.toLowerCase().replace(/_/g, ' ')}`,
            new Date(Date.now() - 86400 * 1000 * 2 + i * 240000).toISOString()
          );
        });
      }
    }
  });

  if (!quiet) {
    console.log(
      `Seeded ${rawRestaurants.length} restaurants (${flaggedInjections} injection-flagged descriptions), ${rawDishes.length} dishes.`
    );
  }
  return {
    restaurants: rawRestaurants.length,
    dishes: rawDishes.length,
    flaggedInjections,
  };
}

// Allow running directly via `tsx src/seed.ts`
const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  seedDatabase();
}
