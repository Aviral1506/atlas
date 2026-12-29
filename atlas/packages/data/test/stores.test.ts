import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHistory, createIndexedDbStore, createMemoryStore, emptyData, exportFile, InvalidDataError,
  parseFile, replaceWith, type AtlasStore,
} from "../src/index.ts";
import { create, delhi, japan, journey, stay, tokyo, uuid } from "./helpers.ts";

let n = 0;
const open: AtlasStore[] = [];
const track = (store: AtlasStore) => (open.push(store), store);
afterEach(() => open.splice(0).forEach((store) => store.close()));

describe.each([
  ["memory", () => createMemoryStore()],
  ["IndexedDB", () => createIndexedDbStore(`test-${n++}`)],
])("%s store", (_, make) => {
  it("starts empty and saves changes", async () => {
    const store = track(make());
    expect(await store.getSnapshot()).toEqual(emptyData());
    await store.apply(japan);
    const data = await store.getSnapshot();
    expect(data.stays).toHaveLength(2);
    expect(data.journeys[0]!.distanceKm).toBeGreaterThan(5800);
    expect(data.journeys[0]!.distanceKm).toBeLessThan(5900);
  });

  it("saves nothing when any change is invalid", async () => {
    const store = track(make());
    await store.apply(japan);
    const before = await store.getSnapshot();
    const listener = vi.fn();
    store.subscribe(listener);
    for (const bad of [
      create("stays", stay(9, { ...tokyo, id: "gn:999" })),
      create("journeys", journey(9, delhi, delhi)),
      create("stays", stay(9, tokyo, { start: "2024-05", end: "2024-04-30" })),
      create("stays", stay(9, tokyo, { start: "2024-02-30" })),
      create("stays", stay(2, tokyo)),
      { op: "delete", entity: "places", id: tokyo.id } as const,
    ]) {
      await expect(store.apply([create("trips", { id: uuid(50), name: "X" }), bad])).rejects.toThrow(InvalidDataError);
    }
    expect(await store.getSnapshot()).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("notifies until unsubscribed", async () => {
    const store = track(make());
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    await store.apply(japan);
    stop();
    await store.apply([{ op: "ignoreKey", key: "k" }]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ungroups entries when their trip is deleted, and undoes and redoes it", async () => {
    const store = track(make());
    const history = createHistory(store);
    await history.apply(japan);
    const before = await store.getSnapshot();
    await history.apply([{ op: "delete", entity: "trips", id: uuid(100) }]);
    const after = await store.getSnapshot();
    expect(after.stays).toHaveLength(2);
    expect(after.stays.every((s) => !("tripId" in s))).toBe(true);
    expect(await history.undo()).toBe(true);
    expect(await store.getSnapshot()).toEqual(before);
    expect(await history.redo()).toBe(true);
    expect(await store.getSnapshot()).toEqual(after);
    await history.undo();
    await history.undo();
    expect(await store.getSnapshot()).toEqual(emptyData());
    expect(await history.undo()).toBe(false);
  });

  it("is identical after export, wipe and restore", async () => {
    const store = track(make());
    await store.apply([...japan, { op: "ignoreKey", key: "gone" }]);
    const before = await store.getSnapshot();
    const text = exportFile(before);
    await store.apply(replaceWith(before, emptyData()));
    expect(await store.getSnapshot()).toEqual(emptyData());
    await store.apply(replaceWith(emptyData(), parseFile(text)));
    expect(await store.getSnapshot()).toEqual(before);
  });
});

describe("IndexedDB store", () => {
  it("survives reopening, and keeps datasets apart", async () => {
    const first = createIndexedDbStore("alice");
    await first.apply(japan);
    const data = await first.getSnapshot();
    first.close();
    expect(await track(createIndexedDbStore("alice")).getSnapshot()).toEqual(data);
    expect(await track(createIndexedDbStore("bob")).getSnapshot()).toEqual(emptyData());
  });

  it("merges writes from two tabs and tells the other one", async () => {
    const [a, b] = [track(createIndexedDbStore("tabs")), track(createIndexedDbStore("tabs"))];
    const heard = new Promise<void>((resolve) => b.subscribe(resolve));
    await a.apply(japan);
    await heard;
    await Promise.all([
      a.apply([create("stays", stay(20, tokyo))]),
      b.apply([create("stays", stay(21, tokyo))]),
    ]);
    expect((await a.getSnapshot()).stays).toHaveLength(4);
  });
});
