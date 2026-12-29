import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTemplate: vi.fn(),
  getExercisesBySlugs: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  getSession: vi.fn(),
  getLastFinishedWith: vi.fn(),
  getTemplates: vi.fn(),
  getActiveSession: vi.fn(),
  getFinishedSessions: vi.fn(),
  getFinishedSessionsWith: vi.fn(),
  getSessionsInRange: vi.fn(),
  getPreferences: vi.fn(),
  TemplateBuilder: () => null,
  SessionLogger: () => null,
  WorkoutRecord: () => null,
  LocalDaySync: ({ path, today }: { path: string; today: string }) => `synced ${path} to ${today}`,
  StartWorkoutButton: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { email: "user@example.com" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock("@/lib/datalayer", () => ({
  WorkoutTemplateData: function WorkoutTemplateData() {
    return { getTemplate: mocks.getTemplate, getTemplates: mocks.getTemplates };
  },
  WorkoutSessionData: function WorkoutSessionData() {
    return {
      getSession: mocks.getSession,
      getLastFinishedWith: mocks.getLastFinishedWith,
      getActiveSession: mocks.getActiveSession,
      getFinishedSessions: mocks.getFinishedSessions,
      getFinishedSessionsWith: mocks.getFinishedSessionsWith,
      getSessionsInRange: mocks.getSessionsInRange,
    };
  },
  ExerciseData: function ExerciseData() {
    return { getExercisesBySlugs: mocks.getExercisesBySlugs };
  },
  UserPreferencesData: function UserPreferencesData() {
    return { getPreferences: mocks.getPreferences };
  },
}));
vi.mock("@/components/workouts/TemplateBuilder", () => ({ TemplateBuilder: mocks.TemplateBuilder }));
vi.mock("@/components/workouts/SessionLogger", () => ({ SessionLogger: mocks.SessionLogger }));
vi.mock("@/components/workouts/WorkoutRecord", () => ({ WorkoutRecord: mocks.WorkoutRecord }));
vi.mock("@/components/workouts/LocalDaySync", () => ({ LocalDaySync: mocks.LocalDaySync }));
vi.mock("@/components/workouts/StartWorkoutButton", () => ({ StartWorkoutButton: mocks.StartWorkoutButton }));

import TemplatePage from "@/app/workouts/templates/[id]/page";
import SessionPage from "@/app/workouts/session/[id]/page";
import WorkoutsPage from "@/app/workouts/page";
import WorkoutHistoryPage from "@/app/workouts/history/page";
import ExerciseProgressPage from "@/app/workouts/exercise/[slug]/page";
import WeeklySummaryPage from "@/app/workouts/week/page";
import { renderToStaticMarkup } from "react-dom/server";
import { toKg } from "@/lib/workouts/units";

const ID = "64b7f0c2a1b2c3d4e5f60718";
const open = (id: string) => TemplatePage({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("template page", () => {
  it("an id that isn't an ObjectId is not found, without a lookup", async () => {
    await expect(open("not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getTemplate).not.toHaveBeenCalled();
  });

  it("a template that is missing or another user's is not found", async () => {
    mocks.getTemplate.mockResolvedValueOnce(null);
    await expect(open(ID)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getTemplate).toHaveBeenCalledWith("user@example.com", ID);
  });

  it("opens the signed-in user's template in the builder with exercise names", async () => {
    mocks.getTemplate.mockResolvedValueOnce({
      name: "Push day",
      exercises: [{ exerciseSlug: "bench", targetSets: 3 }],
    });
    mocks.getExercisesBySlugs.mockResolvedValueOnce([{ slug: "bench", name: "Bench Press" }]);

    const page = (await open(ID)) as ReactElement<Record<string, unknown>>;

    expect(mocks.getExercisesBySlugs).toHaveBeenCalledWith("user@example.com", ["bench"]);
    expect(page.type).toBe(mocks.TemplateBuilder);
    expect(page.props.saved).toEqual({
      id: ID,
      name: "Push day",
      exercises: [{ exerciseSlug: "bench", exerciseName: "Bench Press", targetSets: 3 }],
    });
  });
});

describe("session page", () => {
  const openSession = (id: string, search: { edit?: string } = {}) =>
    SessionPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(search) });
  const done = { weightKg: 60, reps: 8, completed: true };
  const skipped = { weightKg: 70, reps: 5, completed: false };
  const bench = { exerciseSlug: "bench", exerciseName: "Bench Press", sets: [{ completed: false }] };
  const dips = { exerciseSlug: "dips", exerciseName: "Dips", sets: [] };

  it("an id that isn't an ObjectId is not found, without a lookup", async () => {
    await expect(openSession("not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("a session that is missing or another user's is not found", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    await expect(openSession(ID)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getSession).toHaveBeenCalledWith("user@example.com", ID);
  });

  it("a finished session opens read-only, without looking up last time's sets", async () => {
    const finished = { name: "Push day", exercises: [bench], finishedAt: new Date() };
    mocks.getSession.mockResolvedValueOnce(finished);

    const page = (await openSession(ID)) as ReactElement<Record<string, unknown>>;

    expect(page.type).toBe(mocks.WorkoutRecord);
    expect(page.props).toEqual({ workout: finished });
    expect(mocks.getLastFinishedWith).not.toHaveBeenCalled();
  });

  it("a finished session with ?edit=1 opens in the logger for editing, with no last-time sets", async () => {
    const startedAt = new Date("2026-12-27T10:00:00Z");
    mocks.getSession.mockResolvedValueOnce({ name: "Push day", startedAt, exercises: [bench], finishedAt: new Date() });

    const page = (await openSession(ID, { edit: "1" })) as ReactElement<Record<string, unknown>>;

    expect(page.type).toBe(mocks.SessionLogger);
    expect(page.props).toEqual({ sessionId: ID, name: "Push day", startedAt, initialExercises: [bench], initialLastSets: {}, editing: true });
    expect(mocks.getLastFinishedWith).not.toHaveBeenCalled();
  });

  it("?edit=1 on a workout still in progress is just the live logger", async () => {
    mocks.getSession.mockResolvedValueOnce({ name: "Push day", exercises: [] });

    const page = (await openSession(ID, { edit: "1" })) as ReactElement<Record<string, unknown>>;

    expect(page.props.editing).toBe(false);
  });

  it("opens the user's session with last time's completed sets per exercise, looked up once each", async () => {
    const startedAt = new Date("2026-12-27T10:00:00Z");
    mocks.getSession.mockResolvedValueOnce({ name: "Push day", startedAt, exercises: [bench, dips, bench] });
    mocks.getLastFinishedWith
      .mockResolvedValueOnce({ exercises: [dips, { ...bench, sets: [done, skipped] }] })
      .mockResolvedValueOnce(null);

    const page = (await openSession(ID)) as ReactElement<Record<string, unknown>>;

    expect(mocks.getLastFinishedWith).toHaveBeenCalledWith("user@example.com", "bench");
    expect(mocks.getLastFinishedWith).toHaveBeenCalledWith("user@example.com", "dips");
    expect(mocks.getLastFinishedWith).toHaveBeenCalledTimes(2);
    expect(page.type).toBe(mocks.SessionLogger);
    expect(page.props).toEqual({
      sessionId: ID,
      name: "Push day",
      startedAt,
      initialExercises: [bench, dips, bench],
      initialLastSets: { bench: [done], dips: [] },
      editing: false,
    });
  });
});

describe("workouts home", () => {
  const template = { _id: ID, name: "Push day", exercises: [] };
  const starts = (html: string) => [...html.matchAll(/data-start="([^"]*)"/g)].map(([, label]) => label);

  beforeEach(() => {
    mocks.StartWorkoutButton.mockImplementation(({ label, templateId }: { label: string; templateId?: string }) => (
      <i data-start={`${label}:${templateId ?? ""}`} />
    ));
    mocks.getTemplates.mockResolvedValue([template]);
  });

  it("with no workout in progress, offers a quick workout and starting each template", async () => {
    mocks.getActiveSession.mockResolvedValueOnce(null);

    const html = renderToStaticMarkup(await WorkoutsPage());

    expect(mocks.getActiveSession).toHaveBeenCalledWith("user@example.com");
    expect(starts(html)).toEqual(["Quick workout:", `Start:${ID}`]);
    expect(html).not.toContain("in progress");
  });

  it("with a workout in progress, links to resume it instead of starting another", async () => {
    mocks.getActiveSession.mockResolvedValueOnce({ _id: "open1", name: "Leg day" });

    const html = renderToStaticMarkup(await WorkoutsPage());

    expect(html).toMatch(/href="\/workouts\/session\/open1"[^>]*>Leg day in progress/);
    expect(starts(html)).toEqual([]);
  });

  it("links to the workout history and this week's summary", async () => {
    mocks.getActiveSession.mockResolvedValueOnce(null);
    const html = renderToStaticMarkup(await WorkoutsPage());
    expect(html).toMatch(/href="\/workouts\/history"[^>]*>History</);
    expect(html).toMatch(/href="\/workouts\/week"[^>]*>This week</);
  });
});

describe("workout history", () => {
  const STARTED = new Date("2026-12-26T10:00:00Z");
  const workout = (id: string, name: string, date: string) => ({
    _id: id,
    name,
    date,
    startedAt: STARTED,
    finishedAt: new Date("2026-12-26T10:40:00Z"),
    exercises: [{ exerciseSlug: "bench", exerciseName: "Bench Press", sets: [{ weightKg: 100, reps: 5, completed: true }] }],
  });

  it("lists the user's last 100 finished workouts by week, newest first, each linking to its record", async () => {
    mocks.getFinishedSessions.mockResolvedValueOnce([
      workout("s3", "Legs", "2026-12-26"),
      workout("s2", "Push", "2026-12-21"),
      workout("s1", "Pull", "2026-12-18"),
    ]);

    const html = renderToStaticMarkup(await WorkoutHistoryPage());

    expect(mocks.getFinishedSessions).toHaveBeenCalledWith("user@example.com", 100);
    expect([...html.matchAll(/Week of ([^<]*)/g)].map(([, week]) => week)).toEqual(["Sun, Dec 20", "Sun, Dec 13"]);
    expect([...html.matchAll(/href="\/workouts\/session\/(\w+)"/g)].map(([, id]) => id)).toEqual(["s3", "s2", "s1"]);
    expect(html).toContain("Sat, Dec 26 · 40 min · 1 set · 1102 lb lifted");
  });

  it("says so when nothing is finished yet", async () => {
    mocks.getFinishedSessions.mockResolvedValueOnce([]);
    expect(renderToStaticMarkup(await WorkoutHistoryPage())).toContain("No finished workouts yet.");
  });
});

describe("exercise progress", () => {
  const openExercise = async (slug: string) =>
    renderToStaticMarkup(await ExerciseProgressPage({ params: Promise.resolve({ slug }) }));
  const finished = (id: string, date: string, sets: object[], exerciseName = "Bench Press") => ({
    _id: id,
    date,
    exercises: [{ exerciseSlug: "bench", exerciseName, sets: sets.map((set) => ({ completed: true, ...set })) }],
  });
  const rows = (html: string) =>
    [...html.matchAll(/<tr[^>]*><td[^>]*>(.*?)<\/tr>/g)].map(([, row]) =>
      [...row.matchAll(/>([^<>]+)</g)].map(([, cell]) => cell)
    );

  it("looks up the user's exercise and their last 50 finished sessions with it", async () => {
    mocks.getExercisesBySlugs.mockResolvedValueOnce([{ slug: "bench", name: "Bench Press" }]);
    mocks.getFinishedSessionsWith.mockResolvedValueOnce([]);

    await openExercise("bench");

    expect(mocks.getExercisesBySlugs).toHaveBeenCalledWith("user@example.com", ["bench"]);
    expect(mocks.getFinishedSessionsWith).toHaveBeenCalledWith("user@example.com", "bench", 50);
  });

  it("shows a row per session, newest first, with best set, estimated 1RM and volume in lb, linking to the session", async () => {
    mocks.getExercisesBySlugs.mockResolvedValueOnce([{ slug: "bench", name: "Bench Press" }]);
    mocks.getFinishedSessionsWith.mockResolvedValueOnce([
      finished("s2", "2026-12-26", [{ weightKg: 100, reps: 5 }, { weightKg: 90, reps: 8 }]),
      finished("s1", "2026-12-19", [{ reps: 15 }]),
      finished("s0", "2026-12-12", [{ weightKg: toKg(22.5, "lb"), reps: 10 }]),
    ]);

    const html = await openExercise("bench");

    expect(html).toContain("Bench Press</h1>");
    expect(html).toContain('aria-label="Est. 1RM from 30 lb to 257 lb"'); // the chart over the same sessions
    expect(rows(html)).toEqual([
      ["Sat, Dec 26", "220.5 lb × 5", "257 lb", "2690 lb"],
      ["Sat, Dec 19", "15 reps", "–", "–"],
      ["Sat, Dec 12", "22.5 lb × 10", "30 lb", "225 lb"], // the set as lifted; totals in whole lb
    ]);
    expect([...html.matchAll(/href="\/workouts\/session\/(\w+)"/g)].map(([, id]) => id)).toEqual(["s2", "s1", "s0"]);
  });

  it("names an exercise missing from the library after its latest session", async () => {
    mocks.getExercisesBySlugs.mockResolvedValueOnce([]);
    mocks.getFinishedSessionsWith.mockResolvedValueOnce([finished("s1", "2026-12-19", [{ weightKg: 60, reps: 5 }], "Old Bench")]);

    expect(await openExercise("bench")).toContain("Old Bench</h1>");
  });

  it("says so when the exercise has no finished working sets yet", async () => {
    mocks.getExercisesBySlugs.mockResolvedValueOnce([{ slug: "bench", name: "Bench Press" }]);
    mocks.getFinishedSessionsWith.mockResolvedValueOnce([]);

    expect(await openExercise("bench")).toContain("No finished working sets yet.");
  });

  it("an exercise that is neither in the library nor in the user's history is not found", async () => {
    mocks.getExercisesBySlugs.mockResolvedValueOnce([]);
    mocks.getFinishedSessionsWith.mockResolvedValueOnce([]);

    await expect(openExercise("nope")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("weekly summary", () => {
  const TODAY = new Date(2026, 11, 29, 12); // Tue Dec 29 2026, local time; the week starts Sun Dec 27
  const set = (fields: object) => ({ completed: true, ...fields });
  const workout = (date: string, exercises: object[], finished = true) => ({
    date,
    exercises,
    ...(finished && { finishedAt: new Date() }),
  });
  const bench = { exerciseSlug: "bench", sets: [100, 100, 100].map((weightKg) => set({ weightKg, reps: 5 })) };
  const plank = { exerciseSlug: "plank", sets: [set({ reps: 1 })] };
  const squat = { exerciseSlug: "squat", sets: [set({ weightKg: 140, reps: 5 })] };
  const library = [
    { slug: "bench", primaryMuscles: ["chest"], secondaryMuscles: ["triceps"] },
    { slug: "plank", primaryMuscles: ["abs"], secondaryMuscles: [] },
  ];
  // Each body row's cell texts.
  const rows = (html: string) =>
    [...html.matchAll(/<tr[^>]*>(<td.*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/>([^<>]+)</g)].map(([, cell]) => cell));
  const openWeek = async (search: { today?: string } = {}) =>
    renderToStaticMarkup(await WeeklySummaryPage({ searchParams: Promise.resolve(search) }));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(TODAY);
  });
  afterEach(() => vi.useRealTimers());

  it("looks up the user's sessions from a year back to the end of this week, and their goal", async () => {
    mocks.getSessionsInRange.mockResolvedValueOnce([]);
    mocks.getPreferences.mockResolvedValueOnce(null);

    await openWeek();

    expect(mocks.getSessionsInRange).toHaveBeenCalledWith("user@example.com", "2025-12-28", "2027-01-02");
    expect(mocks.getPreferences).toHaveBeenCalledWith("user@example.com");
  });

  it("shows this week's finished workouts against the goal, the streak, and sets and volume per muscle, most sets first", async () => {
    mocks.getPreferences.mockResolvedValueOnce({ weeklyWorkoutGoal: 2 });
    mocks.getSessionsInRange.mockResolvedValueOnce([
      workout("2026-12-29", [bench], false), // in progress: not counted yet
      workout("2026-12-28", [plank, bench]),
      workout("2026-12-25", [squat]),
      workout("2026-12-21", [squat]),
      workout("2026-12-18", [squat]),
      workout("2026-12-15", [squat]),
    ]);
    mocks.getExercisesBySlugs.mockResolvedValueOnce(library);

    const html = await openWeek();

    expect(html).toContain("Week of Sun, Dec 27");
    expect(html).toMatch(/>1 of 2<\/span>workouts/);
    expect(html).toMatch(/>2<\/span>weeks in a row/); // the last two weeks met the goal; this one isn't over
    expect(mocks.getExercisesBySlugs).toHaveBeenCalledWith("user@example.com", ["plank", "bench"]);
    expect(rows(html)).toEqual([
      ["chest", "3", "3307 lb"],
      ["triceps", "1.5", "1653 lb"], // a helper muscle: half the sets and volume
      ["abs", "1", "–"], // no weight lifted
    ]);
  });

  it("with no preferences and nothing finished this week, uses the default goal of 3 and says so", async () => {
    mocks.getPreferences.mockResolvedValueOnce(null);
    mocks.getSessionsInRange.mockResolvedValueOnce([workout("2026-12-20", [squat])]);

    const html = await openWeek();

    expect(html).toMatch(/>0 of 3<\/span>workouts/);
    expect(html).toMatch(/>0<\/span>weeks in a row/);
    expect(html).toContain("No finished working sets this week yet.");
    expect(mocks.getExercisesBySlugs).not.toHaveBeenCalled();
  });

  it("uses the user's day from ?today= over the server's, when it is a real date", async () => {
    mocks.getPreferences.mockResolvedValue(null);
    mocks.getSessionsInRange.mockResolvedValue([]);

    const html = await openWeek({ today: "2027-01-03" });
    expect(html).toContain("Week of Sun, Jan 3"); // already Sunday for the user
    expect(html).toContain("synced /workouts/week to 2027-01-03"); // the browser checks the day it was rendered for
    expect(mocks.getSessionsInRange).toHaveBeenLastCalledWith("user@example.com", "2026-01-04", "2027-01-09");

    expect(await openWeek({ today: "2027-02-30" })).toContain("Week of Sun, Dec 27"); // not a date: the server's day
  });
});
