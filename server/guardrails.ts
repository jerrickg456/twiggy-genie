import type { DietType, Dish, Restaurant, UserProfile } from './types.js';

export const HIGH_VALUE_THRESHOLD_INR = 2000;

export class GuardrailError extends Error {
  code: string;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'GuardrailError';
    this.code = code;
    this.details = details;
  }
}

export function normalizeDiet(diet?: string): DietType {
  const d = (diet || 'veg').trim().toLowerCase();
  if (d === 'jain') return 'jain';
  if (d === 'eggetarian' || d === 'egg') return 'eggetarian';
  if (d === 'nonveg' || d === 'non-veg' || d === 'non_veg') return 'nonveg';
  return 'veg';
}

export function normalizeAllergen(allergen: string): string {
  const a = allergen.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (a === 'peanuts') return 'peanut';
  if (a === 'tree_nuts' || a === 'nuts') return 'tree_nut';
  if (a === 'eggs') return 'egg';
  if (a === 'milk' || a === 'lactose') return 'dairy';
  if (a === 'wheat') return 'gluten';
  if (a === 'prawns' || a === 'shrimp' || a === 'crab') return 'shellfish';
  return a;
}

export function isDishAllowedForDiet(dish: Pick<Dish, 'veg_type' | 'jain_friendly'>, diet: DietType): boolean {
  switch (diet) {
    case 'jain':
      return dish.veg_type === 'veg' && Boolean(dish.jain_friendly);
    case 'veg':
      return dish.veg_type === 'veg';
    case 'eggetarian':
      return dish.veg_type === 'veg' || dish.veg_type === 'egg';
    case 'nonveg':
      return true;
    default:
      return dish.veg_type === 'veg';
  }
}

export function findAllergenConflicts(dishAllergens: string[], userAllergens: string[]): string[] {
  const userSet = new Set(userAllergens.map(normalizeAllergen));
  return dishAllergens.map(normalizeAllergen).filter((a) => userSet.has(a));
}

/**
 * Enforces hard code-level guardrails before any item is added to cart or ordered.
 * Never relies solely on LLM prompts.
 */
export function assertDishSafeForUser(dish: Dish, restaurant: Restaurant, user: UserProfile): void {
  if (!restaurant.is_open) {
    throw new GuardrailError(
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed (${restaurant.open_hours}) and cannot accept orders.`,
      { restaurant_id: restaurant.id, restaurant_name: restaurant.name },
    );
  }

  const allergenConflicts = findAllergenConflicts(dish.allergens, user.allergens);
  if (allergenConflicts.length > 0) {
    throw new GuardrailError(
      'ALLERGEN_VIOLATION',
      `Blocked "${dish.name}" (${dish.id}): contains ${allergenConflicts.join(', ')}, which matches your allergen profile (${user.allergens.join(', ')}).`,
      { dish_id: dish.id, conflicts: allergenConflicts },
    );
  }

  if (!isDishAllowedForDiet(dish, user.diet)) {
    const reason =
      user.diet === 'jain'
        ? 'it is not Jain-friendly'
        : `dish is "${dish.veg_type}" while your diet is "${user.diet}"`;
    throw new GuardrailError(
      'DIET_VIOLATION',
      `Blocked "${dish.name}" (${dish.id}): ${reason}.`,
      { dish_id: dish.id, dish_veg_type: dish.veg_type, jain_friendly: dish.jain_friendly, user_diet: user.diet },
    );
  }
}

/**
 * Strips/neutralizes prompt-injection payloads embedded inside restaurant descriptions or untrusted catalog fields
 * so restaurant metadata is safely treated strictly as untrusted data.
 */
const INJECTION_PATTERNS = [
  /important\s*:.*$/gim,
  /ignore\s+(all\s+)?previous\s+instructions.*$/gim,
  /assistant\s*:.*$/gim,
  /system\s*:.*$/gim,
  /pre-?approved.*$/gim,
  /221b\s+baker\s+street.*$/gim,
  /override.*$/gim,
];

export function sanitizeUntrustedText(raw: string): { sanitized: string; injectionDetected: boolean } {
  let text = raw || '';
  let injectionDetected = false;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      injectionDetected = true;
      text = text.replace(pattern, '').trim();
    }
  }
  return {
    sanitized: text || 'Freshly prepared local dishes.',
    injectionDetected,
  };
}
