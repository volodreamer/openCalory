import { create } from 'zustand';
import type {
  CustomRecipeIngredient,
  FoodLogEntry,
  MacroNutrients,
  Micronutrients,
  WeightLogEntry,
} from '@/types/nutrition';
import type { TransitionDirection } from '@/lib/motion';

export type LogSheetType =
  | 'ai-scan'
  | 'barcode'
  | 'search'
  | 'quick-add'
  | 'weight'
  | 'meal-ideas';

export interface UndoToastItem {
  id: string;
  message: string;
  onUndo: () => Promise<void> | void;
}

export interface AiDraftItem {
  id: string;
  name: string;
  grams: number;
  per100g: MacroNutrients;
  microsPer100g?: Micronutrients;
  verifiedSource: string | null;
  verifiedFoodId?: string;
  /** The dish as served that this ingredient belongs to (AI plate). */
  dish?: { id: string; name: string; quantity: number; unit: string; serving?: { unit: string; grams: number } };
  /** Kitchen measure: grams in one unit, e.g. { unit: 'cup', grams: 158 }. */
  household?: { unit: string; grams: number };
  /** The unit the AI picked (marked in the unit chips). */
  aiUnit?: { unit: string; grams: number };
  /** Food-specific measures from the AI, e.g. large slice = 38 g. */
  measures?: Array<{ unit: string; grams: number }>;
  /** Density in g/ml, for volume units. */
  gPerMl?: number;
}

export interface AiDraft {
  imageDataUrl: string | null;
  contextPrompt: string;
  items: AiDraftItem[];
}

export interface LoggerState {
  activeDate: string;
  dateDirection: TransitionDirection;
  activeMealSlot: string;
  /** Hour (0-23) picked with a timeline "+"; new entries are stamped at that hour until the sheet closes. */
  pendingLogHour: number | null;
  activeSheet: LogSheetType | null;
  searchInitialQuery: string;
  aiDraft: AiDraft | null;
  editingEntry: FoodLogEntry | null;
  /** Entry open in the MacroFactor-style food detail sheet. */
  viewingEntry: FoodLogEntry | null;
  editingWeight: WeightLogEntry | null;
  recipeSeedIngredients: CustomRecipeIngredient[] | null;
  undoToast: UndoToastItem | null;
  isCommandPaletteOpen: boolean;
  isOnboardingOpen: boolean;
  syncAuthLocked: boolean;
  openSheet: (sheet: LogSheetType, mealSlot?: string) => void;
  openSheetAtHour: (sheet: LogSheetType, hour: number) => void;
  closeSheet: () => void;
  setSearchInitialQuery: (query: string) => void;
  setActiveDate: (date: string) => void;
  setActiveMealSlot: (slot: string) => void;
  setAiDraft: (draft: AiDraft | null) => void;
  resetDraft: () => void;
  setEditingEntry: (entry: FoodLogEntry | null) => void;
  setViewingEntry: (entry: FoodLogEntry | null) => void;
  setEditingWeight: (entry: WeightLogEntry | null) => void;
  setRecipeSeedIngredients: (ingredients: CustomRecipeIngredient[] | null) => void;
  openRecipeBuilderWithIngredients: (ingredients: CustomRecipeIngredient[]) => void;
  showUndoToast: (item: Omit<UndoToastItem, 'id'>) => void;
  dismissUndoToast: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  openOnboarding: () => void;
  closeOnboarding: () => void;
  setSyncAuthLocked: (locked: boolean) => void;
}

export function getTodayIsoDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatHumanDate(iso: string): string {
  const parts = (iso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  const [y, m, day] = parts;
  const dateObj = new Date(y, m - 1, day);
  const monthName = dateObj.toLocaleDateString('en-US', { month: 'short' });
  const todayIso = getTodayIsoDate();
  if (iso === todayIso) {
    return `Today, ${monthName} ${day}`;
  }
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yestIso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
  if (iso === yestIso) {
    return `Yesterday, ${monthName} ${day}`;
  }
  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
  return `${dayName}, ${monthName} ${day}`;
}

export const useLoggerStore = create<LoggerState>((set) => ({
  activeDate: getTodayIsoDate(),
  dateDirection: null,
  activeMealSlot: 'log',
  pendingLogHour: null,
  activeSheet: null,
  searchInitialQuery: '',
  aiDraft: null,
  editingEntry: null,
  viewingEntry: null,
  editingWeight: null,
  recipeSeedIngredients: null,
  undoToast: null,
  isCommandPaletteOpen: false,
  isOnboardingOpen: false,
  syncAuthLocked: false,
  openSheet: (sheet, mealSlot) =>
    set((state) => ({
      activeSheet: sheet,
      activeMealSlot: mealSlot ?? (state.activeMealSlot || 'log'),
      pendingLogHour: null,
    })),
  openSheetAtHour: (sheet, hour) =>
    set({ activeSheet: sheet, activeMealSlot: 'log', pendingLogHour: hour }),
  closeSheet: () =>
    set({
      activeSheet: null,
      searchInitialQuery: '',
      activeMealSlot: 'log',
      pendingLogHour: null,
      editingWeight: null,
    }),
  setSearchInitialQuery: (query) => set({ searchInitialQuery: query }),
  setActiveDate: (date) =>
    set((state) => ({
      activeDate: date,
      dateDirection:
        date > state.activeDate
          ? 'forward'
          : date < state.activeDate
            ? 'backward'
            : null,
    })),
  setActiveMealSlot: (slot) => set({ activeMealSlot: slot }),
  setAiDraft: (draft) => set({ aiDraft: draft }),
  resetDraft: () => set({ aiDraft: null }),
  setEditingEntry: (entry) => set({ editingEntry: entry }),
  setViewingEntry: (entry) => set({ viewingEntry: entry }),
  setEditingWeight: (entry) => set({ editingWeight: entry }),
  setRecipeSeedIngredients: (ingredients) =>
    set({ recipeSeedIngredients: ingredients }),
  openRecipeBuilderWithIngredients: (ingredients) =>
    set({ recipeSeedIngredients: ingredients }),
  showUndoToast: (item) =>
    set({
      undoToast: {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...item,
      },
    }),
  dismissUndoToast: () => set({ undoToast: null }),
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
  openOnboarding: () => set({ isOnboardingOpen: true }),
  closeOnboarding: () => set({ isOnboardingOpen: false }),
  setSyncAuthLocked: (locked) => set({ syncAuthLocked: locked }),
}));
