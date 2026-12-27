import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { db } from './db.js';
import { computeDeliveryEta, normalizeCity } from './geo.js';
import {
  assertDishSafeForUser,
  findAllergenConflicts,
  GuardrailError,
  HIGH_VALUE_THRESHOLD_INR,
  isDishAllowedForDiet,
  sanitizeUntrustedText,
} from './guardrails.js';
import type { CartItemRow, Dish, OrderRecord, OrderStatus, Restaurant, UserProfile } from './types.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

const activeTimers = new Map<string, NodeJS.Timeout[]>();

interface RestaurantRow {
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

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function mapRestaurant(row: RestaurantRow): Restaurant {
  const { sanitized } = sanitizeUntrustedText(row.description);
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: sanitized,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: Boolean(row.is_open),
    price_band: row.price_band,
  };
}

function mapDish(row: DishRow): Dish {
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
  };
}

export function getRestaurantById(restaurantId: string): Restaurant | null {
  const row = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as RestaurantRow | undefined;
  return row ? mapRestaurant(row) : null;
}

export function getDishById(dishId: string): Dish | null {
  const row = db.prepare('SELECT * FROM dishes WHERE id = ?').get(dishId) as DishRow | undefined;
  return row ? mapDish(row) : null;
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  limit?: number;
}

