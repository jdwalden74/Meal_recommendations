/**
 * A save that runs one request at a time (design §5.3: every change is saved). A call made while a
 * request is in flight doesn't start a second one: one more request follows it with the latest data
 * passed in, so an older save can never land after a newer one. `onResult` gets whether the last
 * request of a burst succeeded.
 */
export function createSaver<T>(
  put: (data: T) => Promise<boolean>,
  onResult: (saved: boolean) => void
): (data: T) => Promise<void> {
  let saving = false;
  let latest: T;

  return async function save(data: T) {
    latest = data;
    if (saving) return;
    saving = true;
    let saved = false;
    let sent: T;
    do {
      sent = latest;
      saved = await put(sent).catch(() => false);
    } while (sent !== latest);
    saving = false;
    onResult(saved);
  };
}

/** Calls `retry` whenever the page becomes visible again (e.g. the phone is unlocked); returns the cleanup. */
export function retryWhenVisible(doc: Document, retry: () => void): () => void {
  const onChange = () => {
    if (doc.visibilityState === "visible") retry();
  };
  doc.addEventListener("visibilitychange", onChange);
  return () => doc.removeEventListener("visibilitychange", onChange);
}
