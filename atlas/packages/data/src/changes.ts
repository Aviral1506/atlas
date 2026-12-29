import { z } from "zod";
import { canFollow } from "./dates.ts";
import { distanceKm } from "./geo.ts";
import {
  ENTITIES, entitySchemas,
  type AtlasData, type EntityInput, type EntityName,
} from "./schema.ts";

type EntityChange<E extends EntityName> =
  | { op: "create"; entity: E; value: EntityInput[E] }
  | { op: "update"; entity: E; value: EntityInput[E] }
  | { op: "delete"; entity: E; id: string };

export type Change =
  | { [E in EntityName]: EntityChange<E> }[EntityName]
  | { op: "ignoreKey"; key: string }
  | { op: "unignoreKey"; key: string };

/** The requested change would leave the dataset invalid. Nothing was saved. */
export class InvalidDataError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.name = "InvalidDataError";
    this.problems = problems;
  }
}

type Row = { id: string };
const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function parseEntity(entity: EntityName, value: unknown): Row {
  const result = entitySchemas[entity].safeParse(value);
  if (!result.success) throw new InvalidDataError([`${entity}: ${z.prettifyError(result.error)}`]);
  return withoutUndefined(result.data) as Row;
}

/** So that data looks the same before and after a trip through JSON. */
function withoutUndefined(value: object): object {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, v !== null && typeof v === "object" ? withoutUndefined(v) : v]),
  );
}

/** Rules that span more than one field or record. */
export function findProblems(data: AtlasData): string[] {
  const problems: string[] = [];
  if (data.owner.length > 1) problems.push("A dataset can have only one owner");
  const ids = (rows: Row[]) => new Set(rows.map((row) => row.id));
  const [places, trips, imports] = [ids(data.places), ids(data.trips), ids(data.imports)];

  for (const entity of ENTITIES) {
    if (ids(data[entity]).size !== data[entity].length) problems.push(`${entity} contains a repeated id`);
  }
  const checkLinks = (label: string, row: { tripId?: string; source: { importId?: string } }) => {
    if (row.tripId && !trips.has(row.tripId)) problems.push(`${label}: trip does not exist`);
    if (row.source.importId && !imports.has(row.source.importId)) problems.push(`${label}: import does not exist`);
  };
  for (const stay of data.stays) {
    const label = `stay ${stay.id}`;
    checkLinks(label, stay);
    if (!places.has(stay.placeId)) problems.push(`${label}: place does not exist`);
    if (stay.start && stay.end && !canFollow(stay.start, stay.end)) problems.push(`${label}: ends before it starts`);
  }
  for (const journey of data.journeys) {
    const label = `journey ${journey.id}`;
    checkLinks(label, journey);
    if (!places.has(journey.fromPlaceId) || !places.has(journey.toPlaceId)) problems.push(`${label}: place does not exist`);
    if (journey.fromPlaceId === journey.toPlaceId) problems.push(`${label}: starts and ends in the same city`);
    // Flying east over the date line can land on the previous calendar day.
    if (journey.departDate && journey.arriveDate && !canFollow(journey.departDate, journey.arriveDate, 1)) {
      problems.push(`${label}: arrives before it departs`);
    }
    if (journey.departAt && journey.arriveAt && Date.parse(journey.arriveAt) < Date.parse(journey.departAt)) {
      problems.push(`${label}: arrives before it departs`);
    }
  }
  for (const home of data.homes) {
    if (!places.has(home.placeId)) problems.push(`home ${home.id}: place does not exist`);
    if (home.from && home.to && !canFollow(home.from, home.to)) problems.push(`home ${home.id}: ends before it starts`);
  }
  return problems;
}

