import { applyChanges, diff, type Change } from "./changes.ts";
import { AtlasFileError, exportFile, parseFile } from "./file.ts";
import { ENTITIES, type AtlasData } from "./schema.ts";
import type { AtlasStore } from "./store.ts";

/** A dataset file somewhere the store can reach, such as on the local server. */
export interface TravelsFile {
  /** `text` is undefined when there is no file yet. `version` differs whenever the contents do. */
  read(): Promise<{ text?: string; version: string }>;
  /** Saves only if the file is still at `version`. Returns the new version, or undefined if someone changed it first. */
  write(text: string, version: string): Promise<string | undefined>;
  /** Called when the file may have changed. Returns an unsubscribe function. */
  watch(listener: () => void): () => void;
}

export interface FileStoreOptions {
  /** What is wrong with the file, or undefined once it is fine again. The last good trips stay on screen meanwhile. */
  onProblem?: (lines: string[] | undefined) => void;
}

const isEmpty = (data: AtlasData) => ENTITIES.every((entity) => data[entity].length === 0);

/**
 * Makes a file the single source of truth, with `live` as the working copy the UI reads.
 * Opening fills `live` from the file, edits to the file flow into it, and every change
 * is saved to the file before `live` sees it.
 */
export function createFileStore(live: AtlasStore, file: TravelsFile, { onProblem = () => {} }: FileStoreOptions = {}): AtlasStore {
  let version: string | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  /** Unused places are not in the file, but undoing a deletion may still need them. */
  const match = async (wanted: AtlasData, opening = false) => {
    const changes = diff(await live.getSnapshot(), wanted);
    await live.apply(opening ? changes : changes.filter((change) => !(change.op === "delete" && change.entity === "places")));
  };
  const pull = async () => {
    const found = await file.read();
    if (found.version === version) return;
    if (found.text === undefined) {
      const current = await live.getSnapshot();
      // Never lose trips because the file went missing: write it again.
      version = isEmpty(current) ? found.version : await file.write(exportFile(current), found.version);
      return;
    }
    await match(parseFile(found.text), version === undefined);
    version = found.version;
  };
  const refresh = () =>
    inTurn(pull).then(
      () => onProblem(undefined),
      (error: unknown) => onProblem(error instanceof AtlasFileError ? error.problems : [error instanceof Error ? error.message : String(error)]),
    );

  const opened = refresh();
  const stop = file.watch(() => void refresh());

  return {
    async getSnapshot() {
      await opened;
      return live.getSnapshot();
    },
    subscribe: (listener) => live.subscribe(listener),
    apply: (changes: readonly Change[]) =>
      inTurn(async () => {
        for (let attempt = 0; attempt < 5; attempt++) {
          await pull();
          const current = await live.getSnapshot();
          const next = applyChanges(current, changes);
          if (diff(current, next).length === 0) return;
          const text = exportFile(next);
          const saved = await file.write(text, version!);
          if (saved === undefined) continue; // Edited in between, so start again from the newer file.
          version = saved;
          // Matches what the file now says, ids included, so that reading it again changes nothing.
          await match(parseFile(text));
          return;
        }
        throw new Error("The travels file keeps changing. Nothing was saved. Try again.");
      }),
    close() {
      stop();
      live.close();
    },
  };
}
