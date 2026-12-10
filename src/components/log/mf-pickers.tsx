'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { getTodayIsoDate } from '@/stores/logger-store';

const ITEM_H = 39.5;
const noopSubscribe = () => () => {};

/** One scroll-snapping wheel column. Items are buttons too, so a tap picks a value. */
function WheelColumn<T extends string | number>({ items, value, onChange, label, render, width }: {
  items: T[]; value: T; onChange: (v: T) => void; label: string; render: (v: T) => string; width: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const index = Math.max(0, items.indexOf(value));

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.abs(el.scrollTop - index * ITEM_H) > 2) el.scrollTop = index * ITEM_H;
  }, [index]);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);

  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_H)));
      if (items[i] !== value) { triggerHaptic(4); onChange(items[i]); }
    }, 90);
  };

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      onScroll={onScroll}
      className="overflow-y-auto overscroll-contain snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: ITEM_H * 5, width, paddingTop: ITEM_H * 2, paddingBottom: ITEM_H * 2 }}
    >
      {items.map((it) => {
        const selected = it === value;
        return (
          <button
            key={String(it)}
            type="button"
            role="option"
            aria-selected={selected}
            onClick={() => { onChange(it); ref.current?.scrollTo({ top: items.indexOf(it) * ITEM_H, behavior: 'smooth' }); }}
            className={`snap-center block w-full text-center tabular-nums text-[17px] ${selected ? 'text-white' : 'text-[#6f6f6f]'}`}
            style={{ height: ITEM_H }}
          >
            {render(it)}
          </button>
        );
      })}
    </div>
  );
}

const HOURS12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

/** 12-hour wheel (hour : minute AM/PM) over a 24-hour value. */
export function MfTimeWheel({ hour, minute, onChange }: { hour: number; minute: number; onChange: (hour: number, minute: number) => void }) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const pm = hour >= 12;
  const to24 = (h: number, isPm: boolean) => (h % 12) + (isPm ? 12 : 0);
  return (
    <div className="relative flex items-center justify-center gap-4" data-no-day-swipe>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-[#4a4a4a]" style={{ height: ITEM_H }} />
      <WheelColumn label="Hour" items={HOURS12} value={h12} onChange={(h) => onChange(to24(h, pm), minute)} render={String} width="4.5rem" />
      <span className="text-[17px] text-white">:</span>
      <WheelColumn label="Minute" items={MINUTES} value={minute} onChange={(m) => onChange(hour, m)} render={(m) => String(m).padStart(2, '0')} width="4.5rem" />
      <WheelColumn label="AM or PM" items={['AM', 'PM']} value={pm ? 'PM' : 'AM'} onChange={(v) => onChange(to24(h12, v === 'PM'), minute)} render={String} width="4.5rem" />
    </div>
  );
}