/** Sorts rows and recomputes distances, so equal datasets compare equal. */
export function normalise(data: AtlasData): AtlasData {
  const places = new Map(data.places.map((place) => [place.id, place]));
  return {
    places: [...data.places].sort(byId),
    stays: [...data.stays].sort(byId),
    journeys: data.journeys
      .map((journey) => {
        const from = places.get(journey.fromPlaceId);
        const to = places.get(journey.toPlaceId);
        const km = from && to ? Math.round(distanceKm(from, to) * 10) / 10 : 0;
        return km === journey.distanceKm ? journey : { ...journey, distanceKm: km };
      })
      .sort(byId),
    trips: [...data.trips].sort(byId),
    homes: [...data.homes].sort(byId),
    imports: [...data.imports].sort(byId),
    owner: [...data.owner].sort(byId),
    ignoredKeys: [...new Set(data.ignoredKeys)].sort(),
  };
}

/**
 * Returns the dataset with every change applied, or throws and changes nothing.
 * Links are checked at the end, so changes can come in any order.
 */
export function applyChanges(data: AtlasData, changes: readonly Change[]): AtlasData {
  const tables = Object.fromEntries(
    ENTITIES.map((entity) => [entity, new Map((data[entity] as Row[]).map((row) => [row.id, row]))]),
  ) as Record<EntityName, Map<string, Row>>;
  const ignoredKeys = new Set(data.ignoredKeys);
  const deletedTrips = new Set<string>();

  for (const change of changes) {
    if (change.op === "ignoreKey") ignoredKeys.add(change.key);
    else if (change.op === "unignoreKey") ignoredKeys.delete(change.key);
    else if (change.op === "delete") {
      if (!tables[change.entity].delete(change.id)) throw new InvalidDataError([`${change.entity}: ${change.id} does not exist`]);
      if (change.entity === "trips") deletedTrips.add(change.id);
    } else {
      const row = parseEntity(change.entity, change.value);
      const exists = tables[change.entity].has(row.id);
      if (exists !== (change.op === "update")) {
        throw new InvalidDataError([`${change.entity}: ${row.id} ${exists ? "already exists" : "does not exist"}`]);
      }
      tables[change.entity].set(row.id, row);
      if (change.entity === "trips") deletedTrips.delete(row.id);
    }
  }

  // Deleting a trip keeps its stays and journeys, just ungrouped.
  for (const entity of ["stays", "journeys"] as const) {
    for (const [id, row] of tables[entity] as Map<string, Row & { tripId?: string }>) {
      if (row.tripId && deletedTrips.has(row.tripId)) {
        const ungrouped = { ...row };
        delete ungrouped.tripId;
        tables[entity].set(id, ungrouped);
      }
    }
  }

  const next = normalise({
    ...(Object.fromEntries(ENTITIES.map((entity) => [entity, [...tables[entity].values()]])) as Omit<AtlasData, "ignoredKeys">),
    ignoredKeys: [...ignoredKeys],
  });
  const problems = findProblems(next);
  if (problems.length > 0) throw new InvalidDataError(problems);
  return next;
}

const canonical = (value: unknown): string => JSON.stringify(sameRecord(value));

/** The value with its keys sorted, so that equal records look equal. */
export const sameRecord = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (_, v) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  ));

/** The changes that turn `before` into `after`. Swap the arguments to undo. */
export function diff(before: AtlasData, after: AtlasData): Change[] {
  const changes: Change[] = [];
  for (const entity of ENTITIES) {
    const old = new Map((before[entity] as Row[]).map((row) => [row.id, row]));
    for (const row of after[entity] as Row[]) {
      const previous = old.get(row.id);
      old.delete(row.id);
      if (!previous) changes.push({ op: "create", entity, value: row } as Change);
      else if (previous !== row && canonical(previous) !== canonical(row)) {
        changes.push({ op: "update", entity, value: row } as Change);
      }
    }
    for (const id of old.keys()) changes.push({ op: "delete", entity, id });
  }
  const [was, now] = [new Set(before.ignoredKeys), new Set(after.ignoredKeys)];
  for (const key of now) if (!was.has(key)) changes.push({ op: "ignoreKey", key });
  for (const key of was) if (!now.has(key)) changes.push({ op: "unignoreKey", key });
  return changes;
}
