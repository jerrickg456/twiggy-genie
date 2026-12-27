import { useCallback, useEffect, useState } from 'react';
import {
  LogOut,
  MessageSquare,
  Package,
  Server,
  SlidersHorizontal,
  Store,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { API_BASE, api, getStoredToken, setStoredToken } from './api';
import { AuthScreen } from './components/AuthScreen';
import { CartPanel } from './components/CartPanel';
import { CatalogView } from './components/CatalogView';
import { GenieChat } from './components/GenieChat';
import { GroupOrderView } from './components/GroupOrderView';
import { McpInspectorView } from './components/McpInspectorView';
import { OrdersView } from './components/OrdersView';
import { SettingsModal } from './components/SettingsModal';
import DotGrid from './components/reactbits/DotGrid';
import ShinyText from './components/reactbits/ShinyText';
import type { CartState, OrderRecord, UserProfile } from './types';

type TabKey = 'chat' | 'catalog' | 'orders' | 'group' | 'mcp';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<TabKey>('chat');
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [usualRestaurant, setUsualRestaurant] = useState<{ id: string; name: string } | null>(null);
  const [liveOrderEvent, setLiveOrderEvent] = useState<{ id: string; status: string; restaurant_name: string } | null>(
    null,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initialGroupCode, setInitialGroupCode] = useState<string | undefined>(undefined);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [meRes, cartRes, ordersRes] = await Promise.all([
        api.me(),
        api.getCart(),
        api.listOrders(),
      ]);
      setUser(meRes.user);
      setUsualRestaurant(meRes.memory?.usual_restaurant || null);
      setCart(cartRes);
      setOrders(ordersRes.orders);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const grp = params.get('group');
    if (grp) {
      setInitialGroupCode(grp.toUpperCase());
      setTab('group');
    }

    if (getStoredToken()) {
      loadWorkspace();
    } else {
      setBooting(false);
    }
  }, [loadWorkspace]);

  // G3: Live order tracking pushed over SSE
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(`${API_BASE}/api/orders/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
        });
        setLiveOrderEvent({
          id: updated.id,
          status: updated.status,
          restaurant_name: updated.restaurant_name,
        });
      } catch {
        // Ignore malformed SSE event
      }
    });

    return () => es.close();
  }, [user?.id]);

  const refreshOrders = async () => {
    try {
      const res = await api.listOrders();
      setOrders(res.orders);
    } catch {
      // Ignore
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center text-xs text-zinc-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(u, starterPrompt) => {
          setUser(u);
          if (starterPrompt) setPendingPrompt(starterPrompt);
          loadWorkspace();
        }}
      />
    );
  }

  const activeOrderCount = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
  const navItems: Array<{ key: TabKey; label: string; icon: typeof MessageSquare; badge?: number }> = [
    { key: 'chat', label: 'Genie Chat', icon: MessageSquare },
    { key: 'catalog', label: 'Catalog', icon: Store },
    { key: 'orders', label: 'Orders', icon: Package, badge: activeOrderCount || undefined },
    { key: 'group', label: 'Group Order', icon: Users },
    { key: 'mcp', label: 'MCP & API', icon: Server },
  ];

  return (
    <div className="relative min-h-screen bg-[#FAFAFA] text-zinc-950">
      <div className="pointer-events-none fixed inset-0 z-0 opacity-35">
        <DotGrid
          dotSize={2.5}
          gap={28}
          baseColor="#E4E4E7"
          activeColor="#FF5200"
          proximity={120}
          opacity={0.55}
          mouseInteraction
        />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-[#FF5200] text-white flex items-center justify-center shadow-2xs">
              <UtensilsCrossed className="h-4 w-4 text-white" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-[#1C1C1C]">Twiggy Genie</span>
              <span className="hidden sm:inline-flex items-center rounded-full border border-[#FF5200]/20 bg-[#FFF2EB] px-2 py-0.5">
                <ShinyText
                  text="MCP + Groq"
                  color="#686B78"
                  shineColor="#FF5200"
                  speed={3.5}
                  className="text-[10px] font-semibold"
                />
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 rounded-xl bg-[#FFF2EB]/70 p-1 border border-[#FF5200]/10">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active ? 'bg-[#FF5200] text-white shadow-2xs' : 'text-[#686B78] hover:text-[#1C1C1C]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                  {item.badge ? (
                    <span className="ml-0.5 rounded-full bg-[#1C1C1C] px-1.5 py-0.2 text-[10px] text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1C1C] hover:border-[#FF5200]/40 hover:bg-[#FFF2EB]/40 transition"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#FF5200]" />
              <span className="hidden sm:inline">{user.city} · {user.diet}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="md:hidden border-t border-zinc-100 px-3 py-1.5 flex gap-1 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                tab === item.key ? 'bg-[#FF5200] text-white' : 'text-[#686B78]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 py-5">
        {tab === 'chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8">
              <GenieChat
                user={user}
                usualRestaurant={usualRestaurant}
                liveOrderEvent={liveOrderEvent}
                initialPrompt={pendingPrompt}
                onInitialPromptConsumed={() => setPendingPrompt(null)}
                onCartUpdated={setCart}
                onOrderActivity={refreshOrders}
              />
            </div>
            <div className="lg:col-span-4 lg:sticky lg:top-20">
              <CartPanel
                cart={cart}
                latestOrder={orders[0] || null}
                onCartChanged={setCart}
                onOrderPlaced={(order) => {
                  setOrders((prev) => {
                    const exists = prev.some((o) => o.id === order.id);
                    return exists ? prev.map((o) => (o.id === order.id ? order : o)) : [order, ...prev];
                  });
                }}
              />
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8">
              <CatalogView user={user} onCartChanged={setCart} />
            </div>
            <div className="lg:col-span-4 lg:sticky lg:top-20">
              <CartPanel
                cart={cart}
                latestOrder={orders[0] || null}
                onCartChanged={setCart}
                onOrderPlaced={(order) => {
                  setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
                }}
              />
            </div>
          </div>
        )}

        {tab === 'orders' && <OrdersView orders={orders} onOrdersRefresh={refreshOrders} />}
        {tab === 'group' && (
          <GroupOrderView user={user} initialGroupCode={initialGroupCode} onCartChanged={setCart} />
        )}
        {tab === 'mcp' && <McpInspectorView user={user} />}
      </main>

      {settingsOpen && (
        <SettingsModal
          user={user}
          onClose={() => setSettingsOpen(false)}
          onUserUpdated={(updated) => {
            setUser(updated);
            loadWorkspace();
          }}
        />
      )}
    </div>
  );
}
