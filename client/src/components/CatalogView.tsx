import { useEffect, useState } from 'react';
import { Flame, Plus, Search, ShieldAlert, Star } from 'lucide-react';
import { api } from '../api';
import { getDishImage, getRestaurantImage } from '../dishImages';
import type { CartState, MenuDish, RestaurantSummary, UserProfile } from '../types';
import { VegBadge } from './VegBadge';
import AnimatedList from './reactbits/AnimatedList';

interface CatalogViewProps {
  user: UserProfile;
  onCartChanged: (cart: CartState) => void;
}

const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

export function CatalogView({ user, onCartChanged }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selected, setSelected] = useState<RestaurantSummary | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  const selectRestaurant = async (rest: RestaurantSummary) => {
    setSelected(rest);
    setNotice('');
    try {
      const res = await api.getMenu(rest.id, true);
      setMenu(res.dishes);
    } catch {
      setMenu([]);
    }
  };

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({
        city: user.city,
        query: query || undefined,
        cuisine: cuisine || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        max_eta_minutes: maxEta ? Number(maxEta) : undefined,
        open_only: openOnly,
        limit: 30,
      });
      setRestaurants(res.restaurants);
      if (res.restaurants.length > 0) {
        selectRestaurant(res.restaurants[0]);
      } else {
        setSelected(null);
        setMenu([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [user.city, cuisine, openOnly]);

  const handleAdd = async (dish: MenuDish) => {
    setNotice('');
    try {
      const res = await api.addToCart(dish.id, 1, false);
      onCartChanged(res.cart);
      setNotice(`Added "${dish.name}" to cart.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cannot add item';
      if (msg.includes('replace_cart')) {
        if (window.confirm(`${msg}\n\nReplace your current cart with items from ${selected?.name}?`)) {
          const res = await api.addToCart(dish.id, 1, true);
          onCartChanged(res.cart);
          setNotice(`Cart replaced with "${dish.name}".`);
        }
      } else {
        setNotice(msg);
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder={`Search in ${user.city}...`}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50/50 pl-9 pr-3 py-1.5 text-sm outline-none focus:bg-white focus:border-orange-500"
          />
        </div>
        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 outline-none"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>{c || 'All Cuisines'}</option>
          ))}
        </select>
        <input
          type="number"
          placeholder="Max ₹"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-24 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs outline-none"
        />
        <input
          type="number"
          placeholder="Max ETA (m)"
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          className="w-28 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs outline-none"
        />
        <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 px-1 cursor-pointer">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) => setOpenOnly(e.target.checked)}
            className="accent-orange-600"
          />
          Open only
        </label>
        <button
          type="button"
          onClick={loadRestaurants}
          className="rounded-lg bg-[#FF5200] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E04800]"
        >
          Apply
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-700 shadow-2xs">
          {notice}
        </div>
      )}

      {/* Split catalog */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs">
          <div className="flex items-center justify-between px-2 pb-2">
            <span className="text-xs font-semibold text-zinc-900">
              Restaurants in {user.city} ({restaurants.length})
            </span>
            {loading && <span className="text-[11px] text-zinc-400">Loading...</span>}
          </div>

          {restaurants.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">No restaurants match those filters.</div>
          ) : (
            <AnimatedList
              items={restaurants.map((r) => ({
                id: r.id,
                title: r.name,
                description: `${r.cuisine} · ${r.estimated_eta_minutes} min (${r.distance_km} km)`,
                meta: r.is_open ? `★ ${r.rating}` : 'CLOSED',
              }))}
              onItemSelect={(_, index) => selectRestaurant(restaurants[index])}
              theme="light"
              accentColor="#FF5200"
              frame={false}
              showGradients={false}
              maxHeight={520}
              gap={6}
              renderItem={(_, index, isSelected) => {
                const r = restaurants[index];
                return (
                  <div
                    className={`rounded-xl border p-2.5 transition cursor-pointer flex items-center gap-3 ${
                      isSelected || selected?.id === r.id
                        ? 'border-[#FF5200] bg-[#FFF2EB]/60'
                        : 'border-zinc-200/80 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <img
                      src={getRestaurantImage(r.cuisine)}
                      alt={r.cuisine}
                      className="h-12 w-12 rounded-lg object-cover border border-zinc-200/70 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-zinc-950 truncate">{r.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                            r.is_open ? 'bg-[#1BA672]/15 text-[#1BA672]' : 'bg-zinc-100 text-zinc-500'
                          }`}
                        >
                          {r.is_open ? `★ ${r.rating}` : 'Closed'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500">
                        <span className="whitespace-nowrap">{r.cuisine}</span>
                        <span>·</span>
                        <span className="whitespace-nowrap">{r.estimated_eta_minutes} min</span>
                        <span>·</span>
                        <span className="whitespace-nowrap">{r.safe_dish_count} safe dishes</span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs max-h-[590px] overflow-y-auto">
          {!selected ? (
            <div className="py-20 text-center text-xs text-zinc-400">Select a restaurant to view its menu.</div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-zinc-100 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-zinc-950">{selected.name}</h3>
                    <code className="text-[10px] font-mono text-zinc-400">{selected.id}</code>
                  </div>
                  <p className="text-xs text-zinc-500 mt-0.5">{selected.description}</p>
                </div>
                <div className="text-right text-xs shrink-0">
                  <div className="inline-flex items-center gap-1 font-medium text-zinc-900">
                    <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" /> {selected.rating}
                  </div>
                  <div className="text-[11px] text-zinc-400">{selected.open_hours}</div>
                </div>
              </div>

              {!selected.is_open && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
                  This restaurant is currently closed and cannot accept orders.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {menu.map((dish) => (
                  <div
                    key={dish.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition ${
                      dish.safe_for_user
                        ? 'border-zinc-200 bg-white hover:border-[#FF5200]/40 hover:shadow-xs'
                        : 'border-rose-100 bg-rose-50/30 opacity-85'
                    }`}
                  >
                    <div className="relative h-32 w-full bg-zinc-100 overflow-hidden">
                      <img
                        src={getDishImage(dish.name)}
                        alt={dish.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 hover:scale-105"
                      />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <VegBadge type={dish.veg_type} />
                        {dish.jain_friendly && (
                          <span className="rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#1BA672] shadow-2xs">
                            Jain
                          </span>
                        )}
                      </div>
                      <span className="absolute bottom-2 right-2 rounded-full bg-[#1C1C1C]/85 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                        {dish.eta_minutes}m
                      </span>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1C1C1C] leading-snug">{dish.name}</span>
                          <span className="text-xs font-bold text-[#FF5200] shrink-0 tabular-nums">₹{dish.price}</span>
                        </div>

                        <div className="mt-1.5 flex items-center gap-2 text-[10px] text-zinc-500">
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-[#FC8019]" /> Spice {dish.spice_level}/5
                          </span>
                          <span>·</span>
                          <span>★ {dish.rating}</span>
                        </div>

                        {!dish.safe_for_user && (
                          <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-medium text-rose-700">
                            <ShieldAlert className="h-3 w-3 shrink-0" />
                            {dish.blocked_reasons.join(' · ')}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!selected.is_open}
                        onClick={() => handleAdd(dish)}
                        className={`w-full inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition ${
                          dish.safe_for_user
                            ? 'border border-[#FF5200]/25 bg-[#FFF2EB]/50 text-[#1C1C1C] hover:bg-[#FF5200] hover:text-white hover:border-[#FF5200]'
                            : 'border border-rose-200 bg-white text-rose-600 hover:bg-rose-50'
                        } disabled:opacity-40`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {dish.safe_for_user ? 'Add to cart' : 'Test Block'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
