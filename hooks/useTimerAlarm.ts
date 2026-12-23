import { useEffect, useRef } from "react";
import { ringAlarm, unlockAudio } from "@/lib/timerAlarm";

/** Rings while `ringing` is true. Returns `unlockSound`, which must be called from a tap. */
export function useTimerAlarm(ringing: boolean): () => void {
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => () => void audio.current?.close(), []);

  useEffect(() => (ringing ? ringAlarm(() => audio.current, navigator) : undefined), [ringing]);

  return () => {
    audio.current = unlockAudio(audio.current);
  };
}
