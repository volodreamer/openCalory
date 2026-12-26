export type NutritionBasis = 'per100g' | 'per100ml' | 'perServing';

export interface MacroNutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface Micronutrients {
  sodiumMg?: number;
  potassiumMg?: number;
  calciumMg?: number;
  ironMg?: number;
  magnesiumMg?: number;
  zincMg?: number;
  vitaminAMcg?: number;
  vitaminCMg?: number;
  vitaminDMcg?: number;
  vitaminB6Mg?: number;
  vitaminB12Mcg?: number;
  folateMcg?: number;
  sugarG?: number;
  addedSugarG?: number;
  saturatedFatG?: number;
  cholesterolMg?: number;
  caffeineMg?: number;
  alcoholG?: number;
  [key: string]: number | undefined;
}

export type FoodSource =
  | 'staple'
  | 'usda'
  | 'off'
  | 'catalog'
  | 'fatsecret'
  | 'edamam'
  | 'nutritionix'
  | 'custom_barcode'
  | 'custom_food'
  | 'ai_scan'
  | 'quick_add'
  | 'recipe';

export interface FoodLogEntry {
  id: string;
  date: string;
  mealSlot?: string;
  foodId: string;
  name: string;
  source: FoodSource;
  amount: number;
  unit: string;
  nutritionSnapshot: MacroNutrients & { micros: Micronutrients };
  note?: string;
  createdAt: number;
}

export interface FoodServingOption {
  id: string;
  label: string;          // e.g. "pc (136g)", "pack (80g)", "cup (158g)", "g"
  unit: string;           // e.g. "pc", "pack", "cup", "slice", "serving", "g", "ml"
  grams: number;          // gram weight of 1 unit (or 1 for 'g'/'ml')
  defaultAmount?: number; // e.g. 1 for 'pc', 100 for 'g'
}

export interface FoodItem {
  id: string;
  barcode?: string | null;
  source:
    | 'staple'
    | 'usda'
    | 'off'
    | 'catalog'
    | 'fatsecret'
    | 'edamam'
    | 'nutritionix'
    | 'custom_barcode'
    | 'custom_food';
  accuracyTier?: 1 | 2 | 3 | 4;
  category?: string;
  aliases?: string[];
  name: string;
  brand?: string;
  region?: string;
  basis: NutritionBasis;
  servingSize: number;
  servingUnit: string;
  servingWeightGrams?: number;
  servingOptions?: FoodServingOption[];
  nutrientsPerBasis: MacroNutrients;
  micronutrientsPerBasis: Micronutrients;
  updatedAt: number;
}

export interface CustomRecipeIngredient {
  foodId: string;
  name: string;
  amount: number;
  unit: string;
  nutritionSnapshot: MacroNutrients & { micros: Micronutrients };
  gramWeight?: number;
  gramsPerUnit?: number;
  servingSize?: number;
  baseBasis?: NutritionBasis;
  baseNutrients?: MacroNutrients;
  baseMicros?: Micronutrients;
}

export interface CustomRecipe {
  id: string;
  name: string;
  ingredients: CustomRecipeIngredient[];
  basis: 'per100g' | 'perServing';
  totalGrams: number;
  cookedWeightGrams?: number | null;
  nutrientsPerBasis: MacroNutrients;
  micronutrientsPerBasis: Micronutrients;
  defaultServings: number;
  createdAt: number;
}

export interface WeightLogEntry {
  id: string;
  date: string;
  weightKg: number;
  note?: string;
  source: 'manual' | 'apple_health';
  recordedAt: string;
  createdAt: number;
  updatedAt: number;
}

export interface GoalHistoryEntry {
  startedAt: number;
  endedAt?: number;
  /** Trend weight when the goal started / ended, kg. */
  startKg: number;
  endKg?: number;
  goalKg: number;
  ratePct: number;
  direction: 'lose' | 'maintain' | 'gain';
}

/** One body measurement on one day: body fat %, or a tape measurement in cm. */
export interface BodyMetricEntry {
  id: string;
  date: string;
  /** e.g. 'bodyFat', 'waist', 'hips' — see BODY_METRICS in lib/body-metrics. */
  kind: string;
  /** Percent for body fat, centimetres for tape measurements. */
  value: number;
  createdAt: number;
  updatedAt: number;
}

export interface PinnedFood {
  id: string;
  kind: 'food' | 'recipe';
  refId: string;
  pinnedAt: number;
}

export type SyncTableName =
  | 'foodLogs'
  | 'foodsCache'
  | 'customRecipes'
  | 'userGoals'
  | 'weightLogs'
  | 'pinnedFoods'
  | 'bodyMetrics';

export interface SyncTombstone {
  id: string;
  tableName: SyncTableName;
  recordId: string;
  deletedAt: number;
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface DailyMacroTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export interface MealSlotConfig {
  id: string;
  name: string;
  weightPct: number;
}

export type UnitSystem = 'metric' | 'imperial';

export interface UserProfile {
  sex: 'male' | 'female';
  age: number;
  weightKg: number;
  heightCm: number;
  activityMultiplier: number;
  goalDeltaKcal: number;
  proteinPerKg: number;
  dietaryPreferences?: string[];
  allergies?: string[];
  dietaryNote?: string;
}

export interface UserGoals {
  id: 'active';
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  micronutrientTargets: Record<string, number>;
  mealSlots?: MealSlotConfig[];
  targetMode?: 'calculator' | 'custom';
  goalDeltaKcal?: number;
  weeklyCyclingEnabled?: boolean;
  weeklySchedule?: Record<WeekdayKey, DailyMacroTargets>;
  weightUnit?: 'kg' | 'lb';
  unitSystem?: UnitSystem;
  onboardingCompletedAt?: number;
  onboardingDismissedAt?: number;
  lastCheckInAt?: number;
  lastCheckInDismissedAt?: number;
  /** Days marked as partially logged in a check-in: left out of the expenditure estimate. */
  tdeeExcludedDays?: string[];
  /** Days confirmed as complete in a check-in: always counted, even if low. */
  tdeeCompleteDays?: string[];
  /** Days marked as fasting: a tracked day with 0 kcal, counted in the expenditure estimate. */
  fastingDays?: string[];
  profile?: UserProfile;
  /** Day of the week check-ins happen: 0 = Sunday … 6 = Saturday. Default Monday (1). */
  checkInWeekday?: number;
  /** Goal planner: the weight to reach, in kg. */
  goalWeightKg?: number;
  /** Goal planner: planned change per week as % of body weight (always positive; direction comes from goal vs current). */
  goalRatePctPerWeek?: number;
  /** When the current goal was set (epoch ms). */
  goalSetAt?: number;
  /** Every goal set with the planner, oldest first; the last one without endedAt is current. */
  goalHistory?: GoalHistoryEntry[];
  updatedAt: number;
}
