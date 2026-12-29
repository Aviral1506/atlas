import { describe, expect, it } from "vitest";
import type { Feature, Polygon } from "geojson";
import { applyChanges, emptyData, MODES, saveTrip } from "@atlas/data";
import { citiesPassed, pickAnchors } from "../src/map/context.ts";
import { along, layOutRoutes, mercator, reversed, routePath } from "../src/map/routes.ts";
import { unwrapDateLine } from "../src/map/unwrap.ts";
import { ARRIVE, buildCalendar, buildTimeline, formatDate, momentAt, recapTitle } from "../src/playback.ts";
import { sampleData } from "../src/sample.ts";

const timeline = buildTimeline(sampleData());
const abroad = timeline.legs.findIndex((leg) => leg.international);

describe("timeline", () => {
  it("lights a city when the traveller arrives, not before", () => {
    const jaipur = [...timeline.places.values()].find(({ place }) => place.name === "Jaipur")!;
    expect(jaipur.at).toBe(ARRIVE);
    expect(momentAt(timeline, ARRIVE).travelled).toBe(1);
    expect(momentAt(timeline, ARRIVE / 2).travelled).toBeCloseTo(0.5);
  });
  it("stays on the country, and shows the world only to fly abroad", () => {
    expect(timeline.legs[abroad]!.to.name).toBe("London");
    for (let i = 0; i < abroad; i++) expect(momentAt(timeline, i + 0.5).shot).toMatchObject({ type: "country", code: "IN" });
    expect(momentAt(timeline, abroad + 0.3).shot).toMatchObject({ type: "world" });
    expect(momentAt(timeline, abroad + 0.7).shot).toMatchObject({ type: "country", code: "GB" });
  });
  it("rests where the latest journey ended", () => {
    const rest = momentAt(timeline, timeline.legs.length);
    expect(rest.leg).toBeUndefined();
    expect(rest.shot).toMatchObject({ code: "IN" });
    expect(momentAt(buildTimeline(emptyData()), 0).shot).toBeUndefined();
  });
  it("titles the site after its owner", () => {
    expect(recapTitle("Asha Rao")).toBe("Asha’s travel recap");
    expect(recapTitle(undefined)).toBeUndefined();
  });
  it("samples every way to travel", () => {
    expect(new Set(timeline.legs.map((leg) => leg.mode)).size).toBe(MODES.length - 2);
  });
  it("rests on the last trip, even when an earlier one has a more exact date", () => {
    const place = (id: string, lng: number) => ({ id: `custom:${id}`, name: id, countryCode: "IN", lat: 20, lng });
    const [a, b] = [place("a", 70), place("b", 80)];
    const car = (to: typeof a, date: string) => ({ place: to, mode: "car" as const, date });
    const long = applyChanges(emptyData(), saveTrip(emptyData(), { name: "long", stops: [{ place: a }, car(b, "2026-07-20"), car(a, "2026-08-02")] }));
    const all = applyChanges(long, saveTrip(long, { name: "later", stops: [{ place: a }, car(b, "2026-08")] }));
    const line = buildTimeline(all);
    const last = all.trips.find((t) => t.name === "later")!;
    expect(line.legs.at(-1)!.step.tripId).toBe(last.id);
    expect(momentAt(line, line.legs.length).tripId).toBe(last.id);
  });
  it("shares one line between both directions, and dates undated legs from their trip", () => {
    const london = timeline.routes.filter((r) => r.mode === "plane" && [r.a.name, r.b.name].sort().join() === "Delhi,London");
    expect(london).toHaveLength(1);
    expect(london[0]!.count).toBe(2);
    expect(formatDate(timeline.legs.find((leg) => leg.to.name === "Jabalpur")!.step.date)).toBe("2021");
    expect(formatDate(undefined)).toBe("No date");
    expect(formatDate("2026-04-03")).toBe("April 2026");
  });
});

