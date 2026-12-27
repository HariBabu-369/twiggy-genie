'use client';
import { useState } from 'react';
import { Clock, Heart, Receipt, UtensilsCrossed } from 'lucide-react';
import { apiFetch, UserProfile } from '@/lib/api';
import { ThemeToggle } from './ThemeToggle';
import { TiltCard } from './TiltCard';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

export function AuthScreen({
  onAuth,
  dark,
  onToggleDark,
}: {
  onAuth: (token: string, user: UserProfile) => void;
  dark: boolean;
  onToggleDark: () => void;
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
    <div className="min-h-screen relative flex items-center justify-center p-4 md:p-6 bg-[#fdf8f3] dark:bg-[#120e0b] overflow-hidden transition-colors">
      {/* Ambient glowing spice orbs */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#fc5c24]/20 dark:bg-[#fc5c24]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-amber-400/20 dark:bg-amber-500/10 blur-3xl" />

      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle dark={dark} onToggle={onToggleDark} />
      </div>

      <div className="relative z-10 w-full max-w-5xl grid md:grid-cols-12 bg-white/95 dark:bg-[#1b1511]/95 backdrop-blur-xl rounded-[2.2rem] shadow-[0_32px_80px_-24px_rgba(78,36,12,0.28)] dark:shadow-[0_32px_80px_-20px_rgba(0,0,0,0.75)] overflow-hidden border border-[#efe5da] dark:border-[#32271f]">
        {/* Left 3D Warm Food Hero */}
        <div className="md:col-span-6 p-3 md:p-4 flex">
          <TiltCard
            maxTilt={5}
            className="w-full relative min-h-[340px] md:min-h-[580px] rounded-[1.7rem] overflow-hidden flex flex-col justify-between p-7 md:p-9 text-white shadow-xl"
          >
            <img
              src="/images/hero-feast.jpg"
              alt="Fresh Indian biryani, masala dosa, and paneer butter masala"
              className="absolute inset-0 w-full h-full object-cover scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#160b06]/95 via-[#24130a]/55 to-[#24130a]/25" />

            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#ff7a45] to-[#e44810] text-white flex items-center justify-center shadow-lg">
                  <UtensilsCrossed className="w-5 h-5" />
                </div>
                <span className="font-display text-2xl font-semibold tracking-tight drop-shadow">
                  Twiggy Genie
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md text-[11px] font-semibold border border-white/20 animate-float-slow">
                🔥 Hot &amp; Fresh
              </span>
            </div>

            <div className="relative z-10 space-y-5 mt-16 md:mt-0">
              <h1 className="font-display text-3xl md:text-4xl font-semibold leading-[1.12] tracking-tight drop-shadow">
                Craving something delicious? Just say the word.
              </h1>
              <p className="text-white/85 text-sm leading-relaxed max-w-md">
                From sizzling Hyderabadi biryani to crispy morning dosas across 120 kitchens in 6
                Indian cities — order hot, fresh food made for your taste in a single message.
              </p>

              <div className="space-y-2.5 pt-2 text-sm text-white/95">
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-rose-500/80 to-orange-500/80 backdrop-blur-sm flex items-center justify-center shrink-0 shadow">
                    <Heart className="w-3.5 h-3.5 text-white" />
                  </span>
                  <span>Tailored to your cravings, diet &amp; food allergies</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-amber-400/80 to-orange-500/80 backdrop-blur-sm flex items-center justify-center shrink-0 shadow">
                    <Receipt className="w-3.5 h-3.5 text-white" />
                  </span>
                  <span>Clear bill &amp; delivery time before you ever pay</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-emerald-400/80 to-teal-500/80 backdrop-blur-sm flex items-center justify-center shrink-0 shadow">
                    <Clock className="w-3.5 h-3.5 text-white" />
                  </span>
                  <span>Follow every bite live from kitchen to doorstep</span>
                </div>
              </div>
            </div>
          </TiltCard>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-6 p-7 md:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold text-[#1f1612] dark:text-[#f8efe6]">
              {mode === 'login' ? 'Welcome back' : 'Let’s set up your palate'}
            </h2>
            <p className="text-sm text-[#7a685b] dark:text-[#b7a595] mt-1">
              {mode === 'login'
                ? 'Sign in to reorder favourites or explore tasty spots nearby.'
                : 'Tell us what you love to eat and what to keep off your plate.'}
            </p>
          </div>

          <div className="flex gap-1.5 p-1 bg-[#f5eee6] dark:bg-[#282019] rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-xl transition ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#3b2f25] shadow-sm text-[#1f1612] dark:text-white'
                  : 'text-[#7a685b] dark:text-[#b7a595] hover:text-[#1f1612] dark:hover:text-white'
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
                  ? 'bg-white dark:bg-[#3b2f25] shadow-sm text-[#1f1612] dark:text-white'
                  : 'text-[#7a685b] dark:text-[#b7a595] hover:text-[#1f1612] dark:hover:text-white'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                  Your Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-sm dark:text-white focus:bg-white dark:focus:bg-[#2a211a] focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-sm dark:text-white focus:bg-white dark:focus:bg-[#2a211a] focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                Password
              </label>
              <input
                required
                type="password"
                minLength={mode === 'signup' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-sm dark:text-white focus:bg-white dark:focus:bg-[#2a211a] focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1">
                      Diet
                    </label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as any)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-[#1f1612] dark:text-[#f6ede4] text-sm dark:[color-scheme:dark]"
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Egg</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1">
                      City
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-[#1f1612] dark:text-[#f6ede4] text-sm dark:[color-scheme:dark]"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1">
                      Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={20000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-[#1f1612] dark:text-[#f6ede4] text-sm dark:[color-scheme:dark]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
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
                            ? 'bg-[#fff0eb] dark:bg-[#492214] border-[#fc5c24] text-[#c83e0e] dark:text-[#ff9c75]'
                            : 'bg-white dark:bg-[#241c16] border-[#e6dace] dark:border-[#3c3027] text-[#6b5b4f] dark:text-[#cfbcae] hover:border-[#cbb8a8]'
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
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-gradient-to-b from-[#ff713b] to-[#fc5c24] text-white font-semibold text-sm btn-3d disabled:opacity-60"
            >
              {loading
                ? 'Getting the kitchen ready...'
                : mode === 'login'
                  ? 'Start ordering'
                  : 'Create my food profile'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#f0e7dd] dark:border-[#32271f]">
            <button
              type="button"
              onClick={handleDemo}
              disabled={loading}
              className="w-full py-3 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdf8f3] dark:bg-[#261e18] hover:bg-[#fff0e8] dark:hover:bg-[#35261c] hover:border-[#fc5c24]/50 text-[#1f1612] dark:text-[#f6ede4] text-sm font-semibold transition flex items-center justify-center gap-2 shadow-sm hover:-translate-y-0.5 active:translate-y-0"
            >
              <span>🍛</span> Try instant demo account
            </button>
            <p className="text-[11px] text-center text-[#948274] dark:text-[#8e7d6e] mt-2">
              Arjun · Vegetarian · Bengaluru · includes a favourite masala dosa order
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
