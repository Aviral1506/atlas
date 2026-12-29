import { canFollow, comparePartialDates, type PartialDate } from "./dates.ts";
import type { Change } from "./changes.ts";
import { chronology } from "./queries.ts";
import type { AtlasData, Journey, Mode, Place, Stay } from "./schema.ts";

/** One thing to replay: a journey, or a city someone was simply in. */
export interface Step {
  id: string;
  placeId: string;
  journey?: Journey;
  /** Its own date, or the nearest earlier one in the same trip. */
  date?: PartialDate;
  tripId?: string;
}

/**
 * Everything in the order to replay it. Trips stay together, so an undated leg
 * keeps its place among dated ones. Wholly undated trips come last.
 */
export function itinerary(data: AtlasData): Step[] {
  const { dated, undated } = chronology(data);
  const orders = new Map(data.trips.map(({ id, order }) => [id, order]));
  const groups = new Map<string, { date?: PartialDate; index: number; order: number; journeys: Journey[]; stays: Stay[] }>();
  [...dated, ...undated].forEach((entry, index) => {
    const item = entry.type === "stay" ? entry.stay : entry.journey;
    const key = item.tripId ?? item.id;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { index, order: orders.get(key) ?? Infinity, journeys: [], stays: [] }));
    if (entry.date && (!group.date || comparePartialDates(entry.date, group.date) < 0)) group.date = entry.date;
    if (entry.type === "stay") group.stays.push(entry.stay);
    else group.journeys.push(entry.journey);
  });

  const inOrder = [...groups.values()].sort((a, b) => {
    const tie = a.order === b.order ? a.index - b.index : a.order - b.order;
    if (a.date && b.date) return comparePartialDates(a.date, b.date) || tie;
    return Number(!a.date) - Number(!b.date) || tie;
  });
  const travelled = new Set(data.journeys.flatMap((j) => [j.fromPlaceId, j.toPlaceId]));
  return inOrder.flatMap((group) => {
    const journeys = group.journeys.every((j) => j.order !== undefined)
      ? group.journeys.toSorted((a, b) => a.order! - b.order!)
      : group.journeys;
    let date = group.date;
    const steps: Step[] = journeys.map((journey) => {
      date = journey.departDate ?? journey.arriveDate ?? date;
      return { id: journey.id, placeId: journey.toPlaceId, journey, date, tripId: journey.tripId };
    });
    // A city no journey reaches still deserves its moment.
    for (const stay of group.stays) {
      if (!travelled.has(stay.placeId)) {
        steps.push({ id: stay.id, placeId: stay.placeId, date: stay.start ?? stay.end ?? date, tripId: stay.tripId });
      }
    }
    return steps;
  });
}

export interface TripStop {
  place: Place;
  /** How you got here. Every stop needs one except the first. */
  mode?: Mode;
  /** The day you travelled here, or were here if it is the only stop. */
  date?: PartialDate;
}

export interface TripDraft {
  /** Set when editing an existing trip. */
  id?: string;
  /** Blank names itself after its cities. */
  name: string;
  stops: TripStop[];
}

export type DraftProblem = { stop: number; field: "place" | "mode" | "date"; message: string };

export function draftProblems(draft: TripDraft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  let latest: PartialDate | undefined;
  draft.stops.forEach((stop, i) => {
    if (i > 0 && stop.place.id === draft.stops[i - 1]!.place.id) {
      problems.push({ stop: i, field: "place", message: `This is the same city as the stop before.` });
    }
    if (i > 0 && !stop.mode) problems.push({ stop: i, field: "mode", message: `Choose how you got to ${stop.place.name}.` });
    if ((i > 0 || draft.stops.length === 1) && stop.date) {
      if (latest && !canFollow(latest, stop.date)) {
        problems.push({ stop: i, field: "date", message: "This is earlier than the stop before." });
      } else latest = stop.date;
    }
  });
  return problems;
}

export function defaultTripName(stops: TripStop[]): string {
  const [first, ...rest] = [...new Set(stops.map((stop) => stop.place.name))];
  if (!first) return "Trip";
  if (rest.length === 0) return first;
  if (rest.length > 3) return `${first} to ${rest.at(-1)}`;
  return rest.length === 1 ? rest[0]! : `${rest.slice(0, -1).join(", ")} and ${rest.at(-1)}`;
}

/** "New York" becomes "new-york". Any alphabet. */
export const slug = (name: string): string =>
  name.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC").toLowerCase().replace(/[^\p{Letter}\p{Number}\p{Mark}]+/gu, "-").replace(/^-+|-+$/g, "");

