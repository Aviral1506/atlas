import { continentOf, type Continent } from "./continents.ts";
import { comparePartialDates, earliestDay, latestDay, type PartialDate } from "./dates.ts";
import type { AtlasData, Journey, Mode, Place, Stay } from "./schema.ts";

export type Entry =
  | { type: "stay"; date?: PartialDate; stay: Stay }
  | { type: "journey"; date?: PartialDate; journey: Journey };

export interface Filter {
  from?: PartialDate;
  to?: PartialDate;
  /** Whether undated entries pass a date range. Default false. */
  includeUndated?: boolean;
  modes?: readonly Mode[];
  countries?: readonly string[];
  tripIds?: readonly string[];
}

const stayDate = (stay: Stay) => stay.start ?? stay.end;
const journeyDate = (journey: Journey) => journey.departDate ?? journey.arriveDate;

/** Narrows stays and journeys. Modes apply to journeys only. */
export function filterData(data: AtlasData, filter: Filter): AtlasData {
  const country = new Map(data.places.map((place) => [place.id, place.countryCode]));
  const inRange = (start?: PartialDate, end?: PartialDate) => {
    if (!filter.from && !filter.to) return true;
    const first = start ?? end;
    if (!first) return filter.includeUndated ?? false;
    return (
      (!filter.to || earliestDay(first) <= latestDay(filter.to)) &&
      (!filter.from || latestDay(end ?? first) >= earliestDay(filter.from))
    );
  };
  const inCountry = (...placeIds: string[]) =>
    !filter.countries || placeIds.some((id) => filter.countries!.includes(country.get(id) ?? ""));
  const inTrip = (tripId?: string) => !filter.tripIds || (tripId !== undefined && filter.tripIds.includes(tripId));

  return {
    ...data,
    stays: data.stays.filter((s) => inRange(s.start, s.end) && inCountry(s.placeId) && inTrip(s.tripId)),
    journeys: data.journeys.filter(
      (j) =>
        inRange(j.departDate, j.arriveDate) &&
        inCountry(j.fromPlaceId, j.toPlaceId) &&
        inTrip(j.tripId) &&
        (!filter.modes || filter.modes.includes(j.mode)),
    ),
  };
}

const compareIds = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function compareSameDayJourneys(a: Journey, b: Journey): number {
  if (a.order !== undefined && b.order !== undefined && a.order !== b.order) return a.order - b.order;
  return (
    Number(a.order === undefined) - Number(b.order === undefined) ||
    Number(a.departAt === undefined) - Number(b.departAt === undefined) ||
    (a.departAt && b.departAt ? Date.parse(a.departAt) - Date.parse(b.departAt) : 0) ||
    compareIds(a, b)
  );
}

/** Puts each stay after the journey that arrives there, else before the one that leaves. */
function orderSameDate(stays: Stay[], journeys: Journey[], date?: PartialDate): Entry[] {
  const entries: Entry[] = journeys.toSorted(compareSameDayJourneys).map((journey) => ({ type: "journey", date, journey }));
  for (const stay of stays.toSorted(compareIds)) {
    const at = (key: "toPlaceId" | "fromPlaceId") =>
      entries.findIndex((entry) => entry.type === "journey" && entry.journey[key] === stay.placeId);
    const arrival = at("toPlaceId");
    const departure = at("fromPlaceId");
    const index = arrival >= 0 ? arrival + 1 : departure >= 0 ? departure : entries.length;
    entries.splice(index, 0, { type: "stay", date, stay });
  }
  return entries;
}

/** Every stay and journey in travel order, with undated entries kept apart. */
export function chronology(data: AtlasData): { dated: Entry[]; undated: Entry[] } {
  const groups = new Map<PartialDate | undefined, { stays: Stay[]; journeys: Journey[] }>();
  const group = (date?: PartialDate) => {
    if (!groups.has(date)) groups.set(date, { stays: [], journeys: [] });
    return groups.get(date)!;
  };
  for (const stay of data.stays) group(stayDate(stay)).stays.push(stay);
  for (const journey of data.journeys) group(journeyDate(journey)).journeys.push(journey);

  const undated = groups.get(undefined);
  const dates = [...groups.keys()].filter((date) => date !== undefined).sort(comparePartialDates);
  return {
    dated: dates.flatMap((date) => orderSameDate(groups.get(date)!.stays, groups.get(date)!.journeys, date)),
    undated: undated ? orderSameDate(undated.stays, undated.journeys) : [],
  };
}

