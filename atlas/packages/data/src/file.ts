import type { z } from "zod";
import { applyChanges, diff, InvalidDataError, sameRecord, type Change } from "./changes.ts";
import { draftProblems, freeId, itinerary, openTrip, saveTrip, slug, type TripDraft } from "./itinerary.ts";
import { emptyData, ENTITIES, type AtlasData, type EntityName, type Journey, type Place, type Stay, type Trip } from "./schema.ts";
import { formatJson, TRAVELS_VERSION, travelsSchema, type PlaceEntry, type TravelsJson, type TripEntry } from "./travels-format.ts";

export class AtlasFileError extends Error {
  override name = "AtlasFileError";
  /** One line for each mistake. */
  problems: string[] = [this.message];
}

const OWNER_ID = "owner";
const SCHEMA_PATH = "../example/travels.schema.json";

interface TripRecords {
  trip: Trip;
  journeys: Journey[];
  stays: Stay[];
}

/** The records a trip in the file stands for. Their ids follow from the trip's, so reading twice gives the same ones. */
function build(draft: TripDraft & { id: string }, notes: { trip?: string; journeys: (string | undefined)[] }): TripRecords {
  let n = 0;
  const places = [...new Map(draft.stops.map(({ place }) => [place.id, place])).values()];
  const data = applyChanges({ ...emptyData(), places }, saveTrip({ ...emptyData(), places }, draft, () => `${draft.id}/${++n}`));
  return {
    trip: { ...data.trips[0]!, ...(notes.trip && { notes: notes.trip }) },
    journeys: data.journeys.toSorted((a, b) => a.order! - b.order!).map((journey, i) => ({ ...journey, ...(notes.journeys[i] && { notes: notes.journeys[i] }) })),
    stays: data.stays,
  };
}

const withoutIds = (rows: { id: string }[]) => rows.map((row) => JSON.stringify(sameRecord({ ...row, id: "" }))).sort();
const sameRows = (a: { id: string }[], b: { id: string }[]) => {
  const [x, y] = [withoutIds(a), withoutIds(b)];
  return x.length === y.length && x.every((row, i) => row === y[i]);
};

/** The trip as a chain of journeys, or undefined if that would lose anything. */
function simpleTrip(data: AtlasData, trip: Trip): { entry: Omit<TripEntry, "start">; draft: TripDraft; journeys: Journey[] } | undefined {
  const draft = openTrip(data, trip.id);
  if (!draft || draftProblems(draft).length) return undefined;
  const journeys = itinerary(data).flatMap(({ tripId, journey }) => (tripId === trip.id && journey ? [journey] : []));
  const built = build({ ...draft, id: trip.id }, { trip: trip.notes, journeys: journeys.map(({ notes }) => notes) });
  const mine = <T extends { tripId?: string }>(rows: T[]) => rows.filter(({ tripId }) => tripId === trip.id);
  if (!sameRows([built.trip], [{ ...trip, order: undefined } as Trip]) || !sameRows(built.journeys, mine(data.journeys)) || !sameRows(built.stays, mine(data.stays))) return undefined;
  return { entry: { id: trip.id, name: trip.name, notes: trip.notes }, draft, journeys };
}

