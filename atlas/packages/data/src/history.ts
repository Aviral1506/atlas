import { applyChanges, diff, type Change } from "./changes.ts";
import type { AtlasStore } from "./store.ts";

export interface History {
  /** False when the changes make no difference. */
  apply(changes: readonly Change[]): Promise<boolean>;
  /** False when there is nothing to undo or redo. */
  undo(): Promise<boolean>;
  redo(): Promise<boolean>;
}

type Step = { undo: Change[]; redo: Change[] };

/** Undo and redo on top of any store. Lasts for the session. */
export function createHistory(store: AtlasStore): History {
  const done: Step[] = [];
  const undone: Step[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };
  const move = (from: Step[], to: Step[], direction: "undo" | "redo") =>
    inTurn(async () => {
      const step = from.at(-1);
      if (!step) return false;
      await store.apply(step[direction]);
      to.push(from.pop()!);
      return true;
    });

  return {
    apply: (changes) =>
      inTurn(async () => {
        const before = await store.getSnapshot();
        const after = applyChanges(before, changes);
        const redo = diff(before, after);
        if (redo.length === 0) return false;
        await store.apply(redo);
        done.push({ undo: diff(after, before), redo });
        undone.length = 0;
        return true;
      }),
    undo: () => move(done, undone, "undo"),
    redo: () => move(undone, done, "redo"),
  };
}
