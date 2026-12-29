import { Dexie, type Table } from "dexie";
import { applyChanges, diff } from "./changes.ts";
import { ENTITIES, type AtlasData } from "./schema.ts";
import { Listeners, type AtlasStore } from "./store.ts";

const IGNORED = "ignoredKeys";

/** `atlasId` keeps datasets apart, for example one per person. */
export function createIndexedDbStore(atlasId = "default"): AtlasStore {
  const name = `atlas:${atlasId}`;
  const db = new Dexie(name);
  // 2 added the owner. Dexie creates new tables itself and keeps what is there.
  db.version(2).stores({
    ...Object.fromEntries(ENTITIES.map((entity) => [entity, "id"])),
    [IGNORED]: "key",
  });
  const tables = [...ENTITIES, IGNORED];
  const listeners = new Listeners();
  // Other tabs write to the same database, so tell each other about changes.
  const channel = new BroadcastChannel(name);
  channel.onmessage = () => listeners.notify();

  async function read(): Promise<AtlasData> {
    const rows = await Promise.all(ENTITIES.map((entity) => db.table(entity).toArray()));
    const ignored = await (db.table(IGNORED) as Table<{ key: string }>).toArray();
    return {
      ...(Object.fromEntries(ENTITIES.map((entity, i) => [entity, rows[i]])) as Omit<AtlasData, "ignoredKeys">),
      ignoredKeys: ignored.map((row) => row.key),
    };
  }

  return {
    getSnapshot: () => db.transaction("r", tables, read),
    async apply(changes) {
      const written = await db.transaction("rw", tables, async () => {
        // Read inside the transaction so a write from another tab is never lost.
        const before = await read();
        const effective = diff(before, applyChanges(before, changes));
        for (const change of effective) {
          if (change.op === "ignoreKey") await db.table(IGNORED).put({ key: change.key });
          else if (change.op === "unignoreKey") await db.table(IGNORED).delete(change.key);
          else if (change.op === "delete") await db.table(change.entity).delete(change.id);
          else await db.table(change.entity).put(change.value);
        }
        return effective.length;
      });
      if (written === 0) return;
      listeners.notify();
      channel.postMessage("changed");
    },
    subscribe: (listener) => listeners.add(listener),
    close() {
      channel.close();
      db.close();
    },
  };
}
