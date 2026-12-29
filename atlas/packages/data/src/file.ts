import { z } from "zod";
import { applyChanges, diff, InvalidDataError, type Change } from "./changes.ts";
import { atlasFileSchema, emptyData, SCHEMA_VERSION, type AtlasData, type AtlasFile } from "./schema.ts";

export class AtlasFileError extends Error {
  override name = "AtlasFileError";
}

type Raw = Record<string, unknown>;
/** Key N upgrades a version N file to version N + 1. */
export type Migrations = Record<number, (file: Raw) => Raw>;
const MIGRATIONS: Migrations = {
  // Version 2 says whose dataset it is.
  1: (file) => ({ ...file, schemaVersion: 2, owner: [] }),
};

export function migrate(file: Raw, migrations = MIGRATIONS, target: number = SCHEMA_VERSION): Raw {
  let version = file.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new AtlasFileError("This is not an Atlas file.");
  }
  if (version > target) throw new AtlasFileError("This file was made by a newer version of Atlas.");
  let current = file;
  while ((version as number) < target) {
    const step = migrations[version as number];
    if (!step) throw new AtlasFileError(`Atlas cannot upgrade files from version ${version}.`);
    version = (version as number) + 1;
    current = { ...step(current), schemaVersion: version };
  }
  return current;
}

/** Leaves out places that nothing refers to. */
export function exportFile(data: AtlasData, now = new Date()): string {
  const used = new Set([
    ...data.stays.map((stay) => stay.placeId),
    ...data.journeys.flatMap((journey) => [journey.fromPlaceId, journey.toPlaceId]),
    ...data.homes.map((home) => home.placeId),
  ]);
  const { owner, ...rest } = data;
  const file: AtlasFile = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    // First, so that anyone opening the file sees whose it is.
    owner,
    ...rest,
    places: data.places.filter((place) => used.has(place.id)),
  };
  return JSON.stringify(file, null, 2);
}

/** Reads and fully checks an exported file. Throws AtlasFileError with a readable reason. */
export function parseFile(text: string): AtlasData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AtlasFileError("This file is not valid JSON.");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new AtlasFileError("This is not an Atlas file.");
  const result = atlasFileSchema.safeParse(migrate(raw as Raw));
  if (!result.success) throw new AtlasFileError(`This Atlas file has errors:\n${z.prettifyError(result.error)}`);
  const { places, stays, journeys, trips, homes, imports, owner, ignoredKeys } = result.data;
  const data: AtlasData = { places, stays, journeys, trips, homes, imports, owner, ignoredKeys };
  try {
    return applyChanges(emptyData(), diff(emptyData(), data));
  } catch (error) {
    if (error instanceof InvalidDataError) throw new AtlasFileError(`This Atlas file has errors:\n${error.message}`);
    throw error;
  }
}

/** Makes the dataset match the file. A file that names no owner leaves the current one in place. */
export const replaceWith = (current: AtlasData, file: AtlasData): Change[] =>
  diff(current, file.owner.length ? file : { ...file, owner: current.owner });

export interface MergePlan {
  changes: Change[];
  added: number;
  /** Records in both, but different. The current version is kept. */
  conflicts: number;
}

/** Adds what the file has and the dataset lacks. Never overwrites or deletes. */
export function mergeWith(current: AtlasData, file: AtlasData): MergePlan {
  const importedKeys = new Set(
    [...current.stays, ...current.journeys].flatMap(({ source }) => (source.key ? [source.key] : [])),
  );
  const changes: Change[] = [];
  let conflicts = 0;
  for (const change of diff(current, file)) {
    if (change.op === "update") conflicts += 1;
    if (change.op !== "create") continue;
    // Adding someone's trips to yours does not change whose dataset it is.
    if (change.entity === "owner" && current.owner.length) continue;
    // The same Timeline entry can arrive under a different id.
    const key = change.entity === "stays" || change.entity === "journeys" ? change.value.source.key : undefined;
    if (key && importedKeys.has(key)) continue;
    changes.push(change);
    if (key && current.ignoredKeys.includes(key)) changes.push({ op: "unignoreKey", key });
  }
  const added = changes.filter((change) => change.op === "create" && change.entity !== "owner").length;
  for (const key of file.ignoredKeys) {
    if (!current.ignoredKeys.includes(key) && !importedKeys.has(key)) changes.push({ op: "ignoreKey", key });
  }
  return { changes, added, conflicts };
}
