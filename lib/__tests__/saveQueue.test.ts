import { describe, expect, it, vi } from "vitest";
import { createSaver, retryWhenVisible } from "@/lib/workouts/saveQueue";

/** A put whose requests finish only when the test says so, recording what each one sent. */
function controllablePut() {
  const sent: string[] = [];
  const finish: ((ok: boolean) => void)[] = [];
  const put = vi.fn(
    (data: string) =>
      new Promise<boolean>((resolve) => {
        sent.push(data);
        finish.push(resolve);
      })
  );
  return { put, sent, finish };
}

describe("createSaver", () => {
  it("sends one request and reports success", async () => {
    const onResult = vi.fn();
    const save = createSaver(async () => true, onResult);
    await save("tick");
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it.each([
    ["a failed request", async () => false],
    ["a request that throws (offline)", async () => Promise.reject(new Error("offline"))],
  ])("reports not saved after %s", async (_label, put) => {
    const onResult = vi.fn();
    await createSaver(put, onResult)("tick");
    expect(onResult).toHaveBeenCalledWith(false);
  });

  it("never runs two requests at once; changes made meanwhile go in exactly one follow-up with the latest data", async () => {
    const { put, sent, finish } = controllablePut();
    const onResult = vi.fn();
    const save = createSaver(put, onResult);

    const first = save("tick 1");
    void save("tick 2");
    void save("tick 3");
    expect(sent).toEqual(["tick 1"]);

    finish[0](true);
    await vi.waitFor(() => expect(sent).toEqual(["tick 1", "tick 3"]));
    expect(onResult).not.toHaveBeenCalled();

    finish[1](true);
    await first;
    expect(put).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("a later save after a failure reports saved again", async () => {
    const onResult = vi.fn();
    const results = [false, true];
    const save = createSaver(async () => results.shift()!, onResult);
    await save("tick 1");
    await save("tick 2");
    expect(onResult.mock.calls).toEqual([[false], [true]]);
  });
});

describe("retryWhenVisible", () => {
  const pageIn = (visibilityState: string) => Object.assign(new EventTarget(), { visibilityState }) as unknown as Document;

  it.each([
    ["visible", 1],
    ["hidden", 0],
  ])("retries when the page turns %s: %i time(s)", (visibilityState, times) => {
    const retry = vi.fn();
    const page = pageIn(visibilityState);

    retryWhenVisible(page, retry);
    page.dispatchEvent(new Event("visibilitychange"));

    expect(retry).toHaveBeenCalledTimes(times);
  });

  it("stops after cleanup", () => {
    const retry = vi.fn();
    const page = pageIn("visible");

    retryWhenVisible(page, retry)();
    page.dispatchEvent(new Event("visibilitychange"));

    expect(retry).not.toHaveBeenCalled();
  });
});
