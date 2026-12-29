/** Builds public/world.json and public/majors.json. Run: npm run build:map. State maps come from states.ts. */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { distanceKm } from "@atlas/data";
import { plainName } from "../../../packages/places/scripts/geonames.ts";
import { unwrapDateLine } from "../src/map/unwrap.ts";
import type { Feature, FeatureCollection } from "geojson";
import iso from "i18n-iso-countries";
import { feature, neighbors } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { colour, mainBounds, type Bounds, type Shape } from "./shapes.ts";

const root = new URL("..", import.meta.url).pathname;
const require = createRequire(import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const save = (path: string, value: unknown) => {
  const text = JSON.stringify(value);
  writeFileSync(`${root}public/${path}`, text);
  console.log(`${path}: ${Math.round(text.length / 1024)} KB`);
};

const bounds: Record<string, Bounds> = {};

// Countries with a state map are framed by that.
for (const [code, state] of Object.entries(readJson(`${root}public/regions/index.json`) as Record<string, { bounds: Bounds }>)) bounds[code] = state.bounds;

// Countries
const world: Topology<{ countries: GeometryCollection<{ name: string }> }> = readJson(require.resolve("world-atlas/countries-50m.json"));
delete (world.objects as { land?: unknown }).land;
const special: Record<string, string> = { Kosovo: "XK", Somaliland: "SO", "N. Cyprus": "CY" };
const countries = world.objects.countries;
const nameOf = (g: { properties?: object }) => (g.properties as { name: string }).name;
countries.geometries = countries.geometries.filter((g) => nameOf(g) !== "Antarctica");
const colours = colour(neighbors(countries.geometries));
countries.geometries.forEach((g, i) => {
  const name = nameOf(g);
  const code = special[name] ?? (g.id ? iso.numericToAlpha2(String(g.id)) : undefined) ?? `?${i}`;
  g.properties = { code, name, colour: colours[i] } as never;
  delete g.id;
});
for (const f of (feature(world as never, countries as never) as unknown as FeatureCollection<Shape, { code: string }>).features as Feature<Shape, { code: string }>[]) {
  bounds[f.properties.code] ??= mainBounds(unwrapDateLine(f).geometry);
}
save("world.json", { topology: world, bounds });

// Major cities, kept apart so their labels have room. Capitals count for more than their size.
/** GeoNames gives these small towns the population of their whole district. */
const MISCOUNTED = new Set(["Nowrangapur"]);
const IMPORTANCE: Record<string, number> = { PPLC: 8, PPLA: 4, PPLA2: 2 };
const cities = readFileSync(`${root}../../geonames/cities15000.txt`, "utf8").split("\n").filter(Boolean).map((line) => {
  const f = line.split("\t");
  return { name: plainName(f), population: Number(f[14]), lat: Number(f[4]), lng: Number(f[5]), code: f[7]!, countryCode: f[8]!, score: Number(f[14]) * (IMPORTANCE[f[7]!] ?? 1) };
}).filter((city) => city.code !== "PPLX" && !MISCOUNTED.has(city.name)).sort((a, b) => b.score - a.score);
const largest = new Map<string, number>();
for (const { countryCode, population } of cities) largest.set(countryCode, Math.max(population, largest.get(countryCode) ?? 0));
const majors: Record<string, [string, number, number][]> = {};
const chosen = new Map<string, typeof cities>();
for (const city of cities) {
  const picked = chosen.get(city.countryCode) ?? [];
  const box = bounds[city.countryCode];
  if (picked.length >= 24 || !box || city.score < largest.get(city.countryCode)! * 0.04) continue;
  const span = distanceKm({ lat: box[1], lng: box[0] }, { lat: box[3], lng: box[2] });
  if (picked.some((other) => distanceKm(other, city) < span / 19)) continue;
  picked.push(city);
  chosen.set(city.countryCode, picked);
  (majors[city.countryCode] ??= []).push([city.name, city.lng, city.lat]);
}
save("majors.json", majors);
