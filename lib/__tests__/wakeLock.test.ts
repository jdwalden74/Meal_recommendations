import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepScreenAwake } from "@/lib/wakeLock";

// navigator.wakeLock and document visibility are faked; no browser needed.

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";

  setVisibility(state: DocumentVisibilityState) {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

let doc: FakeDocument;
let release: ReturnType<typeof vi.fn>;
let request: ReturnType<typeof vi.fn>;

function start() {
  const nav = { wakeLock: { request } as unknown as WakeLock };
  return keepScreenAwake(nav, doc as unknown as Document);
}

// Lets the pending request() promise settle.
const flush = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  doc = new FakeDocument();
  release = vi.fn().mockResolvedValue(undefined);
  request = vi.fn().mockResolvedValue({ release });
});

describe("keepScreenAwake", () => {
  it("requests a screen wake lock on start", () => {
    start();

    expect(request).toHaveBeenCalledExactlyOnceWith("screen");
  });

  it("requests it again when the page becomes visible after being hidden", () => {
    start();

    doc.setVisibility("hidden");
    expect(request).toHaveBeenCalledTimes(1);

    doc.setVisibility("visible");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not request while the page starts hidden", () => {
    doc.visibilityState = "hidden";

    start();

    expect(request).not.toHaveBeenCalled();
  });

  it("releases the lock and stops listening on cleanup", async () => {
    const stop = start();
    await flush();

    stop();
    doc.setVisibility("visible");

    expect(release).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledOnce();
  });

  it("releases a lock granted after cleanup", async () => {
    const stop = start();

    stop();
    await flush();

    expect(release).toHaveBeenCalledOnce();
  });

  it("does nothing when wake lock is unsupported", () => {
    const stop = keepScreenAwake({}, doc as unknown as Document);

    expect(() => {
      doc.setVisibility("visible");
      stop();
    }).not.toThrow();
  });

  it("ignores a refused request", async () => {
    request.mockRejectedValue(new DOMException("Battery saver", "NotAllowedError"));

    const stop = start();
    await flush();

    expect(() => stop()).not.toThrow();
    expect(release).not.toHaveBeenCalled();
  });
});