/** A readable id that no other trip has. */
export function freeId(name: string, taken: ReadonlySet<string>): string {
  const base = slug(name) || "trip";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

const manual = { type: "manual", editedByUser: false } as const;

/** The changes that save a draft, as a new trip or over the one it came from. */
export function saveTrip(data: AtlasData, draft: TripDraft, newId: () => string = () => crypto.randomUUID()): Change[] {
  const { stops } = draft;
  const name = draft.name.trim() || defaultTripName(stops);
  const tripId = draft.id ?? freeId(name, new Set(data.trips.map((trip) => trip.id)));
  const previous = data.trips.find((trip) => trip.id === tripId);
  const changes: Change[] = [];
  const trip = { ...previous, id: tripId, name };
  changes.push({ op: previous ? "update" : "create", entity: "trips", value: trip });

  const known = new Set(data.places.map((place) => place.id));
  for (const { place } of stops) {
    if (known.has(place.id)) continue;
    known.add(place.id);
    changes.push({ op: "create", entity: "places", value: place });
  }

  // Keep the ids, notes and source of whatever already sat in each position.
  const oldJourneys = tripJourneys(data, tripId);
  const oldStays = new Map(data.stays.filter((stay) => stay.tripId === tripId).map((stay) => [stay.id, stay]));
  const edited = (source: Journey["source"]) => ({ ...source, editedByUser: source.type !== "manual" || source.editedByUser });

  stops.slice(1).forEach((stop, i) => {
    const old = oldJourneys.shift();
    const value: Journey = {
      id: old?.id ?? newId(),
      fromPlaceId: stops[i]!.place.id,
      toPlaceId: stop.place.id,
      mode: stop.mode ?? "unknown",
      departDate: stop.date,
      order: i,
      distanceKm: 0,
      tripId,
      notes: old?.notes,
      source: old ? edited(old.source) : manual,
    };
    changes.push({ op: old ? "update" : "create", entity: "journeys", value });
  });
  for (const { id } of oldJourneys) changes.push({ op: "delete", entity: "journeys", id });

  stops.forEach((stop, i) => {
    const last = i === stops.length - 1;
    if (stops.length > 1 && (i === 0 || (last && stop.place.id === stops[0]!.place.id))) return;
    const old = [...oldStays.values()].find((stay) => stay.placeId === stop.place.id);
    if (old) oldStays.delete(old.id);
    const value: Stay = {
      id: old?.id ?? newId(),
      placeId: stop.place.id,
      start: stop.date,
      end: stops[i + 1]?.date,
      kind: old?.kind ?? "visit",
      tripId,
      notes: old?.notes,
      source: old ? edited(old.source) : manual,
    };
    changes.push({ op: old ? "update" : "create", entity: "stays", value });
  });
  for (const id of oldStays.keys()) changes.push({ op: "delete", entity: "stays", id });
  return changes;
}

const tripJourneys = (data: AtlasData, tripId: string): Journey[] =>
  itinerary(data).flatMap((step) => (step.tripId === tripId && step.journey ? [step.journey] : []));

/** Undefined if the trip is not one unbroken chain of cities, so cannot be edited as one. */
export function openTrip(data: AtlasData, tripId: string): TripDraft | undefined {
  const trip = data.trips.find((t) => t.id === tripId);
  if (!trip) return undefined;
  const places = new Map(data.places.map((place) => [place.id, place]));
  const journeys = tripJourneys(data, tripId);
  if (journeys.length === 0) {
    const stays = data.stays.filter((stay) => stay.tripId === tripId);
    if (stays.length !== 1) return undefined;
    return { id: tripId, name: trip.name, stops: [{ place: places.get(stays[0]!.placeId)!, date: stays[0]!.start }] };
  }
  if (journeys.some((journey, i) => i > 0 && journey.fromPlaceId !== journeys[i - 1]!.toPlaceId)) return undefined;
  return {
    id: tripId,
    name: trip.name,
    stops: [
      { place: places.get(journeys[0]!.fromPlaceId)! },
      ...journeys.map((j) => ({ place: places.get(j.toPlaceId)!, mode: j.mode, date: j.departDate ?? j.arriveDate })),
    ],
  };
}

/** Removes a trip together with its journeys and stays. */
export function deleteTrip(data: AtlasData, tripId: string): Change[] {
  const removed = [
    ...data.journeys.filter((j) => j.tripId === tripId).map((j) => ({ entity: "journeys" as const, item: j })),
    ...data.stays.filter((s) => s.tripId === tripId).map((s) => ({ entity: "stays" as const, item: s })),
  ];
  return [
    ...removed.map(({ entity, item }): Change => ({ op: "delete", entity, id: item.id })),
    // So that importing the same Timeline again does not bring them back.
    ...removed.flatMap(({ item }): Change[] => (item.source.key ? [{ op: "ignoreKey", key: item.source.key }] : [])),
    { op: "delete", entity: "trips", id: tripId },
  ];
}
