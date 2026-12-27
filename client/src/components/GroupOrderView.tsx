import { useEffect, useState } from 'react';
import { Copy, Plus, Share2, ShoppingCart, Users } from 'lucide-react';
import { api } from '../api';
import { getDishImage } from '../dishImages';
import type { CartState, GroupOrder, MenuDish, RestaurantSummary, UserProfile } from '../types';
import { VegBadge } from './VegBadge';

interface GroupOrderViewProps {
  user: UserProfile;
  initialGroupCode?: string;
  onCartChanged: (cart: CartState) => void;
}

export function GroupOrderView({ user, initialGroupCode, onCartChanged }: GroupOrderViewProps) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [joinCode, setJoinCode] = useState(initialGroupCode || '');
  const [participantName, setParticipantName] = useState(user.name.split(' ')[0] || 'Friend');
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selectedRestId, setSelectedRestId] = useState('');
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api.searchRestaurants({ city: user.city, open_only: true, limit: 20 }).then((res) => {
      setRestaurants(res.restaurants);
      if (res.restaurants[0]) setSelectedRestId(res.restaurants[0].id);
    });
  }, [user.city]);

  useEffect(() => {
    if (initialGroupCode) {
      api.getGroupOrder(initialGroupCode).then((res) => setGroup(res.group)).catch(() => {});
    }
  }, [initialGroupCode]);

  useEffect(() => {
    const targetRest = group?.restaurant?.id || selectedRestId;
    if (!targetRest) return;
    api.getMenu(targetRest, true).then((res) => setDishes(res.dishes.slice(0, 12))).catch(() => {});
  }, [group?.restaurant?.id, selectedRestId]);

  const handleCreate = async () => {
    setNotice('');
    try {
      const res = await api.createGroupOrder(selectedRestId || undefined);
      setGroup(res.group);
      setJoinCode(res.group.code);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to create group order');
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    setNotice('');
    try {
      const res = await api.getGroupOrder(joinCode.trim());
      setGroup(res.group);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Group not found');
    }
  };

  const handleAddFriendItem = async (dishId: string) => {
    if (!group) return;
    setNotice('');
    try {
      const res = await api.addGroupItem(group.code, participantName, dishId, 1);
      setGroup(res.group);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to add item');
    }
  };

  const handleImportToCart = async () => {
    if (!group) return;
    setNotice('');
    try {
      const res = await api.importGroupOrder(group.code);
      onCartChanged(res.cart);
      const skipMsg =
        res.skipped.length > 0
          ? ` Skipped ${res.skipped.length} item(s) due to your diet/allergen guardrails.`
          : '';
      setNotice(`Imported ${res.added_count} item(s) into your cart.${skipMsg}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to import group order');
    }
  };

  const shareUrl = group ? `${window.location.origin}/?group=${group.code}` : '';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#FFF2EB] border border-[#FF5200]/20 flex items-center justify-center">
            <Users className="h-4 w-4 text-[#FF5200]" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Group Order (Shared Link)</h2>
            <p className="text-xs text-zinc-500">
              Share a group code with friends so everyone adds their dishes, then import into your cart with guardrails.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="GRP-XXXXXX"
            className="w-32 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-mono uppercase outline-none focus:border-orange-500"
          />
          <button
            type="button"
            onClick={handleJoin}
            className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Join
          </button>
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5200] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E04800]"
          >
            <Share2 className="h-3.5 w-3.5" /> Start Group Link
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs text-zinc-700">
          {notice}
        </div>
      )}

      {group && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">Group Code</span>
                <div className="text-lg font-mono font-semibold text-zinc-950">{group.code}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl);
                  setNotice('Copied share link to clipboard.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Link
              </button>
            </div>

            <div className="rounded-lg bg-zinc-50 border border-zinc-100 p-2.5 text-[11px] font-mono text-zinc-600 break-all">
              {shareUrl}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Adding as Friend Name</label>
              <input
                type="text"
                value={participantName}
                onChange={(e) => setParticipantName(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs outline-none focus:border-orange-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-900">
                <span>Group Items ({group.items.length})</span>
                <span>₹{group.total}</span>
              </div>
              {group.items.length === 0 ? (
                <p className="text-xs text-zinc-400 py-4 text-center border border-dashed border-zinc-200 rounded-xl">
                  No dishes added yet. Pick from the right!
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 max-h-52 overflow-y-auto">
                  {group.items.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <VegBadge type={item.veg_type} />
                        <span className="font-medium text-zinc-900">{item.dish_name}</span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
                          {item.participant_name}
                        </span>
                      </div>
                      <span className="font-mono text-zinc-700">₹{item.subtotal}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {group.items.length > 0 && (
              <button
                type="button"
                onClick={handleImportToCart}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF5200] py-2.5 text-xs font-semibold text-white hover:bg-[#E04800] transition"
              >
                <ShoppingCart className="h-3.5 w-3.5" /> Import Safe Items to My Cart
              </button>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-zinc-950">
                {group.restaurant ? `Menu: ${group.restaurant.name}` : 'Pick a Restaurant'}
              </h3>
              {!group.restaurant && (
                <select
                  value={selectedRestId}
                  onChange={(e) => setSelectedRestId(e.target.value)}
                  className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs outline-none"
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.cuisine})</option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[400px] overflow-y-auto">
              {dishes.map((d) => (
                <div key={d.id} className="rounded-xl border border-zinc-200 p-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getDishImage(d.name)}
                      alt={d.name}
                      className="h-11 w-11 rounded-lg object-cover border border-zinc-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <VegBadge type={d.veg_type} />
                        <span className="text-xs font-medium text-zinc-900 truncate">{d.name}</span>
                      </div>
                      <div className="text-[11px] text-zinc-500 pl-5">₹{d.price}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddFriendItem(d.id)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-950 hover:text-white transition"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
