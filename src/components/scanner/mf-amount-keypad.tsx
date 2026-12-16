'use client';

import React, { useEffect, useRef } from 'react';
import { Delete, Sparkles } from 'lucide-react';
import { triggerHaptic } from '@/lib/motion';
import type { UnitOption } from '@/lib/ai/plate';

export interface MfAmountKeypadProps {
  text: string;
  /** The next digit replaces the text (it is shown selected). */
  fresh: boolean;
  onText: (text: string, fresh: boolean) => void;
  options: UnitOption[];
  unit: string;
  onUnit: (option: UnitOption) => void;
  onDone: () => void;
  onLog: () => void;
}

const KEYS = ['1', '2', '3', '/', '4', '5', '6', ' ', '7', '8', '9', 'del', '.', '0', 'log', 'done'] as const;

/** MacroFactor's amount keypad: unit chips over a number pad, instead of the phone keyboard. */
export function MfAmountKeypad({ text, fresh, onText, options, unit, onUnit, onDone, onLog }: MfAmountKeypadProps) {
  const chipsRef = useRef<HTMLDivElement>(null);

  // Bring the selected unit into view when the keypad opens.
  useEffect(() => {
    const el = chipsRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, []);

  const press = (k: (typeof KEYS)[number]) => {
    triggerHaptic(5);
    if (k === 'done') return onDone();
    if (k === 'log') return onLog();
    if (k === 'del') return onText(fresh ? '' : text.slice(0, -1), false);
    if (k === '/' && (fresh || !text || /[/\s.]$/.test(text) || text.includes('/'))) return;
    if (k === ' ' && (fresh || !text || /[/\s.]$/.test(text) || text.includes(' ') || text.includes('/'))) return;
    if (k === '.' && !fresh && /\.\d*$|\/\d*$/.test(text) && /\./.test(text.split(/[\s/]/).pop() ?? '')) return;
    const base = fresh ? '' : text;
    if (k === '.' && (base === '' || /[\s/]$/.test(base))) return onText(`${base}0.`, false);
    onText(`${base}${k}`, false);
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[63] bg-[#2b2b2b] pt-[10px] pb-[calc(8px+env(safe-area-inset-bottom))]"
      role="group"
      aria-label="Amount keypad"
      data-testid="amount-keypad"
    >
      <div ref={chipsRef} className="flex gap-[8px] overflow-x-auto px-[8px] pb-[10px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Units">
        {options.map((o, i) => {
          const on = o.unit === unit;
          return (
            <React.Fragment key={`${o.unit}-${i}`}>
              {i === 2 && <span className="w-px self-stretch my-[10px] bg-[#555] shrink-0" aria-hidden="true" />}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => { triggerHaptic(6); onUnit(o); }}
                className={`shrink-0 h-[46px] min-w-[56px] px-[18px] rounded-full text-[14.4px] whitespace-nowrap flex items-center gap-[6px] ${on ? 'bg-white text-black' : 'bg-[#1c1c1c] text-white'}`}
              >
                {o.ai && <Sparkles className="w-[15px] h-[15px]" aria-label="AI pick" />}
                {o.unit}
              </button>
            </React.Fragment>
          );
        })}
      </div>
      <div className="grid grid-cols-4 gap-[8px] px-[8px]">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            aria-label={k === 'del' ? 'Delete' : k === ' ' ? 'Space' : k === 'log' ? 'Log Foods' : k === 'done' ? 'Done' : k}
            className={`h-[56px] rounded-[8px] flex items-center justify-center text-[21px] ${
              k === 'done' ? 'bg-white text-black text-[15px]' : k === 'log' ? 'bg-[#3a3a3a] text-white text-[14px] whitespace-nowrap' : k === '.' ? 'bg-[#3a3a3a] text-white' : 'bg-[#5c5c5c] text-white'
            }`}
          >
            {k === 'del' ? <Delete className="w-6 h-6" aria-hidden="true" /> : k === ' ' ? <span className="text-[18px]" aria-hidden="true">␣</span> : k === 'log' ? 'Log Foods' : k === 'done' ? 'Done' : k}
          </button>
        ))}
      </div>
    </div>
  );
}
