type VisibilityDocument = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/**
 * Keeps the screen on while the page is visible. Browsers drop a screen wake lock whenever the page
 * is hidden (e.g. switching apps), so it is requested again each time the page becomes visible.
 * Returns a cleanup function that releases the lock and stops listening.
 */
export function keepScreenAwake(nav: { wakeLock?: WakeLock }, doc: VisibilityDocument): () => void {
  const wakeLock = nav.wakeLock;
  if (!wakeLock) return () => {};

  let lock: WakeLockSentinel | null = null;
  let stopped = false;

  const request = () => {
    if (doc.visibilityState !== "visible") return;
    wakeLock
      .request("screen")
      .then((granted) => {
        if (stopped) {
          granted.release();
          return;
        }
        lock = granted;
      })
      .catch(() => {
        // Refused (e.g. battery saver): the screen just times out as usual.
      });
  };

  request();
  doc.addEventListener("visibilitychange", request);

  return () => {
    stopped = true;
    doc.removeEventListener("visibilitychange", request);
    lock?.release();
  };
}
