'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { LOCALES, setLocale, useLocale } from '@/lib/i18n/locale';
import { triggerHaptic } from '@/lib/motion';

/** English or Ukrainian. Switching reloads the app so every screen and date starts in the new language. */
export function LanguagePicker() {
  const locale = useLocale();
  return (
    <div role="radiogroup" aria-label="Interface language" data-testid="language-picker" className="grid grid-cols-2 gap-3">
      {LOCALES.map((l) => {
        const selected = locale === l.id;
        return (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => { if (selected) return; triggerHaptic(8); setLocale(l.id); }}
            className={`h-14 rounded-2xl border-[3px] px-3 flex items-center justify-between text-left transition-colors ${selected ? 'border-white' : 'border-[#4a4a4a]'}`}
          >
            <span className="min-w-0">
              {/* Each language is named in itself, so it can be found from either one. */}
              <span translate="no" className="block text-sm font-semibold text-foreground">{l.native}</span>
            </span>
            {selected && <Check className="w-4 h-4 text-foreground shrink-0" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