export function searchRestaurants(user: UserProfile, params: SearchRestaurantsParams = {}) {
  const city = params.city ? normalizeCity(params.city) : user.city;
  const openOnly = params.open_only ?? false;
  const limit = Math.min(Math.max(params.limit ?? 15, 1), 40);

  let sql = 'SELECT * FROM restaurants WHERE 1=1';
  const bindings: (string | number)[] = [];

  if (city && city.toLowerCase() !== 'all') {
    sql += ' AND LOWER(city) = LOWER(?)';
    bindings.push(city);
  }
  if (params.cuisine) {
    sql += ' AND LOWER(cuisine) LIKE LOWER(?)';
    bindings.push(`%${params.cuisine.trim()}%`);
  }
  if (params.min_rating !== undefined) {
    sql += ' AND rating >= ?';
    bindings.push(params.min_rating);
  }
  if (openOnly) {
    sql += ' AND is_open = 1';
  }

  const rows = db.prepare(sql).all(...bindings) as unknown as RestaurantRow[];
  let queryLower = params.query?.trim().toLowerCase() || '';
  let inferredMinSpice = params.min_spice;
  let inferredMaxSpice = params.max_spice;

  // Treat natural-language spice adjectives in `query` as spice filters rather than literal dish names
  if (queryLower === 'spicy' || queryLower === 'hot' || queryLower === 'teekha') {
    inferredMinSpice = inferredMinSpice ?? 3;
    queryLower = '';
  } else if (queryLower === 'mild' || queryLower === 'light' || queryLower === 'less spicy') {
    inferredMaxSpice = inferredMaxSpice ?? 2;
    queryLower = '';
  }

  const dishStmt = db.prepare('SELECT * FROM dishes WHERE restaurant_id = ?');

  const results = [];
  for (const rRow of rows) {
    const rest = mapRestaurant(rRow);
    const dishes = (dishStmt.all(rest.id) as unknown as DishRow[]).map(mapDish);

    const safeMatchingDishes = dishes.filter((d) => {
      if (!isDishAllowedForDiet(d, user.diet)) return false;
      if (params.veg_only && d.veg_type !== 'veg') return false;
      if (params.jain_only && !(d.veg_type === 'veg' && d.jain_friendly)) return false;
      if (findAllergenConflicts(d.allergens, user.allergens).length > 0) return false;
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (inferredMinSpice !== undefined && d.spice_level < inferredMinSpice) return false;
      if (inferredMaxSpice !== undefined && d.spice_level > inferredMaxSpice) return false;
      const eta = computeDeliveryEta(d.prep_minutes, user.lat, user.lng, rest.lat, rest.lng).eta_minutes;
      if (params.max_eta_minutes !== undefined && eta > params.max_eta_minutes) return false;
      if (queryLower) {
        const matchRest =
          rest.name.toLowerCase().includes(queryLower) ||
          rest.cuisine.toLowerCase().includes(queryLower);
        const matchDish = d.name.toLowerCase().includes(queryLower);
        if (!matchRest && !matchDish) return false;
      }
      return true;
    });

    if (queryLower && safeMatchingDishes.length === 0) {
      const restMatches =
        rest.name.toLowerCase().includes(queryLower) || rest.cuisine.toLowerCase().includes(queryLower);
      if (!restMatches) continue;
    }

    if (
      (params.max_price !== undefined ||
        params.max_eta_minutes !== undefined ||
        inferredMinSpice !== undefined ||
        inferredMaxSpice !== undefined ||
        params.veg_only ||
        params.jain_only) &&
      safeMatchingDishes.length === 0
    ) {
      continue;
    }

    const basePrep =
      safeMatchingDishes.length > 0
        ? Math.min(...safeMatchingDishes.map((d) => d.prep_minutes))
        : dishes.length > 0
          ? Math.min(...dishes.map((d) => d.prep_minutes))
          : 15;
    const etaInfo = computeDeliveryEta(basePrep, user.lat, user.lng, rest.lat, rest.lng);

    const topDishes = [...safeMatchingDishes]
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .slice(0, 4)
      .map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        prep_minutes: d.prep_minutes,
        eta_minutes: computeDeliveryEta(d.prep_minutes, user.lat, user.lng, rest.lat, rest.lng).eta_minutes,
        rating: d.rating,
      }));

    results.push({
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description: rest.description,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      distance_km: etaInfo.distance_km,
      travel_minutes: etaInfo.travel_minutes,
      estimated_eta_minutes: etaInfo.eta_minutes,
      safe_dish_count: safeMatchingDishes.length,
      matching_dishes: topDishes,
    });
  }

  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    return b.rating - a.rating || a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  return {
    city,
    user_diet: user.diet,
    user_allergens: user.allergens,
    count: Math.min(results.length, limit),
    total_matches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export function getMenu(
  user: UserProfile,
  restaurantId: string,
  options: { include_unsafe?: boolean; max_price?: number; max_eta_minutes?: number; min_spice?: number; max_spice?: number; query?: string } = {},
) {
  const rest = getRestaurantById(restaurantId);
  if (!rest) {
    throw new GuardrailError('NOT_FOUND', `Restaurant "${restaurantId}" not found.`);
  }

  const dishes = (db.prepare('SELECT * FROM dishes WHERE restaurant_id = ?').all(restaurantId) as unknown as DishRow[]).map(mapDish);
  const queryLower = options.query?.trim().toLowerCase() || '';

  const mapped = dishes
    .map((d) => {
      const allergenConflicts = findAllergenConflicts(d.allergens, user.allergens);
      const dietOk = isDishAllowedForDiet(d, user.diet);
      const eta = computeDeliveryEta(d.prep_minutes, user.lat, user.lng, rest.lat, rest.lng);
      return {
        ...d,
        eta_minutes: eta.eta_minutes,
        travel_minutes: eta.travel_minutes,
        safe_for_user: dietOk && allergenConflicts.length === 0,
        blocked_reasons: [
          ...(!dietOk ? [`Diet mismatch (${user.diet})`] : []),
          ...(allergenConflicts.length > 0 ? [`Contains allergen: ${allergenConflicts.join(', ')}`] : []),
        ],
      };
    })
    .filter((d) => {
      if (!options.include_unsafe && !d.safe_for_user) return false;
      if (options.max_price !== undefined && d.price > options.max_price) return false;
      if (options.max_eta_minutes !== undefined && d.eta_minutes > options.max_eta_minutes) return false;
      if (options.min_spice !== undefined && d.spice_level < options.min_spice) return false;
      if (options.max_spice !== undefined && d.spice_level > options.max_spice) return false;
      if (queryLower && !d.name.toLowerCase().includes(queryLower)) return false;
      return true;
    });

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description: rest.description,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
    },
    dishes: mapped,
  };
}

