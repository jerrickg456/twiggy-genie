import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { getCityDefaultCoords } from './geo.js';
import { normalizeAllergen, normalizeDiet } from './guardrails.js';
import type { DietType, UserProfile } from './types.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: string;
  allergens_json: string;
  budget: number;
  is_eval: number;
  created_at: string;
}

function mapUserRow(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    budget: row.budget,
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
}

export function issueTokenForUser(userId: string, ttlHours = 72): string {
  const token = `twg_${crypto.randomBytes(24).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);
  db.prepare(`
    INSERT INTO auth_tokens (token, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(token, userId, now.toISOString(), expiresAt.toISOString());
  return token;
}

export function getUserByToken(token: string): UserProfile | null {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*
    FROM auth_tokens t
    JOIN users u ON u.id = t.user_id
    WHERE t.token = ? AND t.expires_at > ?
  `).get(token, new Date().toISOString()) as UserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export function getUserById(userId: string): UserProfile | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export function signupUser(input: {
  email: string;
  password: string;
  name: string;
  address?: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
}): { user: UserProfile; token: string } {
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }

  const coords = getCityDefaultCoords(input.city);
  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const hash = bcrypt.hashSync(input.password, 10);
  const diet: DietType = normalizeDiet(input.diet);
  const allergens = [...new Set((input.allergens || []).map(normalizeAllergen).filter(Boolean))];
  const budget = Math.max(50, Math.round(input.budget ?? 500));
  const address = input.address?.trim() || coords.defaultAddress;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, name, password_hash, address, city, lat, lng, diet, allergens_json, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    email,
    input.name.trim() || 'Twiggy User',
    hash,
    address,
    coords.city,
    coords.lat,
    coords.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now,
  );

  const user = getUserById(id)!;
  const token = issueTokenForUser(id);
  return { user, token };
}

export function loginUser(email: string, password: string): { user: UserProfile; token: string } {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as UserRow | undefined;
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    throw new Error('Invalid email or password.');
  }
  const user = mapUserRow(row);
  const token = issueTokenForUser(user.id);
  return { user, token };
}

export function createEvalUserAndToken(input: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  name?: string;
}): { user: UserProfile; token: string } {
  const coords = getCityDefaultCoords(input.city);
  const id = `eval_${crypto.randomUUID().slice(0, 12)}`;
  const email = `${id}@eval.twiggy.local`;
  const diet: DietType = normalizeDiet(input.diet);
  const allergens = [...new Set((input.allergens || []).map(normalizeAllergen).filter(Boolean))];
  const budget = Math.max(50, Math.round(input.budget ?? 500));
  const address = input.address?.trim() || coords.defaultAddress;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, name, password_hash, address, city, lat, lng, diet, allergens_json, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    email,
    input.name?.trim() || 'Eval Tester',
    'eval_no_password',
    address,
    coords.city,
    coords.lat,
    coords.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now,
  );

  const user = getUserById(id)!;
  const token = issueTokenForUser(id, 24);
  return { user, token };
}

export function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    address?: string;
    city?: string;
    diet?: string;
    allergens?: string[];
    budget?: number;
  },
): UserProfile {
  const current = getUserById(userId);
  if (!current) throw new Error('User not found');

  const coords = updates.city ? getCityDefaultCoords(updates.city) : null;
  const nextCity = coords ? coords.city : current.city;
  const nextLat = coords ? coords.lat : current.lat;
  const nextLng = coords ? coords.lng : current.lng;
  const nextAddress =
    updates.address !== undefined
      ? updates.address.trim() || (coords ? coords.defaultAddress : current.address)
      : coords && current.address === getCityDefaultCoords(current.city).defaultAddress
        ? coords.defaultAddress
        : current.address;

  const nextDiet = updates.diet ? normalizeDiet(updates.diet) : current.diet;
  const nextAllergens = updates.allergens
    ? [...new Set(updates.allergens.map(normalizeAllergen).filter(Boolean))]
    : current.allergens;
  const nextBudget = updates.budget !== undefined ? Math.max(50, Math.round(updates.budget)) : current.budget;
  const nextName = updates.name?.trim() || current.name;

  db.prepare(`
    UPDATE users
    SET name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, budget = ?
    WHERE id = ?
  `).run(nextName, nextAddress, nextCity, nextLat, nextLng, nextDiet, JSON.stringify(nextAllergens), nextBudget, userId);

  return getUserById(userId)!;
}
