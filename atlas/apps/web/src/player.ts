import type { Timeline } from "./playback.ts";

const STILL_PAUSE = 1500;

/** Moves a position through a timeline. Knows nothing about drawing. */
export class Player {
  position = 0;
  playing = false;
  speed = 1;
  /** Steps from stop to stop instead of moving, for reduced motion. */
  still = false;
  #timeline: Timeline = { legs: [], routes: [], places: new Map(), countries: new Map() };
  #end = 0;
  #frame = 0;
  #last = 0;
  #held = 0;
  #listeners = new Set<() => void>();

  get length(): number {
    return this.#timeline.legs.length;
  }
  /** True when everything is shown and nothing is being replayed. */
  get resting(): boolean {
    return !this.playing && this.position >= this.length;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  load(timeline: Timeline): void {
    this.pause();
    this.#timeline = timeline;
    this.seek(timeline.legs.length);
  }

  seek(position: number): void {
    this.position = Math.max(0, Math.min(position, this.length));
    this.#held = 0;
    this.#notify();
  }

  /** Plays on from here, or from the start if at the end. Stops after leg `end`. */
  play(from = this.position >= this.length ? 0 : this.position, end = this.length): void {
    if (this.length === 0) return;
    cancelAnimationFrame(this.#frame);
    this.#end = end;
    this.playing = true;
    this.#last = 0;
    this.seek(from);
    this.#frame = requestAnimationFrame(this.#tick);
  }

  pause(): void {
    cancelAnimationFrame(this.#frame);
    if (!this.playing) return;
    this.playing = false;
    this.#notify();
  }

  #tick = (now: number): void => {
    // A hidden tab stops frames; do not leap ahead when it returns.
    const elapsed = this.#last ? Math.min(now - this.#last, 64) * this.speed : 0;
    this.#last = now;
    const index = Math.floor(this.position);
    if (this.still) {
      this.#held += elapsed;
      if (this.position === index) this.position = index + 0.99;
      if (this.#held >= STILL_PAUSE) {
        this.#held = 0;
        this.position = index + 1;
      }
    } else {
      this.position += elapsed / this.#timeline.legs[index]!.duration;
    }
    if (this.position >= this.#end) {
      this.playing = false;
      // After replaying one trip, return to showing everything.
      this.position = this.length;
    } else this.#frame = requestAnimationFrame(this.#tick);
    this.#notify();
  };

  #notify(): void {
    for (const listener of [...this.#listeners]) listener();
  }
}
