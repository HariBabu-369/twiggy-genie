'use client';
import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flame, Plus, Search, Star } from 'lucide-react';
import { Cart, apiFetch } from '@/lib/api';

const CUISINES: Array<{ label: string; value: string; emoji: string; gradient: string }> = [
  { label: 'All Cravings', value: '', emoji: '🍽️', gradient: 'from-amber-100 to-orange-100' },
  { label: 'Biryani', value: 'Biryani', emoji: '🍚', gradient: 'from-amber-200 to-orange-200' },
  { label: 'South Indian', value: 'South Indian', emoji: '🥞', gradient: 'from-yellow-100 to-amber-200' },
  { label: 'North Indian', value: 'North Indian', emoji: '🍛', gradient: 'from-orange-200 to-rose-200' },
  { label: 'Chinese', value: 'Chinese', emoji: '🍜', gradient: 'from-rose-100 to-orange-200' },
  { label: 'Street Food', value: 'Street Food', emoji: '🥟', gradient: 'from-lime-100 to-amber-100' },
  { label: 'Healthy', value: 'Healthy', emoji: '🥗', gradient: 'from-emerald-100 to-teal-100' },
  { label: 'Desserts', value: 'Desserts', emoji: '🍨', gradient: 'from-pink-100 to-amber-100' },
  { label: 'Seafood', value: 'Seafood', emoji: '🦐', gradient: 'from-sky-100 to-cyan-100' },
];

const CUISINE_STYLE = Object.fromEntries(CUISINES.filter((c) => c.value).map((c) => [c.value, c]));

