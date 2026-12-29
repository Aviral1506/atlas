import {
  comparePartialDates, distanceKm, itinerary, type AtlasData, type Mode, type PartialDate, type Place, type Step,
} from "@atlas/data";

/** The point in a step where the traveller arrives; the rest is a pause to look. */
export const ARRIVE = 0.82;
/** On an international trip, where the camera leaves the world view for the destination. */
export const DESCEND = 0.6;

/** Slower ways to travel take longer to watch, within reason. */
const PACE: Partial<Record<Mode, number>> = { bicycle: 1.35, walk: 1.6, ferry: 1.3 };

export interface Leg {
  step: Step;
  from?: Place;
  to: Place;
  mode?: Mode;
  international: boolean;
  /** Milliseconds at normal speed. */
  duration: number;
}

export interface RouteLine {
  id: string;
  /** Ends in a fixed order, so both directions share one line. */
  a: Place;
  b: Place;
  mode: Mode;
  count: number;
  firstLeg: number;
  /** Trips that used this line. */
  trips: Set<string | undefined>;
}

/** What the camera should frame. A new key means a new shot. */
export type Shot =
  | { key: string; type: "country"; code: string }
  | { key: string; type: "places"; places: Place[] }
  | { key: string; type: "world"; places: Place[] };

/**
 * Position runs from 0 to legs.length: the whole part is the leg, the rest is
 * progress through it. Everything on screen follows from that one number, so
 * playing, dragging and jumping can never disagree.
 */
export interface Timeline {
  legs: Leg[];
  routes: RouteLine[];
  /** When each place and country first lights up. */
  places: Map<string, { place: Place; at: number; visits: number }>;
  countries: Map<string, { at: number; place: Place }>;
}

export const routeId = (a: string, b: string, mode: Mode) => [...[a, b].sort(), mode].join("|");

export function buildTimeline(data: AtlasData): Timeline {
  const byId = new Map(data.places.map((place) => [place.id, place]));
  const legs = itinerary(data).map((step): Leg => {
    const to = byId.get(step.placeId)!;
    const from = step.journey && byId.get(step.journey.fromPlaceId);
    if (!from) return { step, to, international: false, duration: 1400 };
    const international = from.countryCode !== to.countryCode;
    const km = distanceKm(from, to);
    const duration = international && step.journey!.mode === "plane" ? 5200 : (1700 + Math.min(km, 2000) * 0.7) * (PACE[step.journey!.mode] ?? 1);
    return { step, from, to, mode: step.journey!.mode, international, duration };
  });

  const routes = new Map<string, RouteLine>();
  const places: Timeline["places"] = new Map();
  const countries: Timeline["countries"] = new Map();
  const light = (place: Place, at: number, visit: boolean) => {
    const known = places.get(place.id);
    if (known) known.visits += Number(visit);
    else places.set(place.id, { place, at, visits: Number(visit) });
    if (place.countryCode && !countries.has(place.countryCode)) countries.set(place.countryCode, { at, place });
  };

  legs.forEach(({ step, from, to, mode }, i) => {
    if (from && mode) {
      light(from, i, false);
      const id = routeId(from.id, to.id, mode);
      const route = routes.get(id);
      if (route) {
        route.count += 1;
        route.trips.add(step.tripId);
      } else {
        const [a, b] = from.id < to.id ? [from, to] : [to, from];
        routes.set(id, { id, a, b, mode, count: 1, firstLeg: i, trips: new Set([step.tripId]) });
      }
    }
    light(to, i + (from ? ARRIVE : 0.1), true);
  });
  return { legs, routes: [...routes.values()], places, countries };
}

export interface Moment {
  /** Undefined once everything has been replayed. */
  leg?: Leg;
  index: number;
  /** How far along the route the vehicle is, 0 to 1. */
  travelled: number;
  shot?: Shot;
  /** The trip to draw most strongly: the one being replayed, or the latest. */
  tripId?: string;
}

const smooth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

function placeShot(place: Place): Shot {
  return place.countryCode
    ? { key: `country:${place.countryCode}`, type: "country", code: place.countryCode }
    : { key: `place:${place.id}`, type: "places", places: [place] };
}