/** Everything in the dataset, except places that nothing refers to. */
export function exportFile(data: AtlasData): string {
  // As replayed, then any the replay has no step for, such as a day in a city another trip also visits.
  const order = new Set([...itinerary(data).flatMap(({ tripId }) => tripId ?? []), ...data.trips.map(({ id }) => id)]);
  const simple = [...order].flatMap((id) => simpleTrip(data, data.trips.find((trip) => trip.id === id)!) ?? []);
  const told = new Set(simple.map(({ entry }) => entry.id!));

  const other: Partial<Record<EntityName | "ignoredKeys", unknown[]>> = {
    trips: data.trips.filter(({ id }) => !told.has(id)),
    journeys: data.journeys.filter(({ tripId }) => !tripId || !told.has(tripId)),
    stays: data.stays.filter(({ tripId }) => !tripId || !told.has(tripId)),
    homes: data.homes,
    imports: data.imports,
    ignoredKeys: data.ignoredKeys,
  };
  const leftOver = Object.fromEntries(Object.entries(other).filter(([, rows]) => rows.length > 0));

  // Places in the order the trips mention them, each under its own name.
  const byId = new Map(data.places.map((place) => [place.id, place]));
  const used = new Set([
    ...simple.flatMap(({ draft }) => draft.stops.map(({ place }) => place.id)),
    ...(other.journeys as Journey[]).flatMap((journey) => [journey.fromPlaceId, journey.toPlaceId]),
    ...(other.stays as Stay[]).map(({ placeId }) => placeId),
    ...data.homes.map(({ placeId }) => placeId),
  ]);
  const keys = new Map<string, string>();
  const places: Record<string, PlaceEntry> = {};
  for (const id of used) {
    const { name, countryCode: country, region, lat, lng, timezone } = byId.get(id)!;
    let key = name;
    for (let n = 1; Object.hasOwn(places, key); n++) key = n === 1 && (region ?? country) ? `${name}, ${region ?? country}` : `${name} ${n + 1}`;
    keys.set(id, key);
    places[key] = { id: id === placeIdFor(key) ? undefined : id, name: key === name ? undefined : name, country, region, lat, lng, timezone };
  }

  const file: TravelsJson = {
    $schema: SCHEMA_PATH,
    version: TRAVELS_VERSION,
    traveller: data.owner[0]?.name,
    trips: simple.map(({ entry, draft: { stops }, journeys }) => ({
      ...entry,
      start: keys.get(stops[0]!.place.id)!,
      ...(stops.length === 1
        ? { date: stops[0]!.date }
        : { journeys: stops.slice(1).map(({ place, mode, date }, i) => ({ to: keys.get(place.id)!, by: mode!, date, notes: journeys[i]!.notes })) }),
    })),
    places,
    ...(Object.keys(leftOver).length > 0 && { other: leftOver }),
  };
  return `${formatJson(file)}\n`;
}

const placeIdFor = (key: string) => `custom:${slug(key) || key}`;

const mistakes = (lines: string[]) => {
  const error = new AtlasFileError(lines.join("\n"));
  error.problems = lines;
  return error;
};

const EXPECTED: Record<string, string> = { number: "a number, without quotes", string: "text, in quotes", array: "a list", object: "a group in { }", record: "a group in { }" };

/** The checker's own wording is for programmers. */
function plainly(issue: z.core.$ZodIssue, raw: unknown): string {
  const given = issue.path.reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown> | undefined)?.[key], raw);
  if (given === undefined) return "is missing.";
  if (issue.code === "invalid_value") return `“${String(given)}” must be one of ${issue.values.join(", ")}.`;
  if (issue.code === "invalid_type") return `must be ${EXPECTED[issue.expected] ?? issue.expected}.`;
  if (issue.code === "unrecognized_keys") return `${issue.keys.map((key) => `“${key}”`).join(" and ")} is not something Atlas knows. Check the spelling.`;
  if (issue.code === "too_small") return issue.origin === "string" ? "is empty." : `must be at least ${issue.minimum}.`;
  if (issue.code === "too_big") return `must be at most ${issue.maximum}.`;
  return `“${String(given)}” ${issue.message}.`;
}