export function getCartRows(userId: string): CartItemRow[] {
  const rows = db.prepare(`
    SELECT
      c.id, c.user_id, c.dish_id, c.restaurant_id, c.quantity,
      d.name as dish_name, d.price as dish_price, d.veg_type, d.jain_friendly,
      d.spice_level, d.allergens_json, d.prep_minutes,
      r.name as restaurant_name, r.city as restaurant_city, r.is_open as restaurant_is_open,
      r.lat as restaurant_lat, r.lng as restaurant_lng
    FROM cart_items c
    JOIN dishes d ON d.id = c.dish_id
    JOIN restaurants r ON r.id = c.restaurant_id
    WHERE c.user_id = ?
    ORDER BY c.created_at ASC
  `).all(userId) as Array<{
    id: string;
    user_id: string;
    dish_id: string;
    restaurant_id: string;
    quantity: number;
    dish_name: string;
    dish_price: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: number;
    spice_level: number;
    allergens_json: string;
    prep_minutes: number;
    restaurant_name: string;
    restaurant_city: string;
    restaurant_is_open: number;
    restaurant_lat: number;
    restaurant_lng: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    dish_id: row.dish_id,
    restaurant_id: row.restaurant_id,
    quantity: row.quantity,
    dish_name: row.dish_name,
    dish_price: row.dish_price,
    veg_type: row.veg_type,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    prep_minutes: row.prep_minutes,
    restaurant_name: row.restaurant_name,
    restaurant_city: row.restaurant_city,
    restaurant_is_open: Boolean(row.restaurant_is_open),
    restaurant_lat: row.restaurant_lat,
    restaurant_lng: row.restaurant_lng,
  }));
}

export function viewCart(user: UserProfile) {
  const rows = getCartRows(user.id);
  const total = rows.reduce((sum, item) => sum + item.dish_price * item.quantity, 0);
  const itemCount = rows.reduce((sum, item) => sum + item.quantity, 0);

  let etaMinutes = 0;
  let restaurant: { id: string; name: string; city: string; is_open: boolean } | null = null;
  if (rows.length > 0) {
    const maxPrep = Math.max(...rows.map((r) => r.prep_minutes));
    etaMinutes = computeDeliveryEta(
      maxPrep,
      user.lat,
      user.lng,
      rows[0].restaurant_lat,
      rows[0].restaurant_lng,
    ).eta_minutes;
    restaurant = {
      id: rows[0].restaurant_id,
      name: rows[0].restaurant_name,
      city: rows[0].restaurant_city,
      is_open: rows[0].restaurant_is_open,
    };
  }

  return {
    restaurant,
    items: rows.map((r) => ({
      dish_id: r.dish_id,
      name: r.dish_name,
      quantity: r.quantity,
      unit_price: r.dish_price,
      subtotal: r.dish_price * r.quantity,
      veg_type: r.veg_type,
      jain_friendly: r.jain_friendly,
      spice_level: r.spice_level,
      allergens: r.allergens,
    })),
    item_count: itemCount,
    total,
    eta_minutes: etaMinutes,
    exceeds_budget: total > user.budget,
    user_budget: user.budget,
    requires_high_value_confirm: total > HIGH_VALUE_THRESHOLD_INR,
    delivery_address: user.address,
  };
}

