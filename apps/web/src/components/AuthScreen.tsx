'use client';
import { useState } from 'react';
import { Clock, Heart, Receipt, UtensilsCrossed } from 'lucide-react';
import { apiFetch, UserProfile } from '@/lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

export function AuthScreen({
  onAuth,
}: {
  onAuth: (token: string, user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState<'veg' | 'jain' | 'eggetarian' | 'nonveg'>('veg');
  const [city, setCity] = useState('Bengaluru');
  const [budget, setBudget] = useState(500);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuth(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            name,
            diet,
            city,
            defaultBudget: Number(budget) || 500,
            allergens,
          }),
        });
        onAuth(res.token, res.user);
      }
    } catch (err: any) {
      setError(err.message || 'Could not sign you in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'demo@twiggy.in', password: 'twiggy123' }),
      });
      onAuth(res.token, res.user);
    } catch (err: any) {
      setError(err.message || 'Unable to connect right now. Please make sure the app server is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 md:p-6 bg-[#fdf8f3]">
      <div className="w-full max-w-5xl grid md:grid-cols-12 bg-white rounded-[2rem] shadow-[0_24px_70px_-20px_rgba(78,36,12,0.18)] overflow-hidden border border-[#efe5da]">
        {/* Left Warm Food Hero */}
        <div className="md:col-span-6 relative min-h-[340px] md:min-h-[600px] flex flex-col justify-between p-8 md:p-10 text-white overflow-hidden">
          <img
            src="/images/hero-feast.jpg"
            alt="Fresh Indian biryani, masala dosa, and paneer butter masala"
            className="absolute inset-0 w-full h-full object-cover scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1f120b]/95 via-[#2a170d]/55 to-[#2a170d]/30" />

          <div className="relative z-10 flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#fc5c24] text-white flex items-center justify-center shadow-lg">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <span className="font-display text-2xl font-semibold tracking-tight">Twiggy Genie</span>
          </div>

          <div className="relative z-10 space-y-5 mt-16 md:mt-0">
            <h1 className="font-display text-3xl md:text-4xl font-semibold leading-[1.15] tracking-tight">
              Craving something delicious? Just say the word.
            </h1>
            <p className="text-white/85 text-sm leading-relaxed max-w-md">
              From sizzling Hyderabadi biryani to crispy morning dosas across 120 kitchens in 6
              Indian cities — order hot, fresh food made for your taste in a single message.
            </p>

            <div className="space-y-2.5 pt-2 text-sm text-white/95">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
                  <Heart className="w-3.5 h-3.5 text-amber-200" />
                </span>
                <span>Tailored to your cravings, diet &amp; food allergies</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
                  <Receipt className="w-3.5 h-3.5 text-amber-200" />
                </span>
                <span>Clear bill &amp; delivery time before you ever pay</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
                  <Clock className="w-3.5 h-3.5 text-amber-200" />
                </span>
                <span>Follow every bite live from kitchen to doorstep</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-6 p-7 md:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold text-[#1f1612]">
              {mode === 'login' ? 'Welcome back' : 'Let’s set up your palate'}
            </h2>
            <p className="text-sm text-[#7a685b] mt-1">
              {mode === 'login'
                ? 'Sign in to reorder favourites or explore tasty spots nearby.'
                : 'Tell us what you love to eat and what to keep off your plate.'}
            </p>
          </div>

          <div className="flex gap-1.5 p-1 bg-[#f5eee6] rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-xl transition ${
                mode === 'login'
                  ? 'bg-white shadow-sm text-[#1f1612]'
                  : 'text-[#7a685b] hover:text-[#1f1612]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-xl transition ${
                mode === 'signup'
                  ? 'bg-white shadow-sm text-[#1f1612]'
                  : 'text-[#7a685b] hover:text-[#1f1612]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#5c4c41] mb-1.5">Your Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] mb-1.5">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] mb-1.5">Password</label>
              <input
                required
                type="password"
                minLength={mode === 'signup' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] mb-1">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as any)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm"
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Egg</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] mb-1">Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      max={20000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5c4c41] mb-1.5">
                    Ingredients to avoid
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((a) => (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                          allergens.includes(a)
                            ? 'bg-[#fff0eb] border-[#fc5c24] text-[#c83e0e]'
                            : 'bg-white border-[#e6dace] text-[#6b5b4f] hover:border-[#cbb8a8]'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-[#fc5c24] hover:bg-[#e44b15] active:scale-[0.99] text-white font-semibold text-sm transition shadow-md shadow-[#fc5c24]/25 disabled:opacity-60"
            >
              {loading ? 'Getting the kitchen ready...' : mode === 'login' ? 'Start ordering' : 'Create my food profile'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#f0e7dd]">
            <button
              type="button"
              onClick={handleDemo}
              disabled={loading}
              className="w-full py-3 rounded-2xl border border-[#e6dace] bg-[#fdf8f3] hover:bg-[#fff0e8] hover:border-[#fc5c24]/50 text-[#1f1612] text-sm font-semibold transition flex items-center justify-center gap-2"
            >
              <span>🍛</span> Try instant demo account
            </button>
            <p className="text-[11px] text-center text-[#948274] mt-2">
              Arjun · Vegetarian · Bengaluru · includes a favourite masala dosa order
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
