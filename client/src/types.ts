export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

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
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  safe_dish_count: number;
  matching_dishes: Array<{
    id: string;
    name: string;
    price: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    spice_level: number;
    prep_minutes: number;
    eta_minutes: number;
    rating: number;
  }>;
}

export interface MenuDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
}

export interface CartState {
  restaurant: { id: string; name: string; city: string; is_open: boolean } | null;
  items: CartItem[];
  item_count: number;
  total: number;
  eta_minutes: number;
  exceeds_budget: boolean;
  user_budget: number;
  requires_high_value_confirm: boolean;
  delivery_address: string;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string; city: string; is_open: boolean };
  items: CartItem[];
  item_count: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  warnings: string[];
}

export interface OrderRecord {
  id: string;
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceItem[];
  model?: string;
  latency_ms?: number;
  usage?: { total_tokens: number };
  created_at?: string;
  streaming?: boolean;
}

export interface GroupOrder {
  code: string;
  city: string;
  status: string;
  restaurant: { id: string; name: string; cuisine: string } | null;
  items: Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
    veg_type: string;
  }>;
  total: number;
}
