import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cardImageFile, downloadFile } from "@/components/wrapped/cardImageFile";
import type { WrappedCard } from "@/lib/stats/wrappedScript";

const CARD: WrappedCard = {
  id: "intro",
  title: "Your meals",
  section: "fun",
  stats: [{ stat: { id: "meals.daysEaten", sourceId: "meals", title: "Days with meals", value: { kind: "number", value: 300, unit: "days" }, sampleSize: 300 } }],
};

/** A canvas whose 2d context records the text drawn; `context` or `blob` null to make it fail. */
function fakeCanvas({ context = true, blob = true } = {}) {
  const drawn: string[] = [];
  const ctx = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    fillText: (text: string) => drawn.push(text),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (context ? ctx : null),
    toBlob: (done: (blob: Blob | null) => void, type: string) => done(blob ? new Blob(["png"], { type }) : null),
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  return { canvas, drawn };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cardImageFile", () => {
  it("draws the card's lines and the footer on a 1080×1350 canvas and returns it as a PNG named after the card", async () => {
    const { canvas, drawn } = fakeCanvas();

    const file = await cardImageFile(CARD);

    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
    expect(drawn).toEqual(["Your meals", "Days with meals", "300 days", "NutriPlan Wrapped"]);
    expect([file.name, file.type]).toEqual(["wrapped-intro.png", "image/png"]);
  });

  it.each([
    ["there is no 2d canvas", { context: false }, "Canvas is not available"],
    ["the canvas can't make a PNG", { blob: false }, "Could not make the image"],
  ])("fails when %s", async (_label, options, error) => {
    fakeCanvas(options);
    await expect(cardImageFile(CARD)).rejects.toThrow(error);
  });
});

describe("downloadFile", () => {
  const link = { href: "", download: "", click: vi.fn() };
  beforeEach(() => {
    vi.useFakeTimers();
    link.click.mockClear();
    vi.stubGlobal("document", { createElement: () => link });
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:wrapped"), revokeObjectURL: vi.fn() });
  });

  it("clicks a download link named after the file, and frees the file's URL afterwards", () => {
    downloadFile(new File(["png"], "wrapped-intro.png", { type: "image/png" }));

    expect(link).toMatchObject({ href: "blob:wrapped", download: "wrapped-intro.png" });
    expect(link.click).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled(); // not yet: that can cancel the download
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:wrapped");
  });
});
