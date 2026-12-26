import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTemplate: vi.fn(),
  getExercisesBySlugs: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  TemplateBuilder: () => null,
}));

vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { email: "user@example.com" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("@/lib/datalayer", () => ({
  WorkoutTemplateData: function WorkoutTemplateData() {
    return { getTemplate: mocks.getTemplate };
  },
  ExerciseData: function ExerciseData() {
    return { getExercisesBySlugs: mocks.getExercisesBySlugs };
  },
}));
vi.mock("@/components/workouts/TemplateBuilder", () => ({ TemplateBuilder: mocks.TemplateBuilder }));

import TemplatePage from "@/app/workouts/templates/[id]/page";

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
