'use client';
import { useEffect, useState } from 'react';
import { Bike, Check, ChefHat, Clock, MapPin, Utensils, XCircle } from 'lucide-react';
import { API_URL, Order, apiFetch } from '@/lib/api';

const STEPS: Order['status'][] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Cooking',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const STEP_ICONS: Record<string, any> = {
  PLACED: Utensils,
  ACCEPTED: Check,
  PREPARING: ChefHat,
  OUT_FOR_DELIVERY: Bike,
  DELIVERED: MapPin,
};

export function OrderTrackerCard({
  orderId,
  token,
  initialOrder,
  onUpdated,
}: {
  orderId: string;
  token: string;
  initialOrder?: Order;
  onUpdated?: (order: Order) => void;
}) {
  const [order, setOrder] = useState<Order | null>(initialOrder ?? null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(
      `${API_URL}/api/orders/${encodeURIComponent(orderId)}/stream?token=${encodeURIComponent(token)}`
    );
    const handler = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as Order;
        setOrder(parsed);
        onUpdated?.(parsed);
      } catch {
        // ignore parse error
      }
    };
    es.addEventListener('order', handler);
    return () => {
      es.removeEventListener('order', handler);
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, token]);

  if (!order) return null;

  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);
  const currentIdx = STEPS.indexOf(order.status);

  const handleCancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        token,
        body: JSON.stringify({ reason: 'Cancelled by diner' }),
      });
      setOrder(res.order);
      onUpdated?.(res.order);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mt-2.5 rounded-2xl border border-[#ece2d8] bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-semibold text-base text-[#1f1612]">
              {order.restaurantName}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                order.status === 'CANCELLED'
                  ? 'bg-rose-100 text-rose-700'
                  : order.status === 'DELIVERED'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-[#fff0e8] text-[#d94612]'
              }`}
            >
              {LABELS[order.status] ?? order.status}
            </span>
          </div>
          <p className="text-xs text-[#7a685b] mt-0.5 flex items-center gap-2">
            <span>{order.id}</span>
            <span>·</span>
            <span className="font-semibold text-[#1f1612]">₹{order.totals.total}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#fc5c24]" /> ~{order.etaMin} min
            </span>
          </p>
        </div>

        {canCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="text-xs px-3 py-1 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-medium transition disabled:opacity-50"
          >
            {cancelling ? 'Cancelling...' : 'Cancel order'}
          </button>
        )}
      </div>

      {order.status === 'CANCELLED' ? (
        <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 p-3 rounded-xl">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{order.cancelReason || 'Your order was cancelled.'}</span>
        </div>
      ) : (
        <div className="relative">
          <div className="absolute left-0 right-0 top-3.5 h-1 bg-[#f0e7dd] rounded-full overflow-hidden mx-6">
            <div
              className="h-full bg-emerald-500 transition-all duration-700 rounded-full"
              style={{ width: `${Math.max(0, (currentIdx / (STEPS.length - 1)) * 100)}%` }}
            />
          </div>
          <div className="relative grid grid-cols-5 gap-1">
            {STEPS.map((st, idx) => {
              const done = currentIdx >= idx;
              const Icon = STEP_ICONS[st] ?? Check;
              return (
                <div key={st} className="flex flex-col items-center text-center">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center mb-1.5 border-2 transition ${
                      done
                        ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm'
                        : 'bg-white border-[#e6dace] text-[#b3a192]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span
                    className={`text-[11px] leading-tight ${
                      done ? 'text-[#1f1612] font-semibold' : 'text-[#9e8b7c]'
                    }`}
                  >
                    {LABELS[st]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && <p className="text-xs text-rose-600 mt-2">{error}</p>}
    </div>
  );
}
