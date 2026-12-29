import { describe, expect, it } from "vitest";
import {
  applyChanges, defaultTripName, deleteTrip, draftProblems, emptyData, itinerary, openTrip, saveTrip, type TripDraft,
} from "../src/index.ts";
import { create, delhi, japan, journey, kyoto, sanFrancisco, stay, tokyo, uuid } from "./helpers.ts";

let n = 1000;
const newId = () => uuid(n++);
const save = (data: ReturnType<typeof emptyData>, draft: TripDraft) => applyChanges(data, saveTrip(data, draft, newId));
const roundTrip: TripDraft = {
  name: "",
  stops: [{ place: delhi }, { place: tokyo, mode: "plane", date: "2023" }, { place: kyoto, mode: "train" }, { place: delhi, mode: "plane" }],
};

describe("itinerary", () => {
  it("keeps undated legs in place and puts undated trips last", () => {
    let data = save(emptyData(), { name: "Someday", stops: [{ place: tokyo }, { place: kyoto, mode: "car" }] });
    data = applyChanges(data, japan.filter((c) => !("entity" in c && c.entity === "places") || !data.places.some((p) => "value" in c && p.id === c.value.id)));
    data = save(data, roundTrip);
    const steps = itinerary(data);
    expect(steps.map((s) => s.journey!.mode)).toEqual(["plane", "train", "plane", "plane", "train", "plane", "car"]);
    expect(steps.map((s) => s.date)).toEqual(["2023", "2023", "2023", "2024-04-02", "2024-04-07", "2024-04-10", undefined]);
  });
  it("includes a city that no journey reaches, once", () => {
    const data = applyChanges(emptyData(), [...japan, create("places", sanFrancisco), create("stays", stay(50, sanFrancisco, { start: "2020" }))]);
    const steps = itinerary(data);
    expect(steps).toHaveLength(4);
    expect(steps[0]).toMatchObject({ placeId: sanFrancisco.id, date: "2020" });
  });
});

describe("trips", () => {
  it("saves a chain, counts visits but not the return home, and reopens the same", () => {
    const data = save(emptyData(), roundTrip);
    expect(data.journeys).toHaveLength(3);
    expect(data.stays.map((s) => s.placeId).sort()).toEqual([tokyo.id, kyoto.id]);
    const opened = openTrip(data, data.trips[0]!.id)!;
    expect(opened.name).toBe("Tokyo and Kyoto");
    expect(opened.stops.map((s) => [s.place.name, s.mode, s.date])).toEqual([
      ["Delhi", undefined, undefined], ["Tokyo", "plane", "2023"], ["Kyoto", "train", undefined], ["Delhi", "plane", undefined],
    ]);
    expect(applyChanges(data, saveTrip(data, opened, newId))).toEqual(data);
  });
  it("edits in place, dropping legs that are gone", () => {
    const data = save(emptyData(), roundTrip);
    const opened = openTrip(data, data.trips[0]!.id)!;
    const next = save(data, { ...opened, stops: opened.stops.slice(0, 2) });
    expect(next.journeys).toHaveLength(1);
    expect(next.stays).toHaveLength(1);
    expect(data.journeys.map((j) => j.id)).toContain(next.journeys[0]!.id);
  });
  it("handles a single city, and revisiting one", () => {
    const one = save(emptyData(), { name: "", stops: [{ place: tokyo, date: "2015-04" }] });
    expect(openTrip(one, one.trips[0]!.id)!.stops).toEqual([{ place: one.places[0], date: "2015-04" }]);
    const twice = save(emptyData(), { name: "", stops: [{ place: delhi }, { place: tokyo, mode: "plane" }, { place: kyoto, mode: "car" }, { place: tokyo, mode: "car" }] });
    expect(twice.stays).toHaveLength(3);
  });
  it("deletes everything in a trip and nothing else", () => {
    const data = save(emptyData(), roundTrip);
    const both = applyChanges(data, [create("journeys", journey(70, delhi, tokyo))]);
    const left = applyChanges(both, deleteTrip(both, both.trips[0]!.id));
    expect([left.journeys.length, left.stays.length, left.trips.length]).toEqual([1, 0, 0]);
  });
  it("refuses to open a broken chain", () => {
    const data = applyChanges(emptyData(), [
      ...[delhi, tokyo, kyoto].map((p) => create("places", p)), create("trips", { id: uuid(1), name: "X" }),
      create("journeys", journey(2, delhi, tokyo, { tripId: uuid(1), order: 0 })),
      create("journeys", journey(3, kyoto, delhi, { tripId: uuid(1), order: 1 })),
    ]);
    expect(openTrip(data, uuid(1))).toBeUndefined();
  });
  it("explains what a draft is missing", () => {
    const problems = draftProblems({ name: "", stops: [{ place: delhi }, { place: tokyo, date: "2023" }, { place: tokyo, mode: "car", date: "2022-12" }] });
    expect(problems.map((p) => [p.stop, p.field])).toEqual([[1, "mode"], [2, "place"], [2, "date"]]);
  });
  it("names trips after their cities", () => {
    const name = (...places: (typeof delhi)[]) => defaultTripName(places.map((place) => ({ place })));
    expect([name(delhi), name(delhi, tokyo), name(delhi, tokyo, kyoto, sanFrancisco)]).toEqual(["Delhi", "Tokyo", "Tokyo, Kyoto and San Francisco"]);
  });
});