export function addToCart(
  user: UserProfile,
  dishId: string,
  quantity = 1,
  replaceCart = false,
) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new GuardrailError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.');
  }

  const dish = getDishById(dishId);
  if (!dish) {
    throw new GuardrailError('NOT_FOUND', `Dish "${dishId}" not found.`);
  }

  const restaurant = getRestaurantById(dish.restaurant_id);
  if (!restaurant) {
    throw new GuardrailError('NOT_FOUND', `Restaurant "${dish.restaurant_id}" not found.`);
  }

  // Hard code-level guardrails (M5)
  assertDishSafeForUser(dish, restaurant, user);

  const currentCart = getCartRows(user.id);
  if (currentCart.length > 0 && currentCart[0].restaurant_id !== dish.restaurant_id) {
    if (!replaceCart) {
      throw new GuardrailError(
        'DIFFERENT_RESTAURANT',
        `Your cart currently has items from "${currentCart[0].restaurant_name}" (${currentCart[0].restaurant_id}). Clear the cart or pass replace_cart: true to order from "${restaurant.name}".`,
        {
          current_restaurant_id: currentCart[0].restaurant_id,
          new_restaurant_id: restaurant.id,
        },
      );
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  }

  const existing = db
    .prepare('SELECT id, quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { id: string; quantity: number } | undefined;

  if (existing) {
    const newQty = existing.quantity + quantity;
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(newQty, existing.id);
  } else {
    db.prepare(`
      INSERT INTO cart_items (id, user_id, dish_id, restaurant_id, quantity, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      `ci_${crypto.randomUUID().slice(0, 10)}`,
      user.id,
      dish.id,
      restaurant.id,
      quantity,
      new Date().toISOString(),
    );
  }

  return {
    added: {
      dish_id: dish.id,
      name: dish.name,
      quantity,
      unit_price: dish.price,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
    },
    cart: viewCart(user),
  };
}

export function setCartQuantity(user: UserProfile, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new GuardrailError('INVALID_QUANTITY', 'Quantity must be an integer between 0 and 50.');
  }
  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, dishId);
    return viewCart(user);
  }
  const existing = db
    .prepare('SELECT id FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dishId) as { id: string } | undefined;
  if (!existing) {
    return addToCart(user, dishId, quantity, false).cart;
  }
  db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(quantity, existing.id);
  return viewCart(user);
}

export function clearCart(userId: string) {
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
}

function computeCartHash(rows: CartItemRow[], address: string): string {
  const payload = JSON.stringify({
    address,
    items: rows.map((r) => ({ dish_id: r.dish_id, quantity: r.quantity, price: r.dish_price })),
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24);
}

export function previewOrder(user: UserProfile, deliveryAddressOverride?: string) {
  const rows = getCartRows(user.id);
  if (rows.length === 0) {
    throw new GuardrailError('EMPTY_CART', 'Your cart is empty. Add at least one dish before previewing an order.');
  }

  // Re-validate every item in cart against current guardrails & restaurant open status
  for (const row of rows) {
    const dish = getDishById(row.dish_id);
    const rest = getRestaurantById(row.restaurant_id);
    if (!dish || !rest) {
      throw new GuardrailError('NOT_FOUND', 'Cart contains an unavailable item.');
    }
    assertDishSafeForUser(dish, rest, user);
  }

  const deliveryAddress = deliveryAddressOverride?.trim() || user.address;
  const cart = viewCart(user);
  const cartHash = computeCartHash(rows, deliveryAddress);
  const confirmationId = `CONF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
  const requiresHighValue = cart.total > HIGH_VALUE_THRESHOLD_INR;

  db.prepare(`
    INSERT INTO order_confirmations (
      id, user_id, cart_hash, total, item_count, requires_high_value_confirm, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    confirmationId,
    user.id,
    cartHash,
    cart.total,
    cart.item_count,
    requiresHighValue ? 1 : 0,
    expiresAt.toISOString(),
    now.toISOString(),
  );

  const warnings: string[] = [];
  if (requiresHighValue) {
    warnings.push(
      `High-value order: Total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation is required before placing.`,
    );
  } else if (cart.total > user.budget) {
    warnings.push(`Total ₹${cart.total} exceeds your default budget of ₹${user.budget}.`);
  }

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: cart.restaurant,
    items: cart.items,
    item_count: cart.item_count,
    total: cart.total,
    eta_minutes: cart.eta_minutes,
    delivery_address: deliveryAddress,
    requires_high_value_confirm: requiresHighValue,
    warnings,
  };
}

function mapOrderRow(row: {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: string;
  items_json: string;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
}): OrderRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    status: row.status as OrderStatus,
    items: JSON.parse(row.items_json),
    total: row.total,
    eta_minutes: row.eta_minutes,
    delivery_address: row.delivery_address,
    confirmation_id: row.confirmation_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function startOrderSimulator(orderId: string, userId: string): void {
  const existing = activeTimers.get(orderId);
  if (existing) {
    existing.forEach(clearTimeout);
  }

  const stages: Array<{ status: OrderStatus; delayMs: number }> = [
    { status: 'ACCEPTED', delayMs: 4000 },
    { status: 'PREPARING', delayMs: 9000 },
    { status: 'OUT_FOR_DELIVERY', delayMs: 15000 },
    { status: 'DELIVERED', delayMs: 22000 },
  ];

  const timers: NodeJS.Timeout[] = [];
  for (const stage of stages) {
    const t = setTimeout(() => {
      const current = db.prepare('SELECT status FROM orders WHERE id = ?').get(orderId) as
        | { status: OrderStatus }
        | undefined;
      if (!current || current.status === 'CANCELLED' || current.status === 'DELIVERED') return;
      const now = new Date().toISOString();
      db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(stage.status, now, orderId);
      const updated = getOrderByIdInternal(orderId, userId);
      if (updated) {
        orderEvents.emit(`order:${orderId}`, updated);
        orderEvents.emit(`user:${userId}`, updated);
      }
    }, stage.delayMs);
    t.unref?.();
    timers.push(t);
  }
  activeTimers.set(orderId, timers);
}

export function placeOrder(
  user: UserProfile,
  confirmationId: string,
  options: { confirm_high_value?: boolean; delivery_address?: string } = {},
): OrderRecord {
  if (!confirmationId || !confirmationId.trim()) {
    throw new GuardrailError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id obtained from preview_order.',
    );
  }

  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE id = ? AND user_id = ?')
    .get(confirmationId.trim(), user.id) as
    | {
        id: string;
        user_id: string;
        cart_hash: string;
        total: number;
        item_count: number;
        requires_high_value_confirm: number;
        expires_at: string;
        used_at: string | null;
      }
    | undefined;

  if (!conf) {
    throw new GuardrailError(
      'INVALID_CONFIRMATION',
      `Confirmation ID "${confirmationId}" is invalid or does not belong to the authenticated user.`,
    );
  }
  if (conf.used_at) {
    throw new GuardrailError('CONFIRMATION_USED', 'This confirmation ID has already been used.');
  }
  if (new Date(conf.expires_at).getTime() <= Date.now()) {
    throw new GuardrailError(
      'CONFIRMATION_EXPIRED',
      'Confirmation ID has expired. Please call preview_order again.',
    );
  }

  const rows = getCartRows(user.id);
  if (rows.length === 0) {
    throw new GuardrailError('EMPTY_CART', 'Cart is empty.');
  }

  const deliveryAddress = options.delivery_address?.trim() || user.address;
  const currentHash = computeCartHash(rows, deliveryAddress);
  if (currentHash !== conf.cart_hash) {
    throw new GuardrailError(
      'CART_CHANGED',
      'Your cart or delivery address changed after preview_order. Please call preview_order again for a fresh confirmation ID.',
    );
  }

  for (const row of rows) {
    const dish = getDishById(row.dish_id);
    const rest = getRestaurantById(row.restaurant_id);
    if (!dish || !rest) throw new GuardrailError('NOT_FOUND', 'Item no longer available.');
    assertDishSafeForUser(dish, rest, user);
  }

  const cart = viewCart(user);
  if (cart.total > HIGH_VALUE_THRESHOLD_INR && !options.confirm_high_value) {
    throw new GuardrailError(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for explicit high-value confirmation and call place_order with confirm_high_value: true.`,
      { total: cart.total, threshold: HIGH_VALUE_THRESHOLD_INR },
    );
  }

  const orderId = `ORD-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const items = cart.items.map((i) => ({
    dish_id: i.dish_id,
    name: i.name,
    quantity: i.quantity,
    unit_price: i.unit_price,
    subtotal: i.subtotal,
  }));

  db.exec('BEGIN;');
  try {
    db.prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ?').run(now, conf.id);
    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, status, items_json,
        total, eta_minutes, delivery_address, confirmation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant!.id,
      cart.restaurant!.name,
      JSON.stringify(items),
      cart.total,
      cart.eta_minutes,
      deliveryAddress,
      conf.id,
      now,
      now,
    );
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const order = getOrderByIdInternal(orderId, user.id)!;
  orderEvents.emit(`user:${user.id}`, order);
  startOrderSimulator(orderId, user.id);
  return order;
}

function getOrderByIdInternal(orderId: string, userId: string): OrderRecord | null {
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, userId) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        restaurant_name: string;
        status: string;
        items_json: string;
        total: number;
        eta_minutes: number;
        delivery_address: string;
        confirmation_id: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapOrderRow(row) : null;
}

export function trackOrder(user: UserProfile, orderId?: string) {
  let order: OrderRecord | null = null;
  if (orderId) {
    order = getOrderByIdInternal(orderId, user.id);
  } else {
    const latest = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(user.id) as Parameters<typeof mapOrderRow>[0] | undefined;
    order = latest ? mapOrderRow(latest) : null;
  }
  if (!order) {
    throw new GuardrailError('NOT_FOUND', orderId ? `Order "${orderId}" not found.` : 'You have no orders yet.');
  }
  return order;
}

export function listOrders(userId: string): OrderRecord[] {
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(userId) as Array<Parameters<typeof mapOrderRow>[0]>;
  return rows.map(mapOrderRow);
}

export function cancelOrder(user: UserProfile, orderId: string, reason?: string): OrderRecord {
  const order = getOrderByIdInternal(orderId, user.id);
  if (!order) {
    throw new GuardrailError('NOT_FOUND', `Order "${orderId}" not found.`);
  }
  if (order.status === 'CANCELLED') {
    return order;
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new GuardrailError(
      'CANNOT_CANCEL',
      `Order "${orderId}" is already ${order.status} and can no longer be cancelled.`,
    );
  }

  const timers = activeTimers.get(orderId);
  if (timers) {
    timers.forEach(clearTimeout);
    activeTimers.delete(orderId);
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, cancel_reason = ?, updated_at = ? WHERE id = ?').run(
    'CANCELLED',
    reason || 'Cancelled by user',
    now,
    orderId,
  );

  const updated = getOrderByIdInternal(orderId, user.id)!;
  orderEvents.emit(`order:${orderId}`, updated);
  orderEvents.emit(`user:${user.id}`, updated);
  return updated;
}

/**
 * G2: Preference memory derived from past orders for personalized suggestions.
 */
export function getUserOrderMemory(userId: string) {
  const orders = listOrders(userId).filter((o) => o.status !== 'CANCELLED');
  if (orders.length === 0) return { past_order_count: 0, usual_restaurant: null, usual_dishes: [] };

  const restCounts = new Map<string, { id: string; name: string; count: number }>();
  const dishCounts = new Map<string, { dish_id: string; name: string; count: number }>();

  for (const o of orders) {
    const r = restCounts.get(o.restaurant_id) || { id: o.restaurant_id, name: o.restaurant_name, count: 0 };
    r.count += 1;
    restCounts.set(o.restaurant_id, r);
    for (const item of o.items) {
      const d = dishCounts.get(item.dish_id) || { dish_id: item.dish_id, name: item.name, count: 0 };
      d.count += item.quantity;
      dishCounts.set(item.dish_id, d);
    }
  }

  const usualRest = [...restCounts.values()].sort((a, b) => b.count - a.count)[0] || null;
  const usualDishes = [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3);

  return {
    past_order_count: orders.length,
    usual_restaurant: usualRest,
    usual_dishes: usualDishes,
  };
}
