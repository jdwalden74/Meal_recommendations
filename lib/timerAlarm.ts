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
 * Beeps (once `getAudio` has an unlocked context) and vibrates where supported (not iOS), now and
 * every few seconds. Returns a function that stops it.
 */
export function ringAlarm(getAudio: () => AudioContext | null, nav: Partial<Pick<Navigator, "vibrate">>): () => void {
  const ring = () => {
    const audio = getAudio();
    if (audio) beep(audio);
    nav.vibrate?.(VIBRATE_PATTERN_MS);
  };
  ring();
  const interval = setInterval(ring, RING_EVERY_MS);
  return () => clearInterval(interval);
}

/** Creates the audio context if needed and resumes it. Must run in a tap: iOS only plays audio a tap started. */
export function unlockAudio(audio: AudioContext | null): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  const unlocked = audio ?? new AudioContext();
  void unlocked.resume();
  return unlocked;
}
