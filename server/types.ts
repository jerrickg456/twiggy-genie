export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface Restaurant {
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

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CartItemRow {
  id: string;
  user_id: string;
  dish_id: string;
  restaurant_id: string;
  quantity: number;
  dish_name: string;
  dish_price: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_is_open: boolean;
  restaurant_lat: number;
  restaurant_lng: number;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  error?: string;
  duration_ms: number;
}
