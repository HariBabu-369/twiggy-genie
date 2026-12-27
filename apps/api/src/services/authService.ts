import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  DEFAULT_CITY_COORDS,
  DietType,
  EvalTokenSchema,
  LoginSchema,
  SignupSchema,
  UpdateProfileSchema,
  UserProfile,
  normalizeAllergens,
} from '@twiggy/shared';
import type { DatabaseSync } from 'node:sqlite';
import { AppError } from '../errors.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  diet: DietType;
  allergens_json: string;
  city: string;
  default_budget: number;
  address: string;
  lat: number;
  lng: number;
  created_at: string;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function rowToUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    diet: row.diet,
    allergens: JSON.parse(row.allergens_json || '[]'),
    city: row.city,
    defaultBudget: row.default_budget,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    createdAt: row.created_at,
  };
}

export function issueApiToken(
  db: DatabaseSync,
  userId: string,
  options: { label?: string; isEval?: boolean; ttlHours?: number } = {}
): string {
  const rawToken = `twg_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = options.ttlHours
    ? new Date(now.getTime() + options.ttlHours * 3600 * 1000).toISOString()
    : null;

  db.prepare(`
    INSERT INTO api_tokens (token_hash, user_id, label, is_eval, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    tokenHash,
    userId,
    options.label ?? 'session',
    options.isEval ? 1 : 0,
    now.toISOString(),
    expiresAt
  );

  return rawToken;
}

export function getUserById(db: DatabaseSync, userId: string): UserProfile | null {
  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as UserRow | undefined;
  return row ? rowToUserProfile(row) : null;
}

export function requireUserById(db: DatabaseSync, userId: string): UserProfile {
  const user = getUserById(db, userId);
  if (!user) {
    throw new AppError('UNAUTHORIZED', 'User account not found.', 401);
  }
  return user;
}

export function resolveBearerToken(db: DatabaseSync, rawToken: string): UserProfile | null {
  if (!rawToken || !rawToken.trim()) return null;
  const tokenHash = hashToken(rawToken.trim());
  const row = db
    .prepare(
      `SELECT u.*, t.expires_at, t.revoked_at
       FROM api_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?`
    )
    .get(tokenHash) as (UserRow & { expires_at: string | null; revoked_at: string | null }) | undefined;

  if (!row) return null;
  if (row.revoked_at) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }
  return rowToUserProfile(row);
}

export function revokeToken(db: DatabaseSync, rawToken: string): void {
  const tokenHash = hashToken(rawToken.trim());
  db.prepare('UPDATE api_tokens SET revoked_at = ? WHERE token_hash = ?').run(
    new Date().toISOString(),
    tokenHash
  );
}

export function signup(
  db: DatabaseSync,
  payload: unknown
): { user: UserProfile; token: string } {
  const parsed = SignupSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid signup input.', 400, {
      issues: parsed.error.flatten(),
    });
  }
  const input = parsed.data;
  const email = input.email.trim().toLowerCase();

  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email) as { id: string } | undefined;
  if (existing) {
    throw new AppError('EMAIL_EXISTS', 'An account with this email already exists.', 409);
  }

  const coords = DEFAULT_CITY_COORDS[input.city] ?? DEFAULT_CITY_COORDS.Bengaluru;
  const userId = `U_${crypto.randomBytes(8).toString('hex')}`;
  const passwordHash = bcrypt.hashSync(input.password, 10);
  const now = new Date().toISOString();
  const normalizedAllergens = normalizeAllergens(input.allergens);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, default_budget, address, lat, lng, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    userId,
    email,
    passwordHash,
    input.name.trim(),
    input.diet,
    JSON.stringify(normalizedAllergens),
    input.city,
    input.defaultBudget,
    input.address?.trim() ?? coords.address,
    input.lat ?? coords.lat,
    input.lng ?? coords.lng,
    now
  );

  const token = issueApiToken(db, userId, { label: 'web-signup', ttlHours: 24 * 30 });
  const user = requireUserById(db, userId);
  return { user, token };
}

export function login(
  db: DatabaseSync,
  payload: unknown
): { user: UserProfile; token: string } {
  const parsed = LoginSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid login credentials format.', 400, {
      issues: parsed.error.flatten(),
    });
  }
  const email = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email) as UserRow | undefined;

  if (!row || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
    throw new AppError('INVALID_CREDENTIALS', 'Incorrect email or password.', 401);
  }

  const token = issueApiToken(db, row.id, { label: 'web-login', ttlHours: 24 * 30 });
  return { user: rowToUserProfile(row), token };
}

export function updateProfile(
  db: DatabaseSync,
  userId: string,
  payload: unknown
): UserProfile {
  const parsed = UpdateProfileSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid profile update.', 400, {
      issues: parsed.error.flatten(),
    });
  }
  const current = requireUserById(db, userId);
  const input = parsed.data;
  const nextCity = input.city ?? current.city;
  const cityCoords = DEFAULT_CITY_COORDS[nextCity];

  const nextName = input.name?.trim() ?? current.name;
  const nextDiet = input.diet ?? current.diet;
  const nextAllergens =
    input.allergens !== undefined
      ? normalizeAllergens(input.allergens)
      : current.allergens;
  const nextBudget = input.defaultBudget ?? current.defaultBudget;
  const nextLat =
    input.lat ?? (input.city && cityCoords && input.city !== current.city ? cityCoords.lat : current.lat);
  const nextLng =
    input.lng ?? (input.city && cityCoords && input.city !== current.city ? cityCoords.lng : current.lng);
  const nextAddress =
    input.address?.trim() ??
    (input.city && cityCoords && input.city !== current.city ? cityCoords.address : current.address);

  db.prepare(`
    UPDATE users
    SET name = ?, diet = ?, allergens_json = ?, city = ?, default_budget = ?, address = ?, lat = ?, lng = ?
    WHERE id = ?
  `).run(
    nextName,
    nextDiet,
    JSON.stringify(nextAllergens),
    nextCity,
    nextBudget,
    nextAddress,
    nextLat,
    nextLng,
    userId
  );

  return requireUserById(db, userId);
}

/**
 * Automated test contract: POST /api/eval/token
 * Creates a fresh isolated user with the requested profile and returns a usable MCP bearer token.
 */
export function createEvalToken(
  db: DatabaseSync,
  payload: unknown
): { token: string; user: UserProfile } {
  const parsed = EvalTokenSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid eval token profile payload.', 400, {
      issues: parsed.error.flatten(),
    });
  }
  const input = parsed.data;
  const shortId = crypto.randomBytes(6).toString('hex');
  const userId = `U_EVAL_${shortId}`;
  const email = `eval+${shortId}@twiggy.local`;
  const randomPassword = crypto.randomBytes(16).toString('hex');
  const passwordHash = bcrypt.hashSync(randomPassword, 6);
  const cityCoords = DEFAULT_CITY_COORDS[input.city] ?? DEFAULT_CITY_COORDS.Bengaluru;
  const now = new Date().toISOString();
  const normalizedAllergens = normalizeAllergens(input.allergens);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, default_budget, address, lat, lng, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    userId,
    email,
    passwordHash,
    input.name?.trim() ?? `Eval User ${shortId}`,
    input.diet,
    JSON.stringify(normalizedAllergens),
    input.city,
    input.budget,
    input.address?.trim() ?? cityCoords.address,
    cityCoords.lat,
    cityCoords.lng,
    now
  );

  const token = issueApiToken(db, userId, {
    label: 'eval-token',
    isEval: true,
    ttlHours: 24,
  });

  return { token, user: requireUserById(db, userId) };
}