export function momentAt({ legs }: Timeline, position: number): Moment {
  const index = Math.min(Math.floor(position), legs.length);
  const leg = legs[index];
  if (!leg) {
    const last = latestLeg(legs);
    return { index, travelled: 1, shot: last && placeShot(last.to), tripId: last?.step.tripId };
  }
  const progress = position - index;
  const travelled = smooth(Math.min(progress / ARRIVE, 1));
  let shot = placeShot(leg.to);
  if (leg.from && leg.international) {
    const ends = [leg.from, leg.to];
    if (leg.mode === "plane") {
      if (progress < DESCEND) shot = { key: `flight:${index}`, type: "world", places: ends };
    } else if (progress < ARRIVE) shot = { key: `crossing:${index}`, type: "places", places: ends };
  }
  return { leg, index, travelled, shot, tripId: leg.step.tripId };
}

/** Where the traveller is now: the end of the latest dated leg, else of the last one. */
function latestLeg(legs: Leg[]): Leg | undefined {
  let latest: Leg | undefined;
  for (const leg of legs) {
    const { date } = leg.step;
    if (!date) continue;
    // "August" could be after "2 August", so compare only what both dates say; on a tie the later leg wins.
    const known = Math.min(date.length, latest?.step.date!.length ?? date.length);
    if (!latest || comparePartialDates(date.slice(0, known), latest.step.date!.slice(0, known)) >= 0) latest = leg;
  }
  return latest ?? legs.at(-1);
}

/** Named after the dataset's owner. */
export function recapTitle(owner: string | undefined): string | undefined {
  const name = owner?.trim().split(/\s+/)[0];
  return name ? `${name}’s travel recap` : undefined;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface DateParts {
  month?: string;
  year?: string;
}

export function dateParts(date: PartialDate | undefined): DateParts {
  if (!date) return {};
  const [year, month] = date.split("-");
  return { year, month: month && MONTHS[+month - 1] };
}

/** Atlas shows months and years only. Days are still stored, and still decide the order. */
export const formatDate = (date: PartialDate | undefined): string => {
  const { month, year } = dateParts(date);
  return [month, year].filter(Boolean).join(" ") || "No date";
};

export const today = (now = new Date()): PartialDate =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/** The playback bar: a calendar, rather than a count of journeys. */
export interface Calendar {
  /** Equal spans of the bar: the 12 months of a single year, otherwise one per year. */
  spans: { label: string; short: string; legs: number }[];
  /** Where each leg's dot sits on the bar, 0 to 1. The traveller reaches it on arrival. */
  dots: number[];
  toBar: (position: number) => number;
  toPosition: (bar: number) => number;
}

export function buildCalendar({ legs }: Timeline): Calendar {
  const years = [...new Set(legs.flatMap(({ step }) => (step.date ? [+step.date.slice(0, 4)] : [])))].sort((a, b) => a - b);
  const byMonth = years.length === 1;
  const spans: Calendar["spans"] = byMonth
    ? MONTHS.map((month) => ({ label: month.slice(0, 3), short: month[0]!, legs: 0 }))
    : years.length
      ? Array.from({ length: years.at(-1)! - years[0]! + 1 }, (_, i) => ({ label: String(years[0]! + i), short: `’${String(years[0]! + i).slice(2)}`, legs: 0 }))
      : [];
  if (legs.length === 0 || legs.some(({ step }) => !step.date)) spans.push({ label: "No date", short: "?", legs: 0 });

  // The bar only ever runs forwards, so a leg never sits before the one it follows.
  let latest = 0;
  const homes = legs.map(({ step: { date } }) => {
    const own = !date ? spans.length - 1 : !byMonth ? +date.slice(0, 4) - years[0]! : date.length > 4 ? +date.slice(5, 7) - 1 : latest;
    latest = Math.max(latest, own);
    spans[latest]!.legs += 1;
    return latest;
  });
  const placed = spans.map(() => 0);
  const dots = homes.map((home) => (home + (placed[home]!++ + 0.5) / spans[home]!.legs) / spans.length);

  const knots: [position: number, bar: number][] = [[0, 0], ...dots.map((dot, i): [number, number] => [i + ARRIVE, dot]), [legs.length, 1]];
  const between = (value: number, from: 0 | 1, to: 0 | 1) => {
    const next = Math.max(1, knots.findIndex((knot) => knot[from] >= value));
    const [a, b] = [knots[next - 1]!, knots[next]!];
    return a[to] + ((value - a[from]) / (b[from] - a[from] || 1)) * (b[to] - a[to]);
  };
  const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
  return {
    spans, dots,
    toBar: (position) => (legs.length ? between(clamp(position, legs.length), 0, 1) : 1),
    toPosition: (bar) => (legs.length ? between(clamp(bar, 1), 1, 0) : 0),
  };
}
