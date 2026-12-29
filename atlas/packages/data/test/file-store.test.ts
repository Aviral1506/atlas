import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyChanges, createFileStore, createHistory, createMemoryStore, deleteTrip, emptyData, exportFile, parseFile, type TravelsFile,
} from "../src/index.ts";
import { japan, uuid } from "./helpers.ts";

const trips = applyChanges(emptyData(), japan);
const renamed = (name: string) => exportFile(applyChanges(trips, [{ op: "update", entity: "trips", value: { id: uuid(100), name } }]));

/** A file someone else can edit too. */
function fakeFile(text?: string) {
  const listeners = new Set<() => void>();
  const version = () => file.text ?? "none";
  const file = {
    text,
    writes: 0,
    edit(next: string | undefined) {
      file.text = next;
      for (const listener of listeners) listener();
    },
    read: async () => ({ text: file.text, version: version() }),
    async write(next: string, from: string) {
      if (from !== version()) return undefined;
      file.writes++;
      file.text = next;
      return next;
    },
    watch: (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener)),
  };
  return file satisfies TravelsFile;
}
const nameIn = async (store: { getSnapshot(): Promise<typeof trips> }) => (await store.getSnapshot()).trips[0]?.name;
afterEach(() => vi.restoreAllMocks());

describe("file store", () => {
  it("fills the live copy from the file on opening, replacing what was there", async () => {
    const live = createMemoryStore(parseFile(renamed("Stale")));
    const file = fakeFile(exportFile(trips));
    expect(await createFileStore(live, file).getSnapshot()).toEqual(trips);
    expect(file.writes).toBe(0);
  });

  it("passes on edits to the file", async () => {
    const file = fakeFile(exportFile(trips));
    const store = createFileStore(createMemoryStore(), file);
    await store.getSnapshot();
    const listener = vi.fn();
    store.subscribe(listener);
    file.edit(renamed("Spring in Japan"));
    await vi.waitFor(async () => expect(await nameIn(store)).toBe("Spring in Japan"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("saves changes made on the site, and undoing them, to the file", async () => {
    const file = fakeFile(exportFile(trips));
    const store = createFileStore(createMemoryStore(), file);
    const history = createHistory(store);
    await history.apply(deleteTrip(await store.getSnapshot(), uuid(100)));
    expect(parseFile(file.text!).trips).toEqual([]);
    file.edit(`${file.text} `);
    await history.undo();
    expect(parseFile(file.text!)).toEqual(trips);
  });

  it("keeps both edits when the file changes just before a save", async () => {
    const file = fakeFile(exportFile(trips));
    const store = createFileStore(createMemoryStore(), file);
    await store.getSnapshot();
    file.text = renamed("Edited by hand");
    await store.apply([{ op: "ignoreKey", key: "k" }]);
    const saved = parseFile(file.text);
    expect([saved.trips[0]!.name, saved.ignoredKeys]).toEqual(["Edited by hand", ["k"]]);
  });

  it("never saves over a file with a mistake in it, and recovers once it is fixed", async () => {
    const file = fakeFile(exportFile(trips));
    const onProblem = vi.fn();
    const store = createFileStore(createMemoryStore(), file, { onProblem });
    await store.getSnapshot();
    file.edit("{ oops");
    await vi.waitFor(() => expect(onProblem).toHaveBeenLastCalledWith([expect.stringContaining("not valid JSON")]));
    await expect(store.apply([{ op: "ignoreKey", key: "k" }])).rejects.toThrow("not valid JSON");
    expect(file.text).toBe("{ oops");
    expect(await store.getSnapshot()).toEqual(trips);
    file.edit(renamed("Fixed"));
    await vi.waitFor(async () => expect(await nameIn(store)).toBe("Fixed"));
    expect(onProblem).toHaveBeenLastCalledWith(undefined);
  });

  it("changes nothing on screen when the file cannot be saved", async () => {
    const file = fakeFile(exportFile(trips));
    const live = createMemoryStore();
    const store = createFileStore(live, file);
    await store.getSnapshot();
    vi.spyOn(file, "write").mockRejectedValue(new Error("disk full"));
    await expect(store.apply([{ op: "ignoreKey", key: "k" }])).rejects.toThrow("disk full");
    expect(await live.getSnapshot()).toEqual(trips);
  });

  it("writes a missing file again rather than losing trips, and starts one with the first trip", async () => {
    const missing = fakeFile();
    await createFileStore(createMemoryStore(trips), missing).getSnapshot();
    expect(parseFile(missing.text!)).toEqual(trips);
    const fresh = fakeFile();
    const store = createFileStore(createMemoryStore(), fresh);
    expect(await store.getSnapshot()).toEqual(emptyData());
    expect(fresh.text).toBeUndefined();
    await store.apply(japan);
    expect(parseFile(fresh.text!)).toEqual(trips);
  });
});
