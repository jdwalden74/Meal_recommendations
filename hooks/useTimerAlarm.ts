import { useEffect, useRef } from "react";

const RING_EVERY_MS = 3_000;
const BEEP_HZ = 880;
const BEEP_SECONDS = 0.25;
const BEEP_VOLUME = 0.3;
const VIBRATE_PATTERN_MS = [200, 100, 200];

function beep(audio: AudioContext) {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = BEEP_HZ;
  gain.gain.value = BEEP_VOLUME;
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + BEEP_SECONDS);
}

/**
 * Beeps, and vibrates where supported (not iOS), every few seconds while `ringing` is true.
 * Returns `unlockSound`, which must be called from a tap: iOS only plays audio a tap started.
 */
export function useTimerAlarm(ringing: boolean): () => void {
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => () => void audio.current?.close(), []);

  useEffect(() => {
    if (!ringing) return;
    const ring = () => {
      if (audio.current) beep(audio.current);
      if ("vibrate" in navigator) navigator.vibrate(VIBRATE_PATTERN_MS);
    };
    ring();
    const interval = setInterval(ring, RING_EVERY_MS);
    return () => clearInterval(interval);
  }, [ringing]);

  return () => {
    if (typeof AudioContext === "undefined") return;
    audio.current ??= new AudioContext();
    void audio.current.resume();
  };
}