/** Names the trip and journey a mistake is in, rather than counting from zero. */
function whereIs([list, at, inside, n, ...rest]: PropertyKey[], raw: Partial<TravelsJson>): string {
  if (list === undefined) return "";
  if (list === "places" && at !== undefined) return `Place “${String(at)}”${inside === undefined ? "" : `, ${String(inside)}`}: `;
  if (list !== "trips" || typeof at !== "number") return `${[list, at, inside, n, ...rest].filter((part) => part !== undefined).join(", ")}: `;
  const name: unknown = raw.trips?.[at]?.name;
  const trip = typeof name === "string" && name ? `Trip “${name}”` : `Trip number ${at + 1}`;
  if (inside !== "journeys" || typeof n !== "number") return `${trip}${inside === undefined ? "" : `, ${String(inside)}`}: `;
  return `${[trip, `journey ${n + 1}`, ...rest.map(String)].join(", ")}: `;
}

/** Reads and fully checks a travels file. Throws AtlasFileError saying what is wrong and where. */
export function parseFile(text: string): AtlasData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new AtlasFileError(`This file is not valid JSON. ${error instanceof Error ? error.message : ""}`.trim());
  }
  const version = (raw as { version?: unknown } | null)?.version;
  if (typeof version !== "number") throw new AtlasFileError("This is not an Atlas file.");
  if (version > TRAVELS_VERSION) throw new AtlasFileError("This file was made by a newer version of Atlas.");
  const result = travelsSchema.safeParse(raw);
  if (!result.success) throw mistakes(result.error.issues.map((issue) => `${whereIs(issue.path, raw as Partial<TravelsJson>)}${plainly(issue, raw)}`));
  const { traveller, trips, places: entries, other = {} } = result.data;

  const problems: string[] = [];
  const places = new Map<string, Place>(
    Object.entries(entries).map(([key, { id, name = key, country, ...rest }]) => [key, { id: id ?? placeIdFor(key), name, ...(country && { countryCode: country }), ...rest }]),
  );
  const changes: Change[] = [...places.values()].map((value) => ({ op: "create", entity: "places", value }));
  if (traveller) changes.push({ op: "create", entity: "owner", value: { id: OWNER_ID, name: traveller } });

  const taken = new Set(trips.flatMap(({ id }) => id ?? []));
  for (const [order, { id, name, notes, start, date, journeys }] of trips.entries()) {
    const placeOf = (key: string, where: string) => {
      const place = places.get(key);
      if (!place) problems.push(`Trip “${name}”, ${where}: “${key}” is not in places.`);
      return place;
    };
    const stops = [
      { place: placeOf(start, "start"), date: journeys.length ? undefined : date },
      ...journeys.map(({ to, by, date: on }, i) => ({ place: placeOf(to, `journey ${i + 1}`), mode: by, date: on })),
    ];
    if (journeys.length && date) problems.push(`Trip “${name}”: put dates on its journeys, not on the trip.`);
    if (stops.some(({ place }) => !place)) continue;
    const draft = { id: id ?? freeId(name, taken), name, stops: stops as TripDraft["stops"] };
    taken.add(draft.id);
    const wrong = draftProblems(draft);
    if (wrong.length) {
      problems.push(...wrong.map(({ stop, message }) => `Trip “${name}”, journey ${stop}: ${message}`));
      continue;
    }
    const built = build(draft, { trip: notes, journeys: journeys.map((journey) => journey.notes) });
    changes.push(
      { op: "create", entity: "trips", value: { ...built.trip, order } },
      ...built.journeys.map((value): Change => ({ op: "create", entity: "journeys", value })),
      ...built.stays.map((value): Change => ({ op: "create", entity: "stays", value })),
    );
  }
  if (problems.length) throw mistakes(problems);

  for (const [entity, rows] of Object.entries(other)) {
    if (!Array.isArray(rows) || !(entity === "ignoredKeys" || (ENTITIES as readonly string[]).includes(entity))) throw mistakes([`other: “${entity}” is not something Atlas knows.`]);
    for (const value of rows) changes.push((entity === "ignoredKeys" ? { op: "ignoreKey", key: value } : { op: "create", entity, value }) as Change);
  }
  try {
    return applyChanges(emptyData(), changes);
  } catch (error) {
    if (error instanceof InvalidDataError) throw mistakes(error.problems);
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
