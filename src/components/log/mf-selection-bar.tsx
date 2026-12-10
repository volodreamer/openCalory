'use client';

import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/motion';

export type SelectionMode = 'select' | 'copy' | 'move';

export interface SelectionBarAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Shown white, like a chosen option. */
  active?: boolean;
}

const noopSubscribe = () => () => {};

/**
 * MacroFactor's selection bar. It sits exactly where the search strip is, above the tab bar,
 * and the whole row scrolls sideways when the actions don't fit.
 */
export function MfSelectionBar({ mode, count, actions, onBack }: {
  mode: SelectionMode; count: number; actions: SelectionBarAction[]; onBack: () => void;
}) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  const title = mode === 'select' ? 'Select' : mode === 'copy' ? 'Copy' : 'Move';
  const bar = (
    <div
      role="region"
      aria-label="Multi-select actions"
      data-testid="multi-select-action-bar"
      data-no-day-swipe
      className="fixed left-0 right-0 z-[45] bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] h-[64px] bg-[#1f1f1f] lg:bottom-0"
    >
      <div className="h-full flex items-center overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="w-[99px] shrink-0 flex items-center">
        {mode === 'select' ? (
          <button type="button" onClick={() => { triggerHaptic(6); onBack(); }} aria-label="Cancel selection" className="ml-[6.4px] w-[24px] h-[24px] rounded-full bg-white text-black flex items-center justify-center shrink-0">
            <X className="w-[15px] h-[15px] stroke-[2.6]" aria-hidden="true" />
          </button>
        ) : (
          <button type="button" onClick={() => { triggerHaptic(6); onBack(); }} aria-label="Back" className="ml-[13px] w-[24px] h-[24px] flex items-center justify-center shrink-0 text-white">
            <ChevronLeft className="w-[20px] h-[20px] stroke-[2.4]" aria-hidden="true" />
          </button>
        )}
        <div className={`${mode === 'select' ? 'ml-[11.7px]' : 'ml-[10px]'} shrink-0 leading-none mt-[5px]`}>
          <div className="text-[13.6px] text-white">{title}</div>
          <div className="mt-[2.2px] text-[12.4px] text-[#a6a6a6] tabular-nums">{count} {count === 1 ? 'Food' : 'Foods'}</div>
        </div>
        </div>
        <span aria-hidden="true" className="w-px h-[34px] bg-[#3a3a3a] shrink-0" />
        <div className="flex items-center gap-[6.4px] pl-[7px] pr-[6.4px] shrink-0">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              disabled={a.disabled}
              onClick={() => { triggerHaptic(8); a.onClick(); }}
              className={`h-[43.7px] min-w-[59.2px] px-[11.5px] rounded-full text-[13.9px] whitespace-nowrap shrink-0 disabled:opacity-40 ${a.active ? 'bg-white text-black' : 'bg-[#333] text-white'}`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
  return createPortal(bar, document.body);
}
