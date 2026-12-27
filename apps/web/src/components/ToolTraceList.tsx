'use client';
import { useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, ListChecks } from 'lucide-react';
import { ToolTrace } from '@/lib/api';

const FRIENDLY_NAMES: Record<string, string> = {
  search_restaurants: 'Finding nearby kitchens',
  get_menu: 'Checking the menu',
  add_to_cart: 'Adding to your bag',
  view_cart: 'Reviewing your bag',
  preview_order: 'Preparing your bill',
  place_order: 'Placing your order',
  track_order: 'Checking delivery status',
  cancel_order: 'Updating your order',
};

export function ToolTraceList({ traces }: { traces: ToolTrace[] }) {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mt-1.5 rounded-xl border border-[#ece2d8] dark:border-[#342921] bg-[#faf4ee]/70 dark:bg-[#1e1712] overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f4ece3] dark:hover:bg-[#2a2019] transition text-left"
      >
        <span className="flex items-center gap-1.5 font-medium text-[#7a685b] dark:text-[#bda999]">
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          <ListChecks className="w-3.5 h-3.5 text-[#fc5c24]" />
          {traces.length} {traces.length === 1 ? 'step' : 'steps'} taken
        </span>
        <span className="text-[10px] text-[#a39182] dark:text-[#8d7b6d]">
          {traces.reduce((s, t) => s + t.durationMs, 0)} ms
        </span>
      </button>

      {open && (
        <div className="border-t border-[#ece2d8] dark:border-[#342921] divide-y divide-[#f2e9df] dark:divide-[#2c221a] bg-white dark:bg-[#17120e]">
          {traces.map((t, idx) => (
            <div key={idx} className="p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#2d211b] dark:text-[#f2e8df]">
                  {t.isError ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  )}
                  <span>{FRIENDLY_NAMES[t.name] ?? t.name}</span>
                  <span className="font-mono text-[10px] font-normal text-[#a39182]">
                    ({t.name})
                  </span>
                </div>
                <span className="text-[10px] text-[#a39182]">{t.durationMs}ms</span>
              </div>
              <div className="text-[11px] font-mono text-[#8d7b6d] break-all">
                {JSON.stringify(t.args)}
              </div>
              <div
                className={`text-[11px] ${
                  t.isError
                    ? 'text-rose-700 dark:text-rose-300 font-medium'
                    : 'text-[#5c4c41] dark:text-[#cfbcae]'
                }`}
              >
                {t.summary}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
