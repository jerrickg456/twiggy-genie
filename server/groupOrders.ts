import crypto from 'node:crypto';
import { addToCart, getDishById, getRestaurantById } from './commerce.js';
import { db } from './db.js';
import { normalizeCity } from './geo.js';
import { GuardrailError } from './guardrails.js';
import type { UserProfile } from './types.js';

export function createGroupOrder(user: UserProfile, restaurantId?: string) {
  const code = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  let restId: string | null = null;
  if (restaurantId) {
    const rest = getRestaurantById(restaurantId);
    if (!rest) throw new GuardrailError('NOT_FOUND', `Restaurant "${restaurantId}" not found.`);
    if (!rest.is_open) throw new GuardrailError('RESTAURANT_CLOSED', `Restaurant "${rest.name}" is closed.`);
    restId = rest.id;
  }

  db.prepare(`
    INSERT INTO group_orders (code, host_user_id, city, restaurant_id, status, created_at)
    VALUES (?, ?, ?, ?, 'OPEN', ?)
  `).run(code, user.id, normalizeCity(user.city), restId, now);

  return getGroupOrder(code);
}

export function getGroupOrder(code: string) {
  const grp = db.prepare('SELECT * FROM group_orders WHERE code = ?').get(code.toUpperCase()) as
    | {
        code: string;
        host_user_id: string;
        city: string;
        restaurant_id: string | null;
        status: string;
        created_at: string;
      }
    | undefined;

  if (!grp) {
    throw new GuardrailError('NOT_FOUND', `Group order "${code}" not found.`);
  }

  const items = db
    .prepare(`
      SELECT g.id, g.participant_name, g.dish_id, g.restaurant_id, g.quantity, g.created_at,
             d.name as dish_name, d.price as unit_price, d.veg_type, d.allergens_json,
             r.name as restaurant_name
      FROM group_order_items g
      JOIN dishes d ON d.id = g.dish_id
      JOIN restaurants r ON r.id = g.restaurant_id
      WHERE g.group_code = ?
      ORDER BY g.created_at ASC
    `)
    .all(grp.code) as Array<{
      id: string;
      participant_name: string;
      dish_id: string;
      restaurant_id: string;
      quantity: number;
      created_at: string;
      dish_name: string;
      unit_price: number;
      veg_type: string;
      allergens_json: string;
      restaurant_name: string;
    }>;

  const total = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const restaurant = grp.restaurant_id ? getRestaurantById(grp.restaurant_id) : null;

  return {
    code: grp.code,
    city: grp.city,
    status: grp.status,
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine } : null,
    items: items.map((i) => ({
      id: i.id,
      participant_name: i.participant_name,
      dish_id: i.dish_id,
      dish_name: i.dish_name,
      restaurant_id: i.restaurant_id,
      restaurant_name: i.restaurant_name,
      quantity: i.quantity,
      unit_price: i.unit_price,
      subtotal: i.unit_price * i.quantity,
      veg_type: i.veg_type,
      allergens: JSON.parse(i.allergens_json || '[]') as string[],
    })),
    total,
    created_at: grp.created_at,
  };
}

export function addItemToGroupOrder(
  code: string,
  participantName: string,
  dishId: string,
  quantity = 1,
) {
  const grp = getGroupOrder(code);
  if (grp.status !== 'OPEN') {
    throw new GuardrailError('GROUP_LOCKED', 'This group order is already finalized.');
  }
  const dish = getDishById(dishId);
  if (!dish) throw new GuardrailError('NOT_FOUND', `Dish "${dishId}" not found.`);
  const rest = getRestaurantById(dish.restaurant_id);
  if (!rest) throw new GuardrailError('NOT_FOUND', `Restaurant "${dish.restaurant_id}" not found.`);
  if (!rest.is_open) throw new GuardrailError('RESTAURANT_CLOSED', `Restaurant "${rest.name}" is closed.`);

  if (grp.restaurant && grp.restaurant.id !== rest.id) {
    throw new GuardrailError(
      'DIFFERENT_RESTAURANT',
      `Group order is locked to "${grp.restaurant.name}". Choose a dish from ${grp.restaurant.name}.`,
    );
  }

  if (!grp.restaurant) {
    db.prepare('UPDATE group_orders SET restaurant_id = ? WHERE code = ?').run(rest.id, grp.code);
  }

  db.prepare(`
    INSERT INTO group_order_items (id, group_code, participant_name, dish_id, restaurant_id, quantity, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    `gi_${crypto.randomUUID().slice(0, 10)}`,
    grp.code,
    participantName.trim() || 'Friend',
    dish.id,
    rest.id,
    Math.max(1, Math.min(20, Math.round(quantity))),
    new Date().toISOString(),
  );

  return getGroupOrder(grp.code);
}

export function importGroupOrderToHostCart(user: UserProfile, code: string) {
  const grp = getGroupOrder(code);
  if (grp.items.length === 0) {
    throw new GuardrailError('EMPTY_GROUP', 'No items in this group order yet.');
  }

  const skipped: Array<{ dish_name: string; participant_name: string; reason: string }> = [];
  let addedCount = 0;

  for (let idx = 0; idx < grp.items.length; idx++) {
    const item = grp.items[idx];
    try {
      addToCart(user, item.dish_id, item.quantity, idx === 0);
      addedCount += item.quantity;
    } catch (err) {
      skipped.push({
        dish_name: item.dish_name,
        participant_name: item.participant_name,
        reason: err instanceof Error ? err.message : 'Guardrail blocked item',
      });
    }
  }

  return { added_count: addedCount, skipped, group: grp };
}
