'use client';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle({
  dark,
  onToggle,
}: {
  dark: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className={`relative inline-flex items-center w-14 h-8 rounded-full p-1 transition-all duration-300 border ${
        dark
          ? 'bg-[#2a2019] border-[#46362b] shadow-inner'
          : 'bg-[#f4e9dc] border-[#e2d2c0] shadow-inner'
      }`}
    >
      <span
        className={`w-6 h-6 rounded-full flex items-center justify-center shadow-md transform transition-transform duration-300 ${
          dark
            ? 'translate-x-6 bg-gradient-to-br from-[#ff8a4c] to-[#fc5c24] text-white'
            : 'translate-x-0 bg-gradient-to-br from-amber-300 to-orange-400 text-white'
        }`}
      >
        {dark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
      </span>
    </button>
  );
}
