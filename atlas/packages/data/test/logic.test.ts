import { describe, expect, it } from "vitest";
import {
  applyChanges, canFollow, chronology, comparePartialDates, distanceKm, emptyData, entriesInRange, exportFile,
  filterData, isPartialDate, latestDay, mergeWith, migrate, parseFile, routes, stats, visitedCities,
} from "../src/index.ts";
import { create, delhi, japan, journey, kyoto, sanFrancisco, stay, tokyo, uuid } from "./helpers.ts";

const data = applyChanges(emptyData(), japan);
const add = (...changes: Parameters<typeof applyChanges>[1]) => applyChanges(data, changes);

describe("partial dates", () => {
  it("accepts real dates of any precision", () => {
    expect(["2015", "2015-04", "2024-02-29"].every(isPartialDate)).toBe(true);
    expect(["2023-02-29", "2015-13", "2015-4", "", "15"].some(isPartialDate)).toBe(false);
  });
  it("sorts and compares vague dates", () => {
    expect(["2016", "2015-04-03", "2015-04", "2015"].sort(comparePartialDates)).toEqual(["2015", "2015-04", "2015-04-03", "2016"]);
    expect(latestDay("2024-02")).toBe("2024-02-29");
    expect(canFollow("2015-04-03", "2015")).toBe(true);
    expect(canFollow("2015-04-03", "2015-03")).toBe(false);
  });
});

describe("the date line", () => {
  it("measures the short way across the Pacific", () => {
    expect(distanceKm(tokyo, sanFrancisco)).toBeGreaterThan(8200);
    expect(distanceKm(tokyo, sanFrancisco)).toBeLessThan(8400);
  });
  it("allows arriving the calendar day before departure, but not two", () => {
    const arriving = (arriveDate: string) => () =>
      add(create("places", sanFrancisco), create("journeys", journey(9, tokyo, sanFrancisco, { departDate: "2024-05-02", arriveDate })));
    expect(arriving("2024-05-01")).not.toThrow();
    expect(arriving("2024-04-30")).toThrow("arrives before it departs");
  });
});

describe("queries", () => {
  it("orders a trip the way it was travelled", () => {
    expect(chronology(data).dated.map((e) => (e.type === "stay" ? e.stay.id : e.journey.id))).toEqual([1, 2, 3, 4, 5].map(uuid));
  });
  it("orders a same-day round trip and separates undated entries", () => {
    const d = "2024-06-01";
    const { dated, undated } = chronology(add(
      create("journeys", journey(12, kyoto, tokyo, { departDate: d, order: 2 })),
      create("journeys", journey(13, tokyo, kyoto, { departDate: d, order: 1 })),
      create("stays", stay(11, kyoto, { start: d, end: d })),
      create("stays", stay(14, delhi)),
    ));
    expect(dated.slice(-3).map((e) => (e.type === "stay" ? e.stay.id : e.journey.id))).toEqual([13, 11, 12].map(uuid));
    expect(undated).toHaveLength(1);
  });
  it("filters by range, mode, country and trip", () => {
    expect(entriesInRange(data, "2024-04-08", "2024-04-09")).toHaveLength(1);
    expect(entriesInRange(data, "2025")).toHaveLength(0);
    expect(filterData(data, { modes: ["train"] }).journeys).toHaveLength(1);
    expect(filterData(data, { countries: ["IN"] }).journeys).toHaveLength(2);
    expect(filterData(data, { countries: ["IN"] }).stays).toHaveLength(0);
    expect(filterData(data, { tripIds: [uuid(1)] }).stays).toHaveLength(0);
    const undated = add(create("stays", stay(14, delhi)));
    expect(filterData(undated, { from: "2024" }).stays).toHaveLength(2);
    expect(filterData(undated, { from: "2024", includeUndated: true }).stays).toHaveLength(3);
  });
  it("counts visits but not layovers", () => {
    const more = add(create("stays", stay(14, delhi, { kind: "transit" })), create("stays", stay(15, tokyo, { start: "2019" })));
    const cities = visitedCities(more);
    expect(cities.map((c) => c.place.name)).toEqual(["Tokyo", "Kyoto"]);
    expect([cities[0]!.firstVisit, cities[0]!.lastVisit]).toEqual(["2019", "2024-04-03"]);
    const s = stats(more);
    expect(s).toMatchObject({ cities: 2, countries: ["JP"], continents: ["Asia"], journeys: 3 });
    expect(s.newCitiesByYear).toEqual([{ year: "2019", cities: 1 }, { year: "2024", cities: 1 }]);
    expect(s.byMode.train!.journeys).toBe(1);
  });
  it("merges both directions of a route, but not different modes", () => {
    const more = add(create("journeys", journey(9, kyoto, tokyo, { mode: "train" })), create("journeys", journey(10, kyoto, tokyo, { mode: "car" })));
    expect(routes(more).map((r) => [r.mode, r.journeys.length]).sort()).toEqual([["car", 1], ["plane", 1], ["plane", 1], ["train", 2]]);
  });
});

describe("files", () => {
  it("explains what is wrong", () => {
    expect(() => parseFile("nope")).toThrow("not valid JSON");
    expect(() => parseFile("[]")).toThrow("not an Atlas file");
    expect(() => parseFile('{"schemaVersion":99}')).toThrow("newer version");
    const file = JSON.parse(exportFile(data));
    expect(() => parseFile(JSON.stringify({ ...file, places: [] }))).toThrow("place does not exist");
    file.stays[0].start = "April";
    expect(() => parseFile(JSON.stringify(file))).toThrow("YYYY");
  });
  it("leaves out unused places", () => {
    expect(parseFile(exportFile(add(create("places", sanFrancisco)))).places).toHaveLength(3);
  });
  it("runs migrations in order", () => {
    const steps = { 1: (f: object) => ({ ...f, a: 1 }), 2: (f: object) => ({ ...f, b: 2 }) };
    expect(migrate({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 2 });
  });
  it("merges without overwriting, repeating imports or losing current data", () => {
    const google = (key: string) => ({ type: "google-timeline", key, editedByUser: false }) as const;
    const current = add(create("stays", stay(20, tokyo, { source: google("a") })));
    const file = add(
      { op: "update", entity: "trips", value: { id: uuid(100), name: "Renamed" } },
      create("stays", stay(21, tokyo, { source: google("a") })),
      create("stays", stay(22, kyoto, { source: google("b") })),
    );
    const plan = mergeWith(current, file);
    expect(plan).toMatchObject({ added: 1, conflicts: 1 });
    const merged = applyChanges(current, plan.changes);
    expect(merged.trips[0]!.name).toBe("Japan");
    expect(merged.stays.map((s) => s.id)).toEqual([2, 4, 20, 22].map(uuid));
    expect(mergeWith(merged, file).changes).toEqual([]);
  });
});
