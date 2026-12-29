import { describe, expect, it } from "vitest";
import { applyChanges, emptyData, exportFile, itinerary, MODES, openTrip, parseFile, saveTrip, type AtlasData, type TripDraft } from "../src/index.ts";
import { create, delhi, japan, journey, kyoto, stay, tokyo, uuid } from "./helpers.ts";

const save = (data: AtlasData, draft: TripDraft) => applyChanges(data, saveTrip(data, draft));
const file = {
  version: 1,
  traveller: "Asha Rao",
  trips: [
    { name: "Japan", start: "Delhi", journeys: [
      { to: "Tokyo", by: "plane", date: "2024-04-02", notes: "Window seat" }, { to: "Kyoto", by: "train" }, { to: "Delhi", by: "plane", date: "2024-04-10" },
    ] },
    { name: "Japan", start: "Tokyo", date: "2019" },
  ],
  places: { Delhi: { id: "gn:1", country: "IN", lat: 28.65, lng: 77.23 }, Tokyo: { country: "JP", lat: 35.69, lng: 139.69 }, Kyoto: { lat: 35.02, lng: 135.75 } },
};
const parse = (value: unknown) => parseFile(JSON.stringify(value));
const change = (edit: (f: typeof file) => void) => {
  const copy = structuredClone(file);
  edit(copy);
  return () => parse(copy);
};

describe("travels file", () => {
  it("reads what a person would write, without any ids", () => {
    const data = parse(file);
    expect(data.trips.map(({ id }) => id)).toEqual(["japan", "japan-2"]);
    expect(data.places.map(({ id }) => id)).toEqual(["custom:kyoto", "custom:tokyo", "gn:1"]);
    expect(itinerary(data).map(({ placeId, date }) => [placeId, date])).toEqual([
      ["custom:tokyo", "2024-04-02"], ["custom:kyoto", "2024-04-02"], ["gn:1", "2024-04-10"],
    ]);
    expect(openTrip(data, "japan-2")!.stops).toMatchObject([{ place: { name: "Tokyo" }, date: "2019" }]);
    expect(parse(file)).toEqual(data);
  });
  it("writes the same thing back, one line to a journey", () => {
    const text = exportFile(parse(file));
    expect(text).toContain('{ "to": "Tokyo", "by": "plane", "date": "2024-04-02", "notes": "Window seat" }');
    const { trips, places, other } = JSON.parse(text);
    expect(trips.map(({ name, start }: { name: string; start: string }) => [name, start])).toEqual([["Japan", "Delhi"], ["Japan", "Tokyo"]]);
    expect(trips[0].journeys).toEqual(file.trips[0]!.journeys);
    expect(places).toEqual(file.places);
    expect(other).toBeUndefined();
    expect(parseFile(text)).toEqual(parse({ ...file, trips: [{ id: "japan", ...file.trips[0] }, { id: "japan-2", ...file.trips[1] }] }));
  });
  it("round trips every mode, and two cities with one name", () => {
    let data = emptyData();
    const paris = { id: "gn:8", name: "Paris", countryCode: "FR", region: "Île-de-France", lat: 48.85, lng: 2.35 };
    const texas = { id: "gn:9", name: "Paris", countryCode: "US", region: "Texas", lat: 33.66, lng: -95.56 };
    for (const mode of MODES) data = save(data, { name: mode, stops: [{ place: paris }, { place: texas, mode, date: "2020" }] });
    const text = exportFile(data);
    expect(Object.keys(JSON.parse(text).places)).toEqual(["Paris", "Paris, Texas"]);
    expect(exportFile(parseFile(text))).toBe(text);
    expect(parseFile(text).places).toEqual(data.places);
  });
  it("links each journey to the one before, for round trips and one-way trips alike", () => {
    const by = "train";
    const data = parse({ ...file, trips: [
      { name: "There and back", start: "Delhi", journeys: [{ to: "Tokyo", by, date: "2024-01" }, { to: "Delhi", by, date: "2024-01" }] },
      { name: "One way", start: "Tokyo", journeys: [{ to: "Kyoto", by, date: "2024-02" }] },
    ] });
    const names = new Map(data.places.map(({ id, name }) => [id, name]));
    expect(itinerary(data).map(({ journey }) => [names.get(journey!.fromPlaceId), names.get(journey!.toPlaceId)])).toEqual([["Delhi", "Tokyo"], ["Tokyo", "Delhi"], ["Tokyo", "Kyoto"]]);
  });
  it("keeps trips from the same month in the order the file has them", () => {
    const trip = (name: string) => ({ name, start: "Delhi", journeys: [{ to: "Tokyo", by: "plane", date: "2024-04" }] });
    const text = exportFile(parse({ ...file, trips: ["Zebra", "Apple", "Mango"].map(trip) }));
    expect(JSON.parse(text).trips.map(({ name }: { name: string }) => name)).toEqual(["Zebra", "Apple", "Mango"]);
  });
  it("loses nothing that a simple trip cannot say", () => {
    // Arrival dates, layovers, loose journeys and homes, as an import could bring.
    const data = applyChanges(emptyData(), [
      ...japan, create("journeys", journey(9, delhi, kyoto, { departAt: "2020-01-01T10:00:00+05:30" })),
      create("stays", stay(10, tokyo, { kind: "transit" })), create("homes", { id: uuid(11), placeId: delhi.id }), { op: "ignoreKey", key: "gone" },
    ]);
    expect(parseFile(exportFile(data))).toEqual(data);
  });
  it("says what is wrong, and where", () => {
    expect(() => parseFile("nope")).toThrow("not valid JSON");
    expect(() => parseFile("[]")).toThrow("not an Atlas file");
    expect(() => parse({ version: 99 })).toThrow("newer version");
    expect(change((f) => { f.trips[0]!.journeys![1]!.to = "Kyotto"; })).toThrow("Trip “Japan”, journey 2: “Kyotto” is not in places.");
    expect(change((f) => { f.trips[0]!.journeys![2]!.date = "2023"; })).toThrow("Trip “Japan”, journey 3: This is earlier than the stop before.");
    expect(change((f) => { f.trips[0]!.journeys![0]!.date = "April"; })).toThrow("Trip “Japan”, journey 1, date: “April” must be YYYY, YYYY-MM or YYYY-MM-DD.");
    expect(change((f) => { f.trips[0]!.date = "2024"; })).toThrow("put dates on its journeys");
    expect(change((f) => { f.trips[0]!.journeys![0]!.by = "rocket"; })).toThrow("Trip “Japan”, journey 1, by: “rocket” must be one of car, train");
    expect(() => parse({ version: 1, trips: [{ name: "Goa", strat: "Goa" }], places: { Goa: { lat: "15", lng: 200 } } })).toThrow([
      "Trip “Goa”, start: is missing.", "Trip “Goa”: “strat” is not something Atlas knows. Check the spelling.",
      "Place “Goa”, lat: must be a number, without quotes.", "Place “Goa”, lng: must be at most 180.",
    ].join("\n"));
  });
});