describe("cities not visited", () => {
  const cities: [number, number][] = [[0, 0], [0.1, 0], [5, 0], [10, 0], [5, 0.5], [0, 10], [10, 10], [5, 5]];
  it("keeps only a few on, apart from each other and from visited cities", () => {
    expect([...pickAnchors(cities, [[10, 0]])]).toEqual([0, 2, 5, 6]);
  });
  it("shows those beside a journey as it passes them", () => {
    const passed = citiesPassed({ points: [[0, 0], [2.5, 0], [5, 0], [7.5, 0], [10, 0]], lengths: [0, 2.5, 5, 7.5, 10] }, cities, 14);
    expect(passed.map(({ index }) => index)).toEqual([0, 2, 3]);
    const showing = (at: number) => passed.filter(({ from, until }) => at >= from && at <= until).map(({ index }) => index);
    expect([showing(0.05), showing(0.5), showing(0.95)]).toEqual([[0], [2], [3]]);
  });
});

describe("calendar", () => {
  const place = (id: string, lng: number) => ({ id: `custom:${id}`, name: id, countryCode: "IN", lat: 20, lng });
  const [a, b] = [place("a", 70), place("b", 80)];
  const car = (to: typeof a, date: string) => ({ place: to, mode: "car" as const, date });
  const year = buildTimeline(applyChanges(emptyData(), saveTrip(emptyData(), {
    name: "year", stops: [{ place: a }, car(b, "2026-02"), car(a, "2026-07-01"), car(b, "2026-07-09"), car(a, "2026-07-30")],
  })));

  it("shows all 12 months, with a dot for each journey in its own month", () => {
    const { spans, dots } = buildCalendar(year);
    expect(spans.map(({ legs }) => legs)).toEqual([0, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0]);
    expect(dots.map((dot) => Math.floor(dot * 12))).toEqual([1, 6, 6, 6]);
  });
  it("reaches each dot on arrival, and drags back to the same moment", () => {
    const { dots, toBar, toPosition } = buildCalendar(year);
    expect(toBar(1 + ARRIVE)).toBeCloseTo(dots[1]!);
    expect([toBar(0), toBar(4)]).toEqual([0, 1]);
    for (const position of [0, 0.4, 1.82, 2.5, 3.9, 4]) expect(toPosition(toBar(position))).toBeCloseTo(position);
  });
  it("shows years once there are several, and keeps undated trips at the end", () => {
    const { spans, dots } = buildCalendar(timeline);
    expect(spans.map(({ label }) => label)).toEqual(["2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "No date"]);
    expect(dots).toEqual([...dots].sort((x, y) => x - y));
  });
});

const spot = (name: string, lng: number, lat: number) => ({ id: `custom:${name}`, name, lng, lat });

describe("shapes", () => {
  it("bends routes past cities they do not stop at", () => {
    const places = [...timeline.places.values()].map(({ place }) => place);
    const paths = layOutRoutes(timeline.routes, places);
    const jaipur = places.find((place) => place.name === "Jaipur")!;
    const [x, y] = mercator(jaipur.lng, jaipur.lat);
    const bhuj = timeline.routes.find((r) => [r.a.name, r.b.name].includes("Bhuj"))!;
    expect(Math.min(...paths.get(bhuj.id)!.points.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeGreaterThan(0.0015);
  });
  it("crosses the Pacific the short way, in either direction", () => {
    const path = routePath({ a: spot("Tokyo", 139.7, 35.7), b: spot("San Francisco", -122.4, 37.8), mode: "plane" });
    expect(Math.abs(path.points.at(-1)![0] - path.points[0]![0])).toBeCloseTo(98 / 360, 2);
    const total = path.lengths.at(-1)!;
    const [there, back] = [along(path, total * 0.25), along(reversed(path), total * 0.75)];
    expect(back.x).toBeCloseTo(there.x);
    expect(back.dx).toBeCloseTo(-there.dx);
  });
  it("keeps a country over the date line in one piece", () => {
    const shape: Feature<Polygon> = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[150, 60], [-170, 60], [-170, 70], [150, 70], [150, 60]]] } };
    const [ring] = unwrapDateLine(shape).geometry.coordinates[0] as number[][][];
    expect(ring!.map(([lng]) => lng)).toEqual([150, 190, 190, 150, 150]);
  });
});
