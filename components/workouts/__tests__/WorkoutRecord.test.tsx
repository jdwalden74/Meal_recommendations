import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkoutRecord } from "@/components/workouts/WorkoutRecord";

const workout = {
  _id: new ObjectId("64b7f0c2a1b2c3d4e5f60718"),
  userId: "user@example.com",
  name: "Push day",
  date: "2026-12-26",
  startedAt: new Date("2026-12-26T10:00:00Z"),
  finishedAt: new Date("2026-12-26T10:52:00Z"),
  exercises: [
    {
      exerciseSlug: "bench",
      exerciseName: "Bench Press",
      sets: [
        { weightKg: 20, enteredUnit: "lb" as const, enteredWeight: 45, reps: 10, isWarmup: true, completed: true },
        { weightKg: 60, enteredUnit: "kg" as const, enteredWeight: 60, reps: 8, completed: true },
        { weightKg: 70, reps: 5, completed: false },
      ],
    },
    { exerciseSlug: "dips", exerciseName: "Dips", sets: [{ reps: 12, completed: true }] },
    { exerciseSlug: "flyes", exerciseName: "Cable Fly", sets: [{ weightKg: 15, reps: 12, completed: false }] },
  ],
};

const render = () => renderToStaticMarkup(<WorkoutRecord workout={workout} />);
const setsOf = (html: string, name: string) =>
  [...html.split(`>${name}</a></h2>`)[1].split("</section>")[0].matchAll(/<li>(.*?)<\/li>/g)].map(([, set]) => set);

describe("WorkoutRecord", () => {
  it("heads the record with the name, day and the finish summary of working sets", () => {
    const html = render();
    expect(html).toContain("Push day</h1>");
    expect(html).toContain("Sat, Dec 26 · 52 min · 2 sets · 1058 lb lifted");
    expect(html).toContain('href="/workouts/history"');
  });

  it.each([
    ["Bench Press", ["45 lb × 10 (warm-up)", "60 kg × 8"]],
    ["Dips", ["12 reps"]],
  ])("lists %s's ticked sets in the unit they were entered in", (name, sets) => {
    expect(setsOf(render(), name)).toEqual(sets);
  });

  it("marks an exercise with no ticked sets as not done", () => {
    expect(render()).toMatch(/Cable Fly<\/a><\/h2><p[^>]*>Not done</);
  });

  it("links each exercise to its progress page", () => {
    expect([...render().matchAll(/href="\/workouts\/exercise\/(\w+)"/g)].map(([, slug]) => slug)).toEqual(["bench", "dips", "flyes"]);
  });

  it("links to editing the workout", () => {
    expect(render()).toMatch(/href="\/workouts\/session\/64b7f0c2a1b2c3d4e5f60718\?edit=1"[^>]*>Edit</);
  });

  it("offers no way to change anything in place", () => {
    expect(render()).not.toMatch(/<(button|input)/);
  });
});
