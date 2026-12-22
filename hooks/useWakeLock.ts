import { useEffect } from "react";
import { keepScreenAwake } from "@/lib/wakeLock";

/** Keeps the screen on while the calling component is mounted and the page is visible. */
export function useWakeLock() {
  useEffect(() => keepScreenAwake(navigator, document), []);
}
