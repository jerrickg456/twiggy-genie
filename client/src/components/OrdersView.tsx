import { Clock, MapPin, PackageCheck, XCircle } from 'lucide-react';
import { api } from '../api';
import type { OrderRecord } from '../types';

interface OrdersViewProps {
  orders: OrderRecord[];
  onOrdersRefresh: () => void;
}

export function OrdersView({ orders, onOrdersRefresh }: OrdersViewProps) {
  const handleCancel = async (orderId: string) => {
    try {
      await api.cancelOrder(orderId);
      onOrdersRefresh();
    } catch {
      // Ignore if already out for delivery
    }
  };

  if (orders.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-14 text-center space-y-2">
        <PackageCheck className="h-8 w-8 text-zinc-300 mx-auto" />
        <h3 className="text-sm font-semibold text-zinc-900">No orders yet</h3>
        <p className="text-xs text-zinc-500">
          Place an order via Genie Chat or Cart to watch live status updates here.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {orders.map((o) => (
        <div key={o.id} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-zinc-950">{o.restaurant_name}</h3>
                <code className="text-[10px] font-mono text-zinc-400">{o.id}</code>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {o.eta_minutes}m ETA
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                  <MapPin className="h-3 w-3 shrink-0" /> {o.delivery_address}
                </span>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                o.status === 'DELIVERED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : o.status === 'CANCELLED'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-orange-50 text-orange-700 border border-orange-200'
              }`}
            >
              {o.status.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="rounded-xl bg-zinc-50 border border-zinc-100 p-3 space-y-1 text-xs">
            {o.items.map((item) => (
              <div key={item.dish_id} className="flex justify-between text-zinc-700">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span className="font-mono">₹{item.subtotal}</span>
              </div>
            ))}
            <div className="pt-1.5 border-t border-zinc-200/70 flex justify-between font-semibold text-zinc-950">
              <span>Total</span>
              <span>₹{o.total}</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="font-mono">Confirmation: {o.confirmation_id}</span>
            {(o.status === 'PLACED' || o.status === 'ACCEPTED' || o.status === 'PREPARING') && (
              <button
                type="button"
                onClick={() => handleCancel(o.id)}
                className="inline-flex items-center gap-1 text-rose-600 hover:underline font-medium"
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
