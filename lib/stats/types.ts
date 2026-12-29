// The stats engine behind Wrapped (docs/design/wrapped.md §4). Sources load a user's records for a
// range and turn them into stats; only `compute` holds the maths, so it is tested without Mongo.

export interface DateRange {
  from: string; // inclusive "YYYY-MM-DD"
  to: string; // inclusive "YYYY-MM-DD"
}

export type StatValue =
  | { kind: "number"; value: number; unit?: string } // 412 meals, 2150 kcal
  | { kind: "text"; value: string } // "Chicken tikka"
  | { kind: "ranking"; items: { label: string; value: number }[] }
  | { kind: "series"; points: { date: string; value: number }[] };

export interface Stat {
  id: string; // "meals.avgCalories": stable, used by cards and tests
  sourceId: string; // "meals"
  title: string; // "Average daily calories"
  value: StatValue;
  basis?: "planned" | "eaten"; // so the UI can say which one it is
  sampleSize: number; // records it was computed from; the UI hides stats with too little data
}

export interface StatsContext {
  userId: string;
  range: DateRange;
  caloricTarget?: number;
}

export interface StatsDataSource<TRecord> {
  id: string; // "meals", "ratings", "recipes", "activity", "workouts"
  label: string;
  /** This user's records in the range. Must filter by userId. */
  load(ctx: StatsContext): Promise<TRecord[]>;
  /** Pure: the same records and context give the same stats. */
  compute(records: TRecord[], ctx: StatsContext): Stat[];
}
