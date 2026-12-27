'use client';
import { useState } from 'react';
import { X } from 'lucide-react';
import { UserProfile, apiFetch } from '@/lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

export function ProfileModal({
  user,
  token,
  onSaved,
  onClose,
}: {
  user: UserProfile;
  token: string;
  onSaved: (user: UserProfile) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState(user.diet);
  const [city, setCity] = useState(user.city);
  const [budget, setBudget] = useState(user.defaultBudget);
  const [address, setAddress] = useState(user.address);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          name,
          diet,
          city,
          defaultBudget: Number(budget) || 500,
          address,
          allergens,
        }),
      });
      onSaved(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'w-full px-3 py-2.5 rounded-xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-[#1f1612] dark:text-[#f6ede4] text-sm focus:bg-white dark:focus:bg-[#2c221b] focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition';
  const optionCls = 'bg-white dark:bg-[#241c16] text-[#1f1612] dark:text-[#f6ede4]';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#1c1612] rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#efe5da] dark:border-[#342921] text-[#1f1612] dark:text-[#f6ede4]">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-xl font-semibold text-[#1f1612] dark:text-[#f8efe6]">
            Taste &amp; Diet Preferences
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-[#f5eee6] dark:hover:bg-[#2c221b] transition"
          >
            <X className="w-5 h-5 text-[#7a685b] dark:text-[#b7a595]" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
              Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={fieldCls}
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                Diet
              </label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as any)}
                className={`${fieldCls} dark:[color-scheme:dark]`}
              >
                <option className={optionCls} value="veg">Veg</option>
                <option className={optionCls} value="jain">Jain</option>
                <option className={optionCls} value="eggetarian">Egg</option>
                <option className={optionCls} value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                City
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={`${fieldCls} dark:[color-scheme:dark]`}
              >
                {CITIES.map((c) => (
                  <option className={optionCls} key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
                Budget ₹
              </label>
              <input
                type="number"
                min={50}
                max={50000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className={fieldCls}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-1.5">
              Delivery Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={fieldCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5c4c41] dark:text-[#cfbcae] mb-2">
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
                      : 'bg-white dark:bg-[#241c16] border-[#e6dace] dark:border-[#3c3027] text-[#6b5b4f] dark:text-[#cfbcae] hover:border-[#cbb8a8] dark:hover:border-[#5c493b]'
                  }`}
                >
                  {a.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 p-2.5 rounded-xl border border-rose-200 dark:border-rose-800">
              {error}
            </p>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-[#e6dace] dark:border-[#3c3027] bg-white dark:bg-[#241c16] hover:bg-[#f5eee6] dark:hover:bg-[#32261e] text-[#1f1612] dark:text-[#f6ede4] text-sm font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-b from-[#ff713b] to-[#fc5c24] text-white text-sm font-semibold btn-3d disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
