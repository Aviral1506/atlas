import { applyChanges, diff, type Change } from "./changes.ts";
import { emptyData, type AtlasData } from "./schema.ts";

/**
 * Where one person's dataset lives. The UI knows only this interface, so a
 * synced database can replace the browser one without UI changes. Several
 * people means several stores, one each. The dataset names its owner once, so
 * single records never need to.
 */
export interface AtlasStore {
  getSnapshot(): Promise<AtlasData>;
  /** All or nothing. Throws InvalidDataError if the result would be invalid. */
  apply(changes: readonly Change[]): Promise<void>;
  /** Called after any saved change. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  close(): void;
}

export class Listeners {
  #listeners = new Set<() => void>();
  add(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  notify(): void {
    for (const listener of [...this.#listeners]) listener();
  }
}

export function createMemoryStore(initial: AtlasData = emptyData()): AtlasStore {
  let data = applyChanges(emptyData(), diff(emptyData(), initial));
  const listeners = new Listeners();
  return {
    getSnapshot: async () => structuredClone(data),
    async apply(changes) {
      const next = applyChanges(data, changes);
      if (diff(data, next).length === 0) return;
      data = structuredClone(next);
      listeners.notify();
    },
    subscribe: (listener) => listeners.add(listener),
    close() {},
  };
}
