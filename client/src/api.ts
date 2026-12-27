import type {
  CartState,
  ChatMessage,
  GroupOrder,
  MenuDish,
  OrderPreview,
  OrderRecord,
  RestaurantSummary,
  ToolTraceItem,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_token';
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () =>
    apiFetch<{
      ok: boolean;
      models: string[];
      pool_status: Array<{
        model: string;
        available: boolean;
        cooldown_seconds: number;
        remaining_tokens: number | null;
        remaining_requests: number | null;
      }>;
    }>('/api/health'),
  login: (email: string, password: string) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    budget: number;
  }) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () =>
    apiFetch<{
      user: UserProfile;
      memory: {
        past_order_count: number;
        usual_restaurant: { id: string; name: string } | null;
        usual_dishes: Array<{ name: string }>;
      };
    }>('/api/auth/me'),
  updateProfile: (updates: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
  createEvalToken: (profile: { diet: string; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),
  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ restaurants: RestaurantSummary[]; total_matches: number }>(
      `/api/restaurants?${qs.toString()}`,
    );
  },
  getMenu: (restaurantId: string, includeUnsafe = true) =>
    apiFetch<{ restaurant: RestaurantSummary; dishes: MenuDish[] }>(
      `/api/restaurants/${restaurantId}/menu?include_unsafe=${includeUnsafe}`,
    ),
  getCart: () => apiFetch<CartState>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    apiFetch<{ cart: CartState }>('/api/cart', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),
  setCartQty: (dishId: string, quantity: number) =>
    apiFetch<CartState>(`/api/cart/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => apiFetch<CartState>('/api/cart', { method: 'DELETE' }),
  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST', body: '{}' }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<{ order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
  listOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
  cancelOrder: (orderId: string) =>
    apiFetch<{ order: OrderRecord }>(`/api/orders/${orderId}/cancel`, { method: 'POST', body: '{}' }),
  getHistory: (sessionId = 'default') =>
    apiFetch<{ messages: ChatMessage[] }>(`/api/agent/history?session_id=${encodeURIComponent(sessionId)}`),
  clearHistory: (sessionId = 'default') =>
    apiFetch<{ ok: boolean }>(`/api/agent/history?session_id=${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),
  transcribeAudio: (audio_base64: string, mime_type: string) =>
    apiFetch<{ text: string }>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio_base64, mime_type }),
    }),
  createGroupOrder: (restaurant_id?: string) =>
    apiFetch<{ group: GroupOrder }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id }),
    }),
  getGroupOrder: (code: string) => apiFetch<{ group: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}`),
  addGroupItem: (code: string, participant_name: string, dish_id: string, quantity = 1) =>
    apiFetch<{ group: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify({ participant_name, dish_id, quantity }),
    }),
  importGroupOrder: (code: string) =>
    apiFetch<{ added_count: number; skipped: Array<{ dish_name: string; reason: string }>; cart: CartState }>(
      `/api/group-orders/${encodeURIComponent(code)}/import`,
      { method: 'POST', body: '{}' },
    ),
};

export async function streamGenieChat(
  message: string,
  options: {
    sessionId?: string;
    onToolStart: (tool: { id: string; name: string; args: Record<string, unknown> }) => void;
    onToolEnd: (tool: ToolTraceItem) => void;
    onTextDelta: (chunk: string) => void;
    onDone: (payload: {
      reply: string;
      tool_calls: ToolTraceItem[];
      model: string;
      latency_ms: number;
      usage: { total_tokens: number };
      cart: CartState;
    }) => void;
    onError: (msg: string) => void;
  },
) {
  const token = getStoredToken();
  const resp = await fetch(`${API_BASE}/api/agent/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      message,
      session_id: options.sessionId || 'default',
      stream: true,
    }),
  });

  if (!resp.ok || !resp.body) {
    const err = await resp.json().catch(() => ({}));
    options.onError(err.message || `Chat failed (${resp.status})`);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      const lines = part.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr);
      if (event === 'tool_start') options.onToolStart(parsed);
      else if (event === 'tool_end') options.onToolEnd(parsed);
      else if (event === 'text_delta') options.onTextDelta(parsed.chunk || '');
      else if (event === 'done') options.onDone(parsed);
      else if (event === 'error') options.onError(parsed.message || 'Agent error');
    }
  }
}
