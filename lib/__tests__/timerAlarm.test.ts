import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ringAlarm, unlockAudio } from "@/lib/timerAlarm";

// Web Audio and navigator.vibrate are faked; no browser needed.

const RING_EVERY_MS = 3_000;

function fakeAudio() {
  const oscillator = { frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  oscillator.connect.mockReturnValue({ connect: vi.fn() });
  const audio = { createOscillator: () => oscillator, createGain: () => ({ gain: { value: 0 } }), currentTime: 0 };
  return { audio: audio as unknown as AudioContext, beeps: oscillator.start };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ringAlarm", () => {
  it("beeps and vibrates at once and every few seconds until stopped", () => {
    const { audio, beeps } = fakeAudio();
    const vibrate = vi.fn();

    const stop = ringAlarm(() => audio, { vibrate });
    vi.advanceTimersByTime(2 * RING_EVERY_MS);
    stop();
    vi.advanceTimersByTime(2 * RING_EVERY_MS);

    expect(beeps).toHaveBeenCalledTimes(3);
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it("starts beeping once the sound is unlocked mid-alarm", () => {
    const { audio, beeps } = fakeAudio();
    let unlocked: AudioContext | null = null;

    ringAlarm(() => unlocked, {});
    unlocked = audio;
    vi.advanceTimersByTime(RING_EVERY_MS);

    expect(beeps).toHaveBeenCalledOnce();
  });

  it("still vibrates without sound, and needs no vibrate (iOS)", () => {
    const vibrate = vi.fn();

    expect(() => ringAlarm(() => null, {})).not.toThrow();
    ringAlarm(() => null, { vibrate });

    expect(vibrate).toHaveBeenCalledOnce();
  });
});

describe("unlockAudio", () => {
  it("creates one context and resumes it on every tap", () => {
    const resume = vi.fn().mockResolvedValue(undefined);
    const AudioContextStub = vi.fn(() => ({ resume }));
    vi.stubGlobal("AudioContext", AudioContextStub);

    const audio = unlockAudio(null);
    expect(unlockAudio(audio)).toBe(audio);

    expect(AudioContextStub).toHaveBeenCalledOnce();
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it("returns null where Web Audio doesn't exist", () => {
    expect(unlockAudio(null)).toBeNull();
  });
});
