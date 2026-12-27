import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  TemplateBuilder: () => null,
  SessionLogger: () => null,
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
    };
  },
  ExerciseData: function ExerciseData() {
    return { getExercisesBySlugs: mocks.getExercisesBySlugs };
  },
}));
vi.mock("@/components/workouts/TemplateBuilder", () => ({ TemplateBuilder: mocks.TemplateBuilder }));
vi.mock("@/components/workouts/SessionLogger", () => ({ SessionLogger: mocks.SessionLogger }));
vi.mock("@/components/workouts/StartWorkoutButton", () => ({ StartWorkoutButton: mocks.StartWorkoutButton }));

import TemplatePage from "@/app/workouts/templates/[id]/page";
import SessionPage from "@/app/workouts/session/[id]/page";
import WorkoutsPage from "@/app/workouts/page";
import { renderToStaticMarkup } from "react-dom/server";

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
  const openSession = (id: string) => SessionPage({ params: Promise.resolve({ id }) });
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

  it("a finished session goes back to /workouts", async () => {
    mocks.getSession.mockResolvedValueOnce({ name: "Push day", exercises: [bench], finishedAt: new Date() });
    await expect(openSession(ID)).rejects.toThrow("NEXT_REDIRECT /workouts");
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
});
