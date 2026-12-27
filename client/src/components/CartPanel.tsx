import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { getDishImage } from '../dishImages';
import type { CartState, OrderPreview, OrderRecord, OrderStatus } from '../types';
import { VegBadge } from './VegBadge';
import CountUp from './reactbits/CountUp';
import SpotlightCard from './reactbits/SpotlightCard';

interface CartPanelProps {
  cart: CartState | null;
  latestOrder: OrderRecord | null;
  onCartChanged: (cart: CartState) => void;
  onOrderPlaced: (order: OrderRecord) => void;
}

const ORDER_STEPS: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function CartPanel({ cart, latestOrder, onCartChanged, onOrderPlaced }: CartPanelProps) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [error, setError] = useState('');

  const updateQty = async (dishId: string, qty: number) => {
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const updated = await api.setCartQty(dishId, qty);
      onCartChanged(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    setPreview(null);
    try {
      const updated = await api.clearCart();
      onCartChanged(updated);
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError('');
    setHighValueChecked(false);
    try {
      const p = await api.previewOrder();
      setPreview(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    if (preview.requires_high_value_confirm && !highValueChecked) {
      setError('Please check the ₹2,000+ confirmation box before placing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.placeOrder(preview.confirmation_id, highValueChecked);
      setPreview(null);
      setHighValueChecked(false);
      onOrderPlaced(res.order);
      const freshCart = await api.getCart();
      onCartChanged(freshCart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!latestOrder) return;
    setBusy(true);
    try {
      const res = await api.cancelOrder(latestOrder.id);
      onOrderPlaced(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot cancel order');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SpotlightCard
        theme="light"
        spotlightColor="rgba(255, 82, 0, 0.06)"
        spotlightSize={280}
        className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-[#FFF2EB] border border-[#FF5200]/20 flex items-center justify-center">
              <ShoppingBag className="h-4 w-4 text-[#FF5200]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-950">Live Cart</h3>
              <p className="text-[11px] text-zinc-500">
                {cart?.restaurant ? cart.restaurant.name : 'No items yet'}
              </p>
            </div>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 p-6 text-center">
            <p className="text-xs text-zinc-500">
              Ask Genie to add dishes, or pick items from the Catalog.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-zinc-100 max-h-56 overflow-y-auto pr-1">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getDishImage(item.name)}
                      alt={item.name}
                      className="h-10 w-10 rounded-lg object-cover border border-zinc-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <VegBadge type={item.veg_type} />
                        <span className="text-xs font-medium text-zinc-900 truncate">{item.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500 font-mono">
                        ₹{item.unit_price} × {item.quantity} = ₹{item.subtotal}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                      className="rounded p-1 text-zinc-600 hover:bg-white hover:text-zinc-950"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-medium text-zinc-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                      className="rounded p-1 text-zinc-600 hover:bg-white hover:text-zinc-950"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#FFF2EB]/60 border border-[#FF5200]/15 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-zinc-600">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-zinc-400" /> Estimated ETA
                </span>
                <span className="font-medium text-zinc-900">{cart.eta_minutes} mins</span>
              </div>
              <div className="flex items-center justify-between text-zinc-600">
                <span className="inline-flex items-center gap-1.5 truncate max-w-[140px]">
                  <MapPin className="h-3.5 w-3.5 text-zinc-400 shrink-0" /> Deliver to
                </span>
                <span className="truncate max-w-[150px] text-zinc-700" title={cart.delivery_address}>
                  {cart.delivery_address}
                </span>
              </div>
              <div className="pt-1.5 border-t border-zinc-200/70 flex items-center justify-between">
                <span className="font-medium text-zinc-800">Total (Free Delivery)</span>
                <span className="text-base font-semibold text-zinc-950 tabular-nums">
                  <CountUp to={cart.total} prefix="₹" duration={0.4} />
                </span>
              </div>
            </div>

            {cart.requires_high_value_confirm && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
                <span>High-value guardrail: Orders above ₹2,000 require explicit second confirmation.</span>
              </div>
            )}

            {preview ? (
              <div className="rounded-xl border border-[#FF5200]/30 bg-[#FFF2EB]/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#1C1C1C]">Order Preview Ready</span>
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#FF5200] border border-[#FF5200]/30">
                    {preview.confirmation_id}
                  </code>
                </div>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 text-[11px] text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-[#FF5200]"
                    />
                    <span>I confirm placing this ₹{preview.total} order (above ₹2,000).</span>
                  </label>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="flex-1 rounded-lg border border-zinc-200 bg-white py-2 text-xs font-medium text-[#1C1C1C] hover:bg-zinc-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePlace}
                    className="flex-1 rounded-lg bg-[#FF5200] py-2 text-xs font-semibold text-white hover:bg-[#E04800] disabled:opacity-50"
                  >
                    {busy ? 'Placing...' : 'Confirm & Place'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handlePreview}
                className="w-full rounded-xl bg-[#FF5200] py-2.5 text-xs font-semibold text-white hover:bg-[#E04800] transition disabled:opacity-50"
              >
                Preview Order (Get Confirmation ID)
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </SpotlightCard>

      {latestOrder && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-zinc-950">{latestOrder.restaurant_name}</span>
                <code className="text-[10px] font-mono text-zinc-500">{latestOrder.id}</code>
              </div>
              <p className="text-[11px] text-zinc-500">
                ₹{latestOrder.total} · ETA {latestOrder.eta_minutes}m
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                latestOrder.status === 'DELIVERED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : latestOrder.status === 'CANCELLED'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-orange-50 text-orange-700 border border-orange-200'
              }`}
            >
              {latestOrder.status.replace(/_/g, ' ')}
            </span>
          </div>

          {latestOrder.status !== 'CANCELLED' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-5 gap-1">
                {ORDER_STEPS.map((st, idx) => {
                  const currentIdx = ORDER_STEPS.indexOf(latestOrder.status);
                  const done = idx <= currentIdx;
                  return (
                    <div
                      key={st}
                      className={`h-1.5 rounded-full transition-all duration-500 ${
                        done ? 'bg-[#FF5200]' : 'bg-zinc-200'
                      }`}
                      title={st}
                    />
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Placed</span>
                <span>Preparing</span>
                <span>Delivered</span>
              </div>
            </div>
          )}

          {(latestOrder.status === 'PLACED' || latestOrder.status === 'ACCEPTED' || latestOrder.status === 'PREPARING') && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelOrder}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition"
            >
              <XCircle className="h-3.5 w-3.5" /> Cancel Order
            </button>
          )}
          {latestOrder.status === 'DELIVERED' && (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Delivered to {latestOrder.delivery_address}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
