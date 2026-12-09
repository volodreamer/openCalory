'use client';

import React, { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '@/lib/motion';

const THRESHOLD = 68;
const MAX_PULL = 120;
const HOLD = 64;

/**
 * Pull down at the top of any page to refresh, MacroFactor style. The page content
 * slides down while anything marked `data-ptr-pin` (the title bar) stays where it is,
 * and a spinner shows in the gap underneath it.
 *
 * Gestures that start in dialogs, sheets, inputs or `data-no-ptr` areas are ignored.
 */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: React.ReactNode }) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [spinnerTop, setSpinnerTop] = useState(0);
  const state = useRef({ startY: 0, startX: 0, active: false, decided: false, pull: 0, refreshing: false });
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => { onRefreshRef.current = onRefresh; }, [onRefresh]);

  useEffect(() => {
    const root = document.documentElement;
    const setOffset = (px: number) => {
      state.current.pull = px;
      setPull(px);
      root.style.setProperty('--ptr-offset', `${px}px`);
      root.classList.toggle('ptr-active', px > 0);
    };

    const pinBottom = () => {
      const pin = contentRef.current?.querySelector<HTMLElement>('[data-ptr-pin]');
      if (!pin) return 0;
      return Math.max(0, pin.getBoundingClientRect().bottom);
    };

    const onStart = (e: TouchEvent) => {
      const s = state.current;
      if (s.refreshing || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (!target || !contentRef.current?.contains(target)) return;
      if (target.closest('[role="dialog"], [data-no-ptr], input, textarea, select, [contenteditable="true"]')) return;
      if (window.scrollY > 0) return;
      // An inner scroller that isn't at its top keeps the gesture.
      for (let el: HTMLElement | null = target; el && el !== contentRef.current; el = el.parentElement) {
        if (el.scrollTop > 0) return;
      }
      s.startY = e.touches[0].clientY;
      s.startX = e.touches[0].clientX;
      s.active = true;
      s.decided = false;
      setSpinnerTop(pinBottom());
    };

    const onMove = (e: TouchEvent) => {
      const s = state.current;
      if (!s.active) return;
      const dy = e.touches[0].clientY - s.startY;
      const dx = e.touches[0].clientX - s.startX;
      if (!s.decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.decided = true;
        // Sideways swipes (day navigation, carousels) and upward scrolls aren't pulls.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) { s.active = false; return; }
      }
      if (dy <= 0) { setOffset(0); return; }
      if (e.cancelable) e.preventDefault();
      root.classList.add('ptr-dragging');
      const eased = Math.min(MAX_PULL, dy * 0.5);
      if (s.pull < THRESHOLD && eased >= THRESHOLD) triggerHaptic(8);
      setOffset(eased);
    };

    const onEnd = () => {
      const s = state.current;
      if (!s.active) return;
      s.active = false;
      root.classList.remove('ptr-dragging');
      if (s.pull >= THRESHOLD) {
        s.refreshing = true;
        setRefreshing(true);
        setOffset(HOLD);
        const started = Date.now();
        void Promise.resolve(onRefreshRef.current())
          .catch(() => {})
          .finally(() => {
            // Keep the spinner up long enough to be seen.
            const wait = Math.max(0, 600 - (Date.now() - started));
            window.setTimeout(() => {
              s.refreshing = false;
              setRefreshing(false);
              setOffset(0);
            }, wait);
          });
      } else {
        setOffset(0);
      }
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      root.classList.remove('ptr-active', 'ptr-dragging');
      root.style.removeProperty('--ptr-offset');
    };
  }, []);

  const progress = Math.min(1, pull / THRESHOLD);
  return (
    <>
      {(pull > 0 || refreshing) && (
        <div
          aria-hidden={!refreshing}
          role={refreshing ? 'status' : undefined}
          aria-label={refreshing ? 'Refreshing' : undefined}
          className="fixed left-0 right-0 z-30 flex justify-center pointer-events-none"
          style={{ top: spinnerTop + Math.max(0, pull / 2 - 14) }}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            className={refreshing ? 'animate-spin' : undefined}
            style={{ opacity: refreshing ? 1 : progress, transform: refreshing ? undefined : `rotate(${pull * 3}deg)` }}
          >
            {Array.from({ length: 8 }, (_, i) => (
              <line
                key={i}
                x1="14" y1="3.5" x2="14" y2="8.5"
                stroke="#9a9a9a"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity={refreshing ? 0.3 + (i / 8) * 0.7 : i / 8 < progress ? 1 : 0.15}
                transform={`rotate(${i * 45} 14 14)`}
              />
            ))}
          </svg>
        </div>
      )}
      <div ref={contentRef} data-ptr-content className="flex-1 flex flex-col w-full">
        {children}
      </div>
    </>
  );
}