export function entriesInRange(data: AtlasData, from?: PartialDate, to?: PartialDate): Entry[] {
  return chronology(filterData(data, { from, to })).dated;
}

export interface VisitedCity {
  place: Place;
  stays: Stay[];
  firstVisit?: PartialDate;
  lastVisit?: PartialDate;
}

/** Cities with at least one visit. Layovers do not count. Most visited first. */
export function visitedCities(data: AtlasData): VisitedCity[] {
  const places = new Map(data.places.map((place) => [place.id, place]));
  const cities = new Map<string, VisitedCity>();
  for (const stay of data.stays) {
    if (stay.kind !== "visit") continue;
    const city = cities.get(stay.placeId) ?? { place: places.get(stay.placeId)!, stays: [] };
    city.stays.push(stay);
    cities.set(stay.placeId, city);
  }
  for (const city of cities.values()) {
    const dates = city.stays.map(stayDate).filter((date) => date !== undefined).sort(comparePartialDates);
    if (dates.length > 0) {
      city.firstVisit = dates[0];
      city.lastVisit = dates.at(-1);
    }
  }
  return [...cities.values()].sort(
    (a, b) => b.stays.length - a.stays.length || a.place.name.localeCompare(b.place.name, "en") || compareIds(a.place, b.place),
  );
}

export interface Route {
  /** Stable while the pair of cities and the mode stay the same. */
  id: string;
  from: Place;
  to: Place;
  mode: Mode;
  distanceKm: number;
  journeys: Journey[];
}

/** One line per pair of cities and mode; both directions share it. */
export function routes(data: AtlasData): Route[] {
  const places = new Map(data.places.map((place) => [place.id, place]));
  const result = new Map<string, Route>();
  for (const journey of data.journeys) {
    const id = [...[journey.fromPlaceId, journey.toPlaceId].sort(), journey.mode].join("|");
    const route = result.get(id);
    if (route) route.journeys.push(journey);
    else {
      result.set(id, {
        id,
        from: places.get(journey.fromPlaceId)!,
        to: places.get(journey.toPlaceId)!,
        mode: journey.mode,
        distanceKm: journey.distanceKm,
        journeys: [journey],
      });
    }
  }
  return [...result.values()];
}

export interface Stats {
  cities: number;
  countries: string[];
  continents: Continent[];
  journeys: number;
  distanceKm: number;
  byMode: Partial<Record<Mode, { journeys: number; distanceKm: number }>>;
  /** Cities by the year of their first dated visit. */
  newCitiesByYear: { year: string; cities: number }[];
}

export function stats(data: AtlasData): Stats {
  const cities = visitedCities(data);
  const countries = [...new Set(cities.flatMap(({ place }) => place.countryCode ?? []))].sort();
  const byMode: Stats["byMode"] = {};
  for (const { mode, distanceKm } of data.journeys) {
    const total = (byMode[mode] ??= { journeys: 0, distanceKm: 0 });
    total.journeys += 1;
    total.distanceKm += distanceKm;
  }
  const years = new Map<string, number>();
  for (const { firstVisit } of cities) {
    if (firstVisit) years.set(firstVisit.slice(0, 4), (years.get(firstVisit.slice(0, 4)) ?? 0) + 1);
  }
  return {
    cities: cities.length,
    countries,
    continents: [...new Set(countries.flatMap((code) => continentOf(code) ?? []))].sort(),
    journeys: data.journeys.length,
    distanceKm: data.journeys.reduce((sum, journey) => sum + journey.distanceKm, 0),
    byMode,
    newCitiesByYear: [...years].sort(([a], [b]) => (a < b ? -1 : 1)).map(([year, count]) => ({ year, cities: count })),
  };
}
