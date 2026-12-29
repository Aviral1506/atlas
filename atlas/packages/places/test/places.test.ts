import { describe, expect, it } from "vitest";
import { placeSchema } from "@atlas/data";
import { createGazetteer, fromRow, toPlace, toRow, type City } from "../src/index.ts";
import { parseCities, parseRegions } from "../scripts/geonames.ts";

let id = 1;
const city = (name: string, countryCode: string, region: string, lat: number, lng: number, population: number, ...otherNames: string[]): City => ({
  geonameId: id++, name, countryCode, region, lat, lng, population, timezone: "Etc/UTC", otherNames,
});
const cities = [
  city("Mumbai", "IN", "Maharashtra", 19.07, 72.88, 12_700_000, "Bombay"),
  city("Paris", "FR", "Île-de-France", 48.85, 2.35, 2_140_000),
  city("Paris", "US", "Texas", 33.66, -95.56, 24_800),
  city("Versailles", "FR", "Île-de-France", 48.8, 2.13, 85_000),
  city("São Paulo", "BR", "São Paulo", -23.55, -46.64, 12_400_000),
  city("New York City", "US", "New York", 40.71, -74.01, 8_800_000, "New York"),
  city("York", "GB", "England", 53.96, -1.08, 150_000),
  city("Eastland", "FJ", "", -17, 179.95, 20_000),
];
const gazetteer = createGazetteer(cities);
const names = (query: string) => gazetteer.search(query).map((c) => `${c.name} ${c.countryCode}`);

describe("search", () => {
  it("ranks exact names, then population", () => {
    expect(names("paris")).toEqual(["Paris FR", "Paris US"]);
    expect(names("york")).toEqual(["York GB", "New York City US"]);
  });
  it("handles accents, other names and areas", () => {
    expect(names("sao pau")).toEqual(["São Paulo BR"]);
    expect(names("Bombay")).toEqual(["Mumbai IN"]);
    for (const query of ["Paris, US", "paris, tex", "Paris, United States"]) expect(names(query)).toEqual(["Paris US"]);
  });
  it("returns nothing for blank or unknown text", () => {
    expect([...names("  "), ...names(","), ...names("zzz")]).toEqual([]);
  });
});

describe("nearest", () => {
  it("resolves a suburb to its metro, and gives up far from any city", () => {
    expect(gazetteer.nearest({ lat: 48.81, lng: 2.14 })?.name).toBe("Paris");
    expect(gazetteer.nearest({ lat: 0, lng: -30 })).toBeUndefined();
  });
  it("works across the date line", () => {
    expect(gazetteer.nearest({ lat: -17, lng: -179.95 })?.name).toBe("Eastland");
  });
});

describe("city data", () => {
  it("round-trips and makes valid places", () => {
    for (const c of cities) {
      expect(fromRow(toRow(c))).toEqual(c);
      expect(placeSchema.safeParse(toPlace(c)).success).toBe(true);
    }
  });
  it("reads the GeoNames format and skips districts", () => {
    const line = (code: string) =>
      ["5746545", "Portland", "Portland", "PDX,Portland", "45.52345", "-122.67621", "P", code, "US", "", "OR", "051", "", "", "652503", "12", "15", "America/Los_Angeles", "2024-01-01"].join("\t");
    const parsed = parseCities(`${line("PPLA2")}\n${line("PPLX")}\n`, parseRegions("US.OR\tOregon\tOregon\t1\n"));
    expect(parsed).toEqual([{
      geonameId: 5746545, name: "Portland", countryCode: "US", region: "Oregon", lat: 45.52345, lng: -122.67621,
      population: 652503, timezone: "America/Los_Angeles", otherNames: ["PDX"],
    }]);
  });
});
