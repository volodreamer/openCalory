'use client';

import React from 'react';
import { useUiStyle, type UiStyle } from '@/lib/ui-style';
import { useTheme } from '@/components/theme/theme-provider';
import { triggerHaptic } from '@/lib/motion';

const DOTS = ['#ff8059', '#ffcf67', '#57bc82', '#a78bfa'];

function Preview({ style }: { style: UiStyle }) {
  if (style === 'macrofactor') {
    return (
      <div className="h-full w-full grid grid-cols-[1.1fr_1fr] bg-[#141414]">
        <div className="p-2.5 flex flex-col gap-1.5">
          <span className="text-[1.375rem] font-semibold leading-none text-white">Aa</span>
          <span className="flex gap-1">{DOTS.map((c) => <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c }} />)}</span>
        </div>
        <div className="bg-[#1f1f1f] p-1.5 grid grid-cols-2 gap-1 content-start">
          <span className="col-span-2 h-4 rounded bg-[#2a2a2a]" />
          <span className="h-4 rounded bg-[#2a2a2a]" /><span className="h-4 rounded bg-[#2a2a2a]" />
          <span className="h-4 rounded bg-[#2a2a2a]" /><span className="h-4 rounded bg-[#2a2a2a]" />
        </div>
      </div>
    );
  }
  return (
    <div className="h-full w-full grid grid-cols-[1.1fr_1fr]" style={{ background: 'linear-gradient(160deg,#2b313b,#1e2229)' }}>
      <div className="p-2.5 flex flex-col gap-1.5">
        <span className="text-[1.375rem] font-bold leading-none text-[#f4f6fa]">Aa</span>
        <span className="flex gap-1">{['#e56b4e', '#e8c547', '#4caf79', '#6c8eff'].map((c) => <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c }} />)}</span>
      </div>
      <div className="p-1.5 grid grid-cols-2 gap-1 content-start">
        <span className="col-span-2 h-4 rounded-md bg-white/10 border border-white/15" />
        <span className="h-4 rounded-md bg-white/10 border border-white/15" /><span className="h-4 rounded-md bg-white/10 border border-white/15" />
        <span className="h-4 rounded-md bg-white/10 border border-white/15" /><span className="h-4 rounded-md bg-white/10 border border-white/15" />
      </div>
    </div>
  );
}

const OPTIONS: { value: UiStyle; label: string; hint: string }[] = [
  { value: 'macrofactor', label: 'MacroFactor', hint: 'Flat, dark' },
  { value: 'classic', label: 'Classic', hint: 'Original glass look' },
];

/** Choose between the MacroFactor-style interface and the original openCalory one. */
export function InterfaceStylePicker() {
  const [style, setStyle] = useUiStyle();
  const { setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Interface style" data-testid="interface-style-picker" className="grid grid-cols-2 gap-3">
      {OPTIONS.map((o) => {
        const selected = style === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              if (selected) return;
              triggerHaptic(8);
              if (o.value === 'macrofactor') setTheme('dark');
              setStyle(o.value);
            }}
            className="text-left space-y-1.5"
          >
            <span className={`block h-20 rounded-2xl overflow-hidden border-[3px] transition-colors ${selected ? 'border-white' : 'border-[#4a4a4a]'}`}>
              <Preview style={o.value} />
            </span>
            <span className="block px-0.5">
              <span className="block text-sm font-semibold text-foreground">{o.label}</span>
              <span className="block text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