/** Bottom panel that slides over the page (no title), like MacroFactor's time picker. */
export function MfPickerPanel({ open, label, onClose, children }: { open: boolean; label: string; onClose: () => void; children: React.ReactNode }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!mounted) return null;
  const isTest = isTestEnvironment();
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="mf-picker"
          initial={isTest ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={isTest ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[70] bg-black/50 flex flex-col justify-end"
          onClick={onClose}
          data-no-day-swipe
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            initial={isTest ? false : { y: '100%' }}
            animate={{ y: 0 }}
            exit={isTest ? undefined : { y: '100%' }}
            transition={{ duration: 0.26, ease: EASE_EXPRESSIVE }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#2b2b2b] pt-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:max-w-lg sm:mx-auto sm:w-full sm:rounded-t-[1.5rem]"
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function PanelButtons({ onDone, onCancel, doneLabel = 'Done', disabled = false }: { onDone: () => void; onCancel: () => void; doneLabel?: string; disabled?: boolean }) {
  return (
    <div className="px-4 pt-5 space-y-1">
      <button type="button" disabled={disabled} onClick={() => { triggerHaptic(8); onDone(); }} className="w-full h-[55px] rounded-[10px] bg-white text-black text-[17px] disabled:opacity-40">
        {doneLabel}
      </button>
      <button type="button" onClick={onCancel} className="w-full h-[55px] text-[17px] text-white">Cancel</button>
    </div>
  );
}

export function MfTimeSheet({ open, initial, label = 'Choose time', onDone, onClose }: {
  open: boolean; initial: { hour: number; minute: number }; label?: string;
  onDone: (hour: number, minute: number) => void; onClose: () => void;
}) {
  return (
    <MfPickerPanel open={open} label={label} onClose={onClose}>
      {open && <TimeSheetBody initial={initial} onDone={onDone} onClose={onClose} />}
    </MfPickerPanel>
  );
}

function TimeSheetBody({ initial, onDone, onClose }: { initial: { hour: number; minute: number }; onDone: (h: number, m: number) => void; onClose: () => void }) {
  const [t, setT] = useState(initial);
  return (
    <>
      <MfTimeWheel hour={t.hour} minute={t.minute} onChange={(hour, minute) => setT({ hour, minute })} />
      <PanelButtons onDone={() => onDone(t.hour, t.minute)} onCancel={onClose} />
    </>
  );
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** Month grid; tap days to pick one (single) or several (multi). */
export function MfMonthGrid({ selected, onPick }: { selected: string[]; onPick: (iso: string) => void }) {
  const today = getTodayIsoDate();
  const [month, setMonth] = useState(() => (selected[0] ?? today).slice(0, 7));
  const days = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`;
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const count = new Date(y, m, 0).getDate();
    return [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => offsetIsoDate(first, i))];
  }, [month]);
  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const [y, m] = month.split('-').map(Number);
  const title = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const picked = new Set(selected);
  return (
    <div className="px-4" data-no-day-swipe>
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="w-9 h-9 rounded-full bg-[#383838] flex items-center justify-center"><ChevronLeft className="w-[18px] h-[18px]" aria-hidden="true" /></button>
        <span className="text-[16px] text-white">{title}</span>
        <button type="button" onClick={() => shift(1)} aria-label="Next month" className="w-9 h-9 rounded-full bg-[#383838] flex items-center justify-center"><ChevronRight className="w-[18px] h-[18px]" aria-hidden="true" /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[13px] text-[#8a8a8a] mb-1">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="grid grid-cols-7 gap-y-1">
        {days.map((iso, i) =>
          iso === null ? <span key={`b${i}`} /> : (
            <button
              key={iso}
              type="button"
              aria-pressed={picked.has(iso)}
              aria-label={iso}
              onClick={() => { triggerHaptic(5); onPick(iso); }}
              className="h-10 flex items-center justify-center"
            >
              <span className={`w-9 h-9 rounded-full flex items-center justify-center text-[15px] tabular-nums ${picked.has(iso) ? 'bg-white text-black' : iso === today ? 'border border-[#8a8a8a] text-white' : 'text-white'}`}>
                {Number(iso.slice(8))}
              </span>
            </button>
          )
        )}
      </div>
    </div>
  );
}

/** Pick several dates (Copy → To Dates). */
export function MfDatesSheet({ open, onDone, onClose }: { open: boolean; onDone: (dates: string[]) => void; onClose: () => void }) {
  return (
    <MfPickerPanel open={open} label="Choose dates" onClose={onClose}>
      {open && <DatesBody onDone={onDone} onClose={onClose} />}
    </MfPickerPanel>
  );
}

function DatesBody({ onDone, onClose }: { onDone: (dates: string[]) => void; onClose: () => void }) {
  const [dates, setDates] = useState<string[]>([]);
  return (
    <>
      <MfMonthGrid selected={dates} onPick={(iso) => setDates((d) => (d.includes(iso) ? d.filter((x) => x !== iso) : [...d, iso].sort()))} />
      <PanelButtons disabled={dates.length === 0} doneLabel={dates.length > 1 ? `Done (${dates.length} days)` : 'Done'} onDone={() => onDone(dates)} onCancel={onClose} />
    </>
  );
}

/** Pick a date, then a time (Copy/Move → To Date & Time). */
export function MfDateTimeSheet({ open, initialDate, initialTime, onDone, onClose }: {
  open: boolean; initialDate: string; initialTime: { hour: number; minute: number };
  onDone: (date: string, hour: number, minute: number) => void; onClose: () => void;
}) {
  return (
    <MfPickerPanel open={open} label="Choose date and time" onClose={onClose}>
      {open && <DateTimeBody initialDate={initialDate} initialTime={initialTime} onDone={onDone} onClose={onClose} />}
    </MfPickerPanel>
  );
}

function DateTimeBody({ initialDate, initialTime, onDone, onClose }: {
  initialDate: string; initialTime: { hour: number; minute: number };
  onDone: (date: string, hour: number, minute: number) => void; onClose: () => void;
}) {
  const [date, setDate] = useState(initialDate || offsetIsoDate(getTodayIsoDate(), 0));
  const [t, setT] = useState(initialTime);
  return (
    <>
      <MfMonthGrid selected={[date]} onPick={setDate} />
      <div className="mt-3"><MfTimeWheel hour={t.hour} minute={t.minute} onChange={(hour, minute) => setT({ hour, minute })} /></div>
      <PanelButtons onDone={() => onDone(date, t.hour, t.minute)} onCancel={onClose} />
    </>
  );
}
