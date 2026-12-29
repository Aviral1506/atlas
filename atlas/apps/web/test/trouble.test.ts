import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterReading, countdown, readingTime } from "../src/trouble.ts";

const file = { title: "File", lines: ["a mistake"], file: true };
const other = { title: "Not saved" };

describe("toasts", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("leave by themselves, but never while someone is reading", () => {
    const done = vi.fn();
    const timer = countdown(6000, done);
    vi.advanceTimersByTime(5000);
    timer.hold();
    vi.advanceTimersByTime(60_000);
    expect(done).not.toHaveBeenCalled();
    timer.release();
    vi.advanceTimersByTime(5999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("do nothing once closed", () => {
    const done = vi.fn();
    countdown(6000, done).stop();
    vi.advanceTimersByTime(60_000);
    expect(done).not.toHaveBeenCalled();
  });
  it("stay longer the more they say, up to a point", () => {
    const time = (n: number) => readingTime({ title: "x", lines: Array<string>(n).fill("line") });
    expect(time(3)).toBeGreaterThan(time(1));
    expect(time(50)).toBe(time(4));
  });
  it("come back while the file is still wrong, and go once it is fixed", () => {
    expect(afterReading(undefined, file)).toEqual(file);
    // A new object, so the countdown starts again.
    expect(afterReading(file, file)).not.toBe(file);
    expect(afterReading(file, undefined)).toBeUndefined();
    expect(afterReading(other, undefined)).toBe(other);
  });
});
