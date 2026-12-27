'use client';
import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flame, Plus, Search, Star } from 'lucide-react';
import { Cart, apiFetch } from '@/lib/api';
import { TiltCard } from './TiltCard';

const CUISINES: Array<{
  label: string;
  value: string;
  emoji: string;
  gradient: string;
  darkGradient: string;
}> = [
  { label: 'All Cravings', value: '', emoji: '🍽️', gradient: 'from-amber-100 to-orange-100', darkGradient: 'dark:from-[#3d2918] dark:to-[#2e1c14]' },
  { label: 'Biryani', value: 'Biryani', emoji: '🍚', gradient: 'from-amber-200 to-orange-200', darkGradient: 'dark:from-[#4b3114] dark:to-[#3f2014]' },
  { label: 'South Indian', value: 'South Indian', emoji: '🥞', gradient: 'from-yellow-100 to-amber-200', darkGradient: 'dark:from-[#433716] dark:to-[#3d2a13]' },
  { label: 'North Indian', value: 'North Indian', emoji: '🍛', gradient: 'from-orange-200 to-rose-200', darkGradient: 'dark:from-[#4a2617] dark:to-[#3f1c24]' },
  { label: 'Chinese', value: 'Chinese', emoji: '🍜', gradient: 'from-rose-100 to-orange-200', darkGradient: 'dark:from-[#461e26] dark:to-[#3f2318]' },
  { label: 'Street Food', value: 'Street Food', emoji: '🥟', gradient: 'from-lime-100 to-amber-100', darkGradient: 'dark:from-[#2c3b19] dark:to-[#3e3115]' },
  { label: 'Healthy', value: 'Healthy', emoji: '🥗', gradient: 'from-emerald-100 to-teal-100', darkGradient: 'dark:from-[#163a2f] dark:to-[#133339]' },
  { label: 'Desserts', value: 'Desserts', emoji: '🍨', gradient: 'from-pink-100 to-amber-100', darkGradient: 'dark:from-[#452135] dark:to-[#3d2b18]' },
  { label: 'Seafood', value: 'Seafood', emoji: '🦐', gradient: 'from-sky-100 to-cyan-100', darkGradient: 'dark:from-[#163044] dark:to-[#14373e]' },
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
  const [openOnly, setOpenOnly] = useState(false);
  const [vegOnly, setVegOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (cuisine) qs.set('cuisine', cuisine);
      if (!openOnly) qs.set('includeClosed', 'true');
      if (vegOnly) qs.set('veg', 'true');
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
  }, [cuisine, openOnly, vegOnly]);

  const openMenu = async (r: any) => {
    setSelectedRest(r);
    setToast(null);
    const res = await apiFetch<{ restaurant: any; dishes: any[] }>(
      `/api/restaurants/${r.id}/menu${vegOnly ? '?vegOnly=true' : ''}`,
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
    const meta = CUISINE_STYLE[selectedRest.cuisine] ?? CUISINES[0];
    return (
      <div className="flex-1 overflow-y-auto p-5 md:p-6">
        <button
          onClick={() => setSelectedRest(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7a685b] dark:text-[#bda999] hover:text-[#1f1612] dark:hover:text-white mb-4 transition"
        >
          <ArrowLeft className="w-4 h-4" /> All kitchens
        </button>

        <TiltCard
          maxTilt={3}
          className={`rounded-3xl p-6 mb-5 bg-gradient-to-r ${meta.gradient} ${meta.darkGradient} border border-[#ece2d8] dark:border-[#3c3027] flex flex-wrap items-center justify-between gap-4 shadow-md`}
        >
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-4xl drop-shadow">{meta.emoji}</span>
              <h2 className="font-display text-2xl font-semibold text-[#1f1612] dark:text-white">
                {selectedRest.name}
              </h2>
              {!selectedRest.isOpen && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-black/40 text-[#6b5b4f] dark:text-stone-300">
                  Currently closed
                </span>
              )}
            </div>
            <p className="text-sm text-[#5c4c41] dark:text-[#e1d2c5] mt-1.5">
              {selectedRest.cuisine} · {selectedRest.city} · ⭐ {selectedRest.rating} · ~{selectedRest.etaMin} min delivery
            </p>
            <p className="text-xs text-[#7a685b] dark:text-[#cfbcae] mt-2 max-w-xl">
              {selectedRest.untrustedDescription}
            </p>
          </div>
          <div className="bg-white/85 dark:bg-black/35 backdrop-blur-sm rounded-2xl px-4 py-2.5 text-center border border-white/60 dark:border-white/10 shadow-sm">
            <div className="text-lg font-bold text-[#1f1612] dark:text-white">{selectedRest.etaMin}m</div>
            <div className="text-[11px] text-[#7a685b] dark:text-[#cfbcae]">est. delivery</div>
          </div>
        </TiltCard>

        {toast && (
          <div
            className={`mb-4 p-3 rounded-2xl text-xs font-medium border ${
              toast.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3.5">
          {menu.map((dish) => (
            <TiltCard
              key={dish.id}
              maxTilt={5}
              className={`bg-white dark:bg-[#1c1612] rounded-2xl p-4 border shadow-sm hover:shadow-lg transition flex flex-col justify-between ${
                dish.safeForYou
                  ? 'border-[#ece2d8] dark:border-[#342921]'
                  : 'border-rose-200 dark:border-rose-900/70 bg-rose-50/30 dark:bg-rose-950/20'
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
                    <div className="font-semibold text-sm text-[#1f1612] dark:text-[#f8efe6]">
                      {dish.name}
                    </div>
                  </div>
                  <span className="font-bold text-sm text-[#1f1612] dark:text-amber-300">
                    ₹{dish.price}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-[#7a685b] dark:text-[#b7a595]">
                  {dish.jainFriendly && (
                    <span className="px-2 py-0.5 rounded-full bg-lime-100 dark:bg-lime-950 text-lime-800 dark:text-lime-300 font-semibold">
                      Jain
                    </span>
                  )}
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="w-3 h-3 text-[#fc5c24]" /> Spice {dish.spiceLevel}/5
                  </span>
                  <span>{dish.prepMinutes} min prep</span>
                </div>

                {dish.normalizedAllergens?.length > 0 && (
                  <p className="text-[11px] text-[#8d7b6d] dark:text-[#9f8c7c] mt-1.5">
                    Contains: {dish.normalizedAllergens.join(', ')}
                  </p>
                )}
                {!dish.safeForYou && (
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-1.5 font-medium">
                    {dish.safetyReasons[0]}
                  </p>
                )}
              </div>

              <div className="mt-3.5 pt-2.5 border-t border-[#f4ede5] dark:border-[#2e241c] flex items-center justify-between">
                {dish.safeForYou ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Matches your diet
                  </span>
                ) : (
                  <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                    Outside your preferences
                  </span>
                )}
                <button
                  onClick={() => handleAdd(dish)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#ff713b] to-[#fc5c24] text-white text-xs font-semibold shadow-sm hover:-translate-y-0.5 active:translate-y-0 transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </TiltCard>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1f1612] dark:text-[#f8efe6]">
            Explore tasty kitchens near you
          </h2>
          <p className="text-sm text-[#7a685b] dark:text-[#b7a595] mt-0.5">
            Freshly cooked favourites filtered to match your preferences.
          </p>
        </div>

        {/* Interactive Filter Toggles */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenOnly((v) => !v)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-[#1e1712] border border-[#e6dace] dark:border-[#3c3027] text-xs font-semibold text-[#5c4c41] dark:text-[#e1d2c5]"
          >
            <span
              className={`w-7 h-4 rounded-full p-0.5 transition flex items-center ${
                openOnly ? 'bg-emerald-500 justify-end' : 'bg-stone-300 dark:bg-stone-600 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow" />
            </span>
            Open now
          </button>

          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-[#1e1712] border border-[#e6dace] dark:border-[#3c3027] text-xs font-semibold text-[#5c4c41] dark:text-[#e1d2c5]"
          >
            <span
              className={`w-7 h-4 rounded-full p-0.5 transition flex items-center ${
                vegOnly ? 'bg-emerald-500 justify-end' : 'bg-stone-300 dark:bg-stone-600 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow" />
            </span>
            Pure Veg
          </button>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#a39182] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search biryani, dosa, paneer, or a restaurant..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-white dark:bg-[#1c1612] text-sm dark:text-white focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24]"
          />
        </div>
        <button
          onClick={loadRestaurants}
          className="px-5 py-2.5 rounded-2xl bg-[#1f1612] dark:bg-[#fc5c24] hover:opacity-90 text-white text-sm font-semibold transition shadow-sm"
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition hover:-translate-y-0.5 ${
                active
                  ? 'bg-gradient-to-b from-[#ff713b] to-[#fc5c24] border-[#e04812] text-white shadow-md shadow-[#fc5c24]/30'
                  : 'bg-white dark:bg-[#1c1612] border-[#e6dace] dark:border-[#342921] text-[#5c4c41] dark:text-[#e1d2c5] hover:border-[#fc5c24]/60'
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
            const meta = CUISINE_STYLE[r.cuisine] ?? CUISINES[0];
            return (
              <TiltCard
                key={r.id}
                asButton
                maxTilt={6}
                onClick={() => openMenu(r)}
                className="group bg-white dark:bg-[#1c1612] rounded-3xl overflow-hidden border border-[#ece2d8] dark:border-[#342921] hover:border-[#fc5c24]/60 shadow-sm hover:shadow-[0_18px_36px_-14px_rgba(78,36,12,0.28)] dark:hover:shadow-black/60 transition"
              >
                <div
                  className={`h-24 bg-gradient-to-br ${meta.gradient} ${meta.darkGradient} px-5 flex items-center justify-between relative`}
                >
                  <span className="text-5xl drop-shadow-md group-hover:scale-110 transition-transform duration-300">
                    {meta.emoji}
                  </span>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-white/95 px-2.5 py-1 rounded-full shadow-sm">
                      <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" /> {r.rating}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shadow-sm ${
                        r.isOpen ? 'bg-emerald-600 text-white' : 'bg-stone-700/90 text-white'
                      }`}
                    >
                      {r.isOpen ? 'Open now' : 'Closed'}
                    </span>
                  </div>
                </div>
                <div className="p-4">
                  <div className="font-display font-semibold text-base text-[#1f1612] dark:text-[#f8efe6] group-hover:text-[#fc5c24] transition">
                    {r.name}
                  </div>
                  <p className="text-xs text-[#7a685b] dark:text-[#b7a595] mt-0.5">
                    {r.cuisine} · {r.city} · {r.matchingDishCount} tasty matches
                  </p>
                  <div className="flex items-center gap-3 mt-3 text-xs text-[#5c4c41] dark:text-[#cfbcae] font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#fc5c24]" /> {r.etaMin} min
                    </span>
                    <span className="text-[#c9b9ab] dark:text-[#5c4c41]">•</span>
                    <span>{r.distanceKm} km away</span>
                    <span className="text-[#c9b9ab] dark:text-[#5c4c41]">•</span>
                    <span className="text-amber-600 dark:text-amber-400 font-bold">
                      {'₹'.repeat(r.priceBand)}
                    </span>
                  </div>
                </div>
              </TiltCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
