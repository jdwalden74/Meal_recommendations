import { afterEach, describe, expect, it, vi } from "vitest";
import { cardLines, shareOrDownload } from "@/lib/stats/cardImage";
import type { Stat } from "@/lib/stats/types";
import type { WrappedCard } from "@/lib/stats/wrappedScript";

const stat = (id: string, title: string, value: Stat["value"]): Stat => ({ id, sourceId: "meals", title, value, sampleSize: 10 });

describe("cardLines", () => {
  it("lists the card title, then each stat's title, value and change", () => {
    const card: WrappedCard = {
      id: "intro",
      title: "Your meals",
      section: "fun",
      stats: [
        { stat: stat("meals.daysEaten", "Days with meals", { kind: "number", value: 300, unit: "days" }), change: -12 },
        { stat: stat("ratings.favourite", "Favourite meal", { kind: "text", value: "Pasta" }) },
      ],
    };

    expect(cardLines(card)).toEqual([
      { text: "Your meals", size: "title" },
      { text: "Days with meals", size: "label" },
      { text: "300 days", size: "value" },
      { text: "−12 days vs. previous period", size: "label" },
      { text: "Favourite meal", size: "label" },
      { text: "Pasta", size: "value" },
    ]);
  });

  it("numbers a ranking's first 5 items", () => {
    const items = ["Oats", "Pasta", "Soup", "Curry", "Salad", "Toast"].map((label, i) => ({ label, value: 1000 * (6 - i) }));
    const card: WrappedCard = { id: "topMeals", title: "Go-to meals", section: "fun", stats: [{ stat: stat("meals.topMeals", "Most eaten meals", { kind: "ranking", items }) }] };

    expect(cardLines(card).slice(2).map((line) => line.text)).toEqual(["1. Oats · 6,000", "2. Pasta · 5,000", "3. Soup · 4,000", "4. Curry · 3,000", "5. Salad · 2,000"]);
  });
});

describe("shareOrDownload", () => {
  const file = new File(["png"], "wrapped-intro.png", { type: "image/png" });
  const stubNavigator = (canShare: boolean, share = vi.fn(async () => {})) => {
    vi.stubGlobal("navigator", { canShare: vi.fn(() => canShare), share });
    return share;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("opens the share sheet with the image where files can be shared", async () => {
    const share = stubNavigator(true);
    const download = vi.fn();

    await shareOrDownload(file, download);

    expect(share).toHaveBeenCalledWith({ files: [file], title: "NutriPlan Wrapped" });
    expect(download).not.toHaveBeenCalled();
  });

  it.each([
    ["files can't be shared", () => stubNavigator(false)],
    ["the browser has no Web Share API", () => vi.stubGlobal("navigator", {})],
  ])("downloads the image when %s", async (_label, stub) => {
    stub();
    const download = vi.fn();

    await shareOrDownload(file, download);

    expect(download).toHaveBeenCalledWith(file);
  });

  it("treats closing the share sheet as done, not an error", async () => {
    stubNavigator(true, vi.fn(async () => Promise.reject(new DOMException("closed", "AbortError"))));
    await expect(shareOrDownload(file, vi.fn())).resolves.toBeUndefined();
  });

  it("passes on a real sharing failure", async () => {
    stubNavigator(true, vi.fn(async () => Promise.reject(new DOMException("denied", "NotAllowedError"))));
    await expect(shareOrDownload(file, vi.fn())).rejects.toThrow("denied");
  });
});
