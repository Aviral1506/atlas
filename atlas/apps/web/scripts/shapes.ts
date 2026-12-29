import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { merge, neighbors } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";
import type { GeometryCollection, Topology } from "topojson-specification";

export type Shape = Polygon | MultiPolygon;
export type Bounds = [west: number, south: number, east: number, north: number];
const COLOURS = 6;

/** Neighbours never share a colour; otherwise colours are spread evenly. */
export function colour(adjacent: number[][]): number[] {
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
export function mainBounds(shape: Shape): Bounds {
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

/** Turns a country's states into a small coloured map file, with the bounds to frame it by. */
export function stateMap(code: string, source: FeatureCollection<Shape>) {
  const raw = topology({ regions: source }, 1e6) as unknown as Topology<{ regions: GeometryCollection }>;
  const map = simplify(presimplify(raw as never) as never, 0.00012) as unknown as typeof raw;
  const geometries = map.objects.regions.geometries;
  const colours = colour(neighbors(geometries));
  geometries.forEach((g, i) => {
    g.properties = { id: `${code}-${i}`, country: code, name: (g.properties as { shapeName: string }).shapeName, colour: colours[i] };
  });
  return { map, bounds: mainBounds(merge(map, geometries as never)) };
}
