/** Builds public/world.json, public/regions/*.json and public/majors.json. Run: npm run build:map */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { distanceKm } from "@atlas/data";
import { plainName } from "../../../packages/places/scripts/geonames.ts";
import { unwrapDateLine } from "../src/map/unwrap.ts";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import iso from "i18n-iso-countries";
import { feature, merge, neighbors } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";
import type { GeometryCollection, Topology } from "topojson-specification";

type Shape = Polygon | MultiPolygon;
type Bounds = [west: number, south: number, east: number, north: number];
const COLOURS = 6;
const root = new URL("..", import.meta.url).pathname;
const require = createRequire(import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const save = (path: string, value: unknown) => {
  const text = JSON.stringify(value);
  writeFileSync(`${root}public/${path}`, text);
  console.log(`${path}: ${Math.round(text.length / 1024)} KB`);
};

/** Neighbours never share a colour; otherwise colours are spread evenly. */
function colour(adjacent: number[][]): number[] {
  const used = Array<number>(COLOURS).fill(0);
  const result: number[] = [];
  adjacent.forEach((near, i) => {
    const taken = new Set(near.map((n) => result[n]));
    const free = used.map((count, c) => ({ count, c })).filter(({ c }) => !taken.has(c));
    const pick = (free.length ? free : used.map((count, c) => ({ count, c }))).sort((a, b) => a.count - b.count)[0]!.c;
    result[i] = pick;
    used[pick]! += 1;
  });
  return result;
}

/** Frames the mainland: leaves out far smaller pieces, such as overseas territories. */
function mainBounds(shape: Shape): Bounds {
  const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  const boxes = polygons.map((rings) => {
    const box: Bounds = [540, 90, -540, -90];
    for (const [x, y] of rings[0]! as [number, number][]) {
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    return { box, area: (box[2] - box[0]) * (box[3] - box[1]) * Math.cos(((box[1] + box[3]) / 2) * (Math.PI / 180)) };
  });
  const largest = Math.max(...boxes.map((b) => b.area));
  return boxes.filter((b) => b.area >= largest * 0.2).reduce<Bounds>(
    (all, { box }) => [Math.min(all[0], box[0]), Math.min(all[1], box[1]), Math.max(all[2], box[2]), Math.max(all[3], box[3])],
    [540, 90, -540, -90],
  ).map((v) => Math.round(v * 100) / 100) as Bounds;
}

const bounds: Record<string, Bounds> = {};

// Regions: one file per country in map-data, named by its three-letter code.
const mapData = `${root}../../map-data/`;
const regionCodes: string[] = [];
const regionOutlines = new Map<string, Shape>();
for (const file of existsSync(mapData) ? readdirSync(mapData).filter((name) => name.endsWith(".geojson")) : []) {
  const code = iso.alpha3ToAlpha2(file.slice(0, 3))!;
  const source: FeatureCollection<Shape> = readJson(mapData + file);
  const raw = topology({ regions: source }, 1e6) as unknown as Topology<{ regions: GeometryCollection }>;
  const weighted = presimplify(raw as never) as never;
  const topo = simplify(weighted, 0.00012) as unknown as typeof raw;
  const geometries = topo.objects.regions.geometries;
  const colours = colour(neighbors(geometries));
  geometries.forEach((g, i) => {
    g.properties = { id: `${code}-${i}`, country: code, name: (g.properties as { shapeName: string }).shapeName, colour: colours[i] };
  });
  regionCodes.push(code);
  const outline = merge(topo, geometries as never);
  regionOutlines.set(code, outline);
  bounds[code] = mainBounds(outline);
  save(`regions/${code}.json`, topo);
}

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
save("world.json", { topology: world, bounds, regions: regionCodes.sort() });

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