export function RestaurantBrowser({
  token,
  onCartUpdated,
}: {
  token: string;
  onCartUpdated: (cart: Cart) => void;
}) {
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [selectedRest, setSelectedRest] = useState<any | null>(null);
  const [menu, setMenu] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (cuisine) qs.set('cuisine', cuisine);
      qs.set('includeClosed', 'true');
      qs.set('limit', '30');
      const res = await apiFetch<{ restaurants: any[] }>(`/api/restaurants?${qs.toString()}`, {
        token,
      });
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuisine]);

  const openMenu = async (r: any) => {
    setSelectedRest(r);
    setToast(null);
    const res = await apiFetch<{ restaurant: any; dishes: any[] }>(
      `/api/restaurants/${r.id}/menu`,
      { token }
    );
    setSelectedRest(res.restaurant);
    setMenu(res.dishes);
  };

  const handleAdd = async (dish: any) => {
    setToast(null);
    try {
      const res = await apiFetch<{ cart: Cart }>('/api/cart/items', {
        method: 'POST',
        token,
        body: JSON.stringify({ dishId: dish.id, qty: 1 }),
      });
      onCartUpdated(res.cart);
      setToast({ type: 'ok', text: `Added ${dish.name} to your bag` });
    } catch (err: any) {
      if (err.code === 'DIFFERENT_RESTAURANT') {
        const res = await apiFetch<{ cart: Cart }>('/api/cart/items', {
          method: 'POST',
          token,
          body: JSON.stringify({ dishId: dish.id, qty: 1, replaceCart: true }),
        });
        onCartUpdated(res.cart);
        setToast({ type: 'ok', text: `Started a fresh bag with ${dish.name}` });
      } else {
        setToast({ type: 'err', text: err.message });
      }
    }
  };

  if (selectedRest) {
    const meta = CUISINE_STYLE[selectedRest.cuisine] ?? { emoji: '🍽️', gradient: 'from-amber-100 to-orange-100' };
    return (
      <div className="flex-1 overflow-y-auto p-5 md:p-6">
        <button
          onClick={() => setSelectedRest(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7a685b] hover:text-[#1f1612] mb-4 transition"
        >
          <ArrowLeft className="w-4 h-4" /> All kitchens
        </button>

        <div className={`rounded-3xl p-6 mb-5 bg-gradient-to-r ${meta.gradient} border border-[#ece2d8] flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-3xl">{meta.emoji}</span>
              <h2 className="font-display text-2xl font-semibold text-[#1f1612]">
                {selectedRest.name}
              </h2>
              {!selectedRest.isOpen && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/80 text-[#6b5b4f]">
                  Currently closed
                </span>
              )}
            </div>
            <p className="text-sm text-[#5c4c41] mt-1.5">
              {selectedRest.cuisine} · {selectedRest.city} · ⭐ {selectedRest.rating} · ~{selectedRest.etaMin} min delivery
            </p>
            <p className="text-xs text-[#7a685b] mt-2 max-w-xl">
              {selectedRest.untrustedDescription}
            </p>
          </div>
          <div className="bg-white/80 backdrop-blur-sm rounded-2xl px-4 py-2.5 text-center border border-white">
            <div className="text-lg font-bold text-[#1f1612]">{selectedRest.etaMin}m</div>
            <div className="text-[11px] text-[#7a685b]">est. delivery</div>
          </div>
        </div>

        {toast && (
          <div
            className={`mb-4 p-3 rounded-2xl text-xs font-medium border ${
              toast.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {toast.text}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3.5">
          {menu.map((dish) => (
            <div
              key={dish.id}
              className={`bg-white rounded-2xl p-4 border transition hover:shadow-md flex flex-col justify-between ${
                dish.safeForYou ? 'border-[#ece2d8]' : 'border-rose-100 bg-rose-50/25'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-1 w-3.5 h-3.5 rounded-sm border-2 flex items-center justify-center shrink-0 ${
                        dish.vegType === 'veg'
                          ? 'border-emerald-600'
                          : dish.vegType === 'egg'
                            ? 'border-amber-500'
                            : 'border-rose-600'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          dish.vegType === 'veg'
                            ? 'bg-emerald-600'
                            : dish.vegType === 'egg'
                              ? 'bg-amber-500'
                              : 'bg-rose-600'
                        }`}
                      />
                    </span>
                    <div className="font-semibold text-sm text-[#1f1612]">{dish.name}</div>
                  </div>
                  <span className="font-bold text-sm text-[#1f1612]">₹{dish.price}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-[#7a685b]">
                  {dish.jainFriendly && (
                    <span className="px-2 py-0.5 rounded-full bg-lime-100 text-lime-800 font-semibold">
                      Jain
                    </span>
                  )}
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="w-3 h-3 text-[#fc5c24]" /> Spice {dish.spiceLevel}/5
                  </span>
                  <span>{dish.prepMinutes} min prep</span>
                </div>

                {dish.normalizedAllergens?.length > 0 && (
                  <p className="text-[11px] text-[#8d7b6d] mt-1.5">
                    Contains: {dish.normalizedAllergens.join(', ')}
                  </p>
                )}
                {!dish.safeForYou && (
                  <p className="text-[11px] text-rose-700 mt-1.5 font-medium">
                    {dish.safetyReasons[0]}
                  </p>
                )}
              </div>

              <div className="mt-3.5 pt-2.5 border-t border-[#f4ede5] flex items-center justify-between">
                {dish.safeForYou ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Matches your diet
                  </span>
                ) : (
                  <span className="text-[11px] text-rose-600 font-medium">Outside your preferences</span>
                )}
                <button
                  onClick={() => handleAdd(dish)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#fc5c24] hover:bg-[#e44b15] text-white text-xs font-semibold transition shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 md:p-6">
      <div className="mb-4">
        <h2 className="font-display text-2xl font-semibold text-[#1f1612]">
          Explore tasty kitchens near you
        </h2>
        <p className="text-sm text-[#7a685b] mt-0.5">
          Freshly cooked favourites filtered to match your preferences.
        </p>
      </div>

      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#a39182] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search biryani, dosa, paneer, or a restaurant..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#e6dace] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24]"
          />
        </div>
        <button
          onClick={loadRestaurants}
          className="px-5 py-2.5 rounded-2xl bg-[#1f1612] hover:bg-[#35261f] text-white text-sm font-semibold transition"
        >
          Find food
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-5">
        {CUISINES.map((c) => {
          const active = cuisine === c.value;
          return (
            <button
              key={c.label}
              onClick={() => setCuisine(c.value)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                active
                  ? 'bg-[#fc5c24] border-[#fc5c24] text-white shadow-sm'
                  : 'bg-white border-[#e6dace] text-[#5c4c41] hover:border-[#fc5c24]/50'
              }`}
            >
              <span>{c.emoji}</span>
              <span>{c.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="text-sm text-[#9e8b7c] py-16 text-center">Finding delicious places...</div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {restaurants.map((r) => {
            const meta = CUISINE_STYLE[r.cuisine] ?? { emoji: '🍽️', gradient: 'from-amber-100 to-orange-100' };
            return (
              <button
                key={r.id}
                onClick={() => openMenu(r)}
                className="group text-left bg-white rounded-3xl overflow-hidden border border-[#ece2d8] hover:border-[#fc5c24]/60 hover:shadow-[0_12px_30px_-12px_rgba(78,36,12,0.18)] transition"
              >
                <div className={`h-24 bg-gradient-to-br ${meta.gradient} px-5 flex items-center justify-between relative`}>
                  <span className="text-5xl group-hover:scale-110 transition-transform duration-300">
                    {meta.emoji}
                  </span>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-white/90 px-2.5 py-1 rounded-full shadow-sm">
                      <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" /> {r.rating}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        r.isOpen
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-700/80 text-white'
                      }`}
                    >
                      {r.isOpen ? 'Open now' : 'Closed'}
                    </span>
                  </div>
                </div>
                <div className="p-4">
                  <div className="font-display font-semibold text-base text-[#1f1612] group-hover:text-[#fc5c24] transition">
                    {r.name}
                  </div>
                  <p className="text-xs text-[#7a685b] mt-0.5">
                    {r.cuisine} · {r.city} · {r.matchingDishCount} tasty matches
                  </p>
                  <div className="flex items-center gap-3 mt-3 text-xs text-[#5c4c41] font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#fc5c24]" /> {r.etaMin} min
                    </span>
                    <span className="text-[#c9b9ab]">•</span>
                    <span>{r.distanceKm} km away</span>
                    <span className="text-[#c9b9ab]">•</span>
                    <span>{'₹'.repeat(r.priceBand)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
