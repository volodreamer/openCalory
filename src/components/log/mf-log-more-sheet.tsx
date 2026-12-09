'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarDays, CheckCircle2, ChevronUp, Copy, FileText, Hourglass, ListChecks, RotateCcw, Trash2, X,
} from 'lucide-react';
import { useLogUiStore } from '@/stores/log-ui-store';
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { DiaryViewMode } from './diary-entries-view';

/** MacroFactor-style switch: outlined pill with a knob. */
export function MfSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => { triggerHaptic(6); onChange(!checked); }}
      className={`relative w-[3.25rem] h-8 rounded-full border-2 transition-colors shrink-0 ${checked ? 'bg-white border-white' : 'bg-[#3a3a3a] border-[#8a8a8a]'}`}
    >
      <span className={`absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full transition-all ${checked ? 'left-[1.45rem] bg-black' : 'left-1 bg-[#9a9a9a]'}`} />
    </button>
  );
}

const noopSubscribe = () => () => {};

/** Full-height bottom sheet shell shared by the ⋮ menu and Nutrition Overview. */
export function MfBottomSheet({ open, title, onClose, children, testId }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; testId?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const isTest = isTestEnvironment();
  // True only in the browser (portals need document.body).
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  // Portal to <body> so the sheet sits above the bottom bar (page wrappers create stacking contexts).
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="mf-sheet"
          initial={isTest ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={isTest ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 bg-black/60 flex flex-col justify-end"
          onClick={onClose}
          data-no-day-swipe
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            data-testid={testId}
            initial={isTest ? false : { y: '100%' }}
            animate={{ y: 0 }}
            exit={isTest ? undefined : { y: '100%' }}
            transition={{ duration: 0.28, ease: EASE_EXPRESSIVE }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#1f1f1f] rounded-t-[1.75rem] max-h-[88dvh] flex flex-col pb-[env(safe-area-inset-bottom)] sm:max-w-lg sm:mx-auto sm:w-full"
          >
            <div className="pt-2.5 flex justify-center"><span className="w-11 h-1.5 rounded-full bg-[#555]" aria-hidden="true" /></div>
            <div className="relative flex items-center justify-center h-14 border-b-2 border-[#333]">
              <button type="button" onClick={onClose} aria-label="Close" className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 text-foreground">
                <X className="w-6 h-6" aria-hidden="true" />
              </button>
              <h2 className="text-[1.375rem] font-bold text-foreground">{title}</h2>
            </div>
            <div className="overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function Row({ icon: Icon, label, onClick, right, ariaLabel }: { icon: React.ComponentType<{ className?: string }>; label: string; onClick?: () => void; right?: React.ReactNode; ariaLabel?: string }) {
  const inner = (
    <>
      <Icon className="w-6 h-6 text-foreground shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0 py-5 border-b border-[#333] flex items-center justify-between gap-3 text-[1.1875rem] text-foreground text-left">
        <span className="truncate">{label}</span>
        {right}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" aria-label={ariaLabel} onClick={() => { triggerHaptic(8); onClick(); }} className="w-full flex items-center gap-5 pl-6 pr-4">
      {inner}
    </button>
  ) : (
    <div className="w-full flex items-center gap-5 pl-6 pr-4">{inner}</div>
  );
}

export interface MfLogMoreSheetProps {
  hasEntries: boolean;
  yesterdayCount: number;
  viewMode: DiaryViewMode;
  onViewMode: (m: DiaryViewMode) => void;
  onNutritionOverview: () => void;
  onCopyDayTo: () => void;
  onCopyFromDate: () => void;
  onCopyYesterday: () => void;
  onSelect: () => void;
  onSelectAll: () => void;
  onClearDay: () => void;
}

export function MfLogMoreSheet(props: MfLogMoreSheetProps) {
  const open = useLogUiStore((s) => s.moreSheetOpen);
  const setOpen = useLogUiStore((s) => s.setMoreSheetOpen);
  const prefs = useLogUiStore((s) => s.prefs);
  const setPref = useLogUiStore((s) => s.setPref);
  const close = () => setOpen(false);
  const run = (fn: () => void) => () => { close(); fn(); };

  return (
    <MfBottomSheet open={open} title="More" onClose={close} testId="log-more-sheet">
      <div className="px-6 pt-4 pb-1 flex items-center justify-between gap-3">
        <span className="text-[1.0625rem] text-muted-foreground">Day view</span>
        <SegmentedControl
          role="group"
          ariaLabel="Diary view mode"
          dataTestId="diary-view-toggle"
          value={props.viewMode}
          onChange={(m) => { triggerHaptic(6); props.onViewMode(m); }}
          className="bg-[#333] p-1"
          buttonClassName="px-4 py-1.5 text-[0.9375rem]"
          options={[
            { value: 'timeline', label: 'Timeline' },
            { value: 'meals', label: 'Meals' },
          ]}
        />
      </div>
      <Row icon={FileText} label="Nutrition Overview" onClick={run(props.onNutritionOverview)} />
      {props.hasEntries && <Row icon={Copy} label="Copy Day" onClick={run(props.onCopyDayTo)} ariaLabel="Copy Day" />}
      <Row icon={CalendarDays} label="Copy From Date" onClick={run(props.onCopyFromDate)} ariaLabel="Copy From Date" />
      {props.yesterdayCount > 0 && (
        <Row icon={RotateCcw} label={`Copy Yesterday (${props.yesterdayCount})`} onClick={run(props.onCopyYesterday)} ariaLabel="Copy Yesterday" />
      )}
      {props.hasEntries && <Row icon={ListChecks} label="Select" onClick={run(props.onSelect)} ariaLabel="Select" />}
      {props.hasEntries && <Row icon={CheckCircle2} label="Select All" onClick={run(props.onSelectAll)} ariaLabel="Select All" />}
      {props.hasEntries && <Row icon={Trash2} label="Clear Day" onClick={run(props.onClearDay)} ariaLabel="Clear Day" />}
      <Row icon={ChevronUp} label="Hide Food Details" right={<MfSwitch label="Hide Food Details" checked={prefs.hideFoodDetails} onChange={(v) => setPref('hideFoodDetails', v)} />} />
      <Row icon={Hourglass} label="Hide Empty Hours" right={<MfSwitch label="Hide Empty Hours" checked={prefs.hideEmptyHours} onChange={(v) => setPref('hideEmptyHours', v)} />} />
      <div className="h-4" />
    </MfBottomSheet>
  );
}
