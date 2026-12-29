import type { Place } from "@atlas/data";
import { geoDistance, geoInterpolate } from "d3-geo";
import type { RouteLine } from "../playback.ts";

/** Web Mercator, with the whole world 1 wide. x may leave 0 to 1 past the date line. */
export type Point = [x: number, y: number];

export function mercator(lng: number, lat: number): Point {
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [lng / 360 + 0.5, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

export interface Path {
  points: Point[];
  /** Distance along the path at each point. */
  lengths: number[];
}

/** Modes bend differently, so a road and a railway between the same cities both show. */
const BEND: Partial<Record<string, number>> = { car: 0.12, train: -0.12, plane: 0.2, bus: 0.05, ferry: -0.2 };
const SEGMENTS = 72;
const LONG_HAUL_RADIANS = 0.35;

const isLongHaul = ({ a, b, mode }: Line) => mode === "plane" && geoDistance([a.lng, a.lat], [b.lng, b.lat]) > LONG_HAUL_RADIANS;
type Line = Pick<RouteLine, "a" | "b" | "mode">;

/** How near a route may pass to a city it does not stop at, or run beside another route. About 14 and 18 pixels with India on screen. */
const CITY_ROOM = 0.0017;
const LINE_ROOM = 0.0022;
const DETOURS = [0, 0.06, -0.06, 0.12, -0.12, 0.18, -0.18, 0.25, -0.25, 0.32, -0.32, 0.4, -0.4];

/** Lays out every route together, bending each past cities it skips and away from lines already drawn. */
export function layOutRoutes(routes: RouteLine[], places: Place[]): Map<string, Path> {
  const paths = new Map<string, Path>();
  const spots = places.map((place) => ({ id: place.id, at: mercator(place.lng, place.lat) }));
  // The shortest have the least room to move, so they claim their place first.
  const reach = ({ a, b }: RouteLine) => geoDistance([a.lng, a.lat], [b.lng, b.lat]);
  const order = [...routes].sort((a, b) => reach(a) - reach(b));
  const place = new Map(order.map((route, i) => [route.id, i]));
  const settle = (route: RouteLine) => {
    const passed = spots.filter(({ id }) => id !== route.a.id && id !== route.b.id);
    let best: Path | undefined;
    let least = Infinity;
    for (const detour of DETOURS) {
      const path = routePath(route, detour);
      let cost = Math.abs(detour) * 30;
      for (const { at } of passed) {
        const gap = Math.min(...path.points.map((point) => apart(point, at)));
        if (gap < CITY_ROOM) cost += 30 * (1 - gap / CITY_ROOM) + 8;
      }
      // Lines sharing a city must meet there, so only their middles count.
      const middle = path.points.slice(SEGMENTS * 0.15, SEGMENTS * 0.85).filter((_, i) => i % 3 === 0);
      for (const [id, other] of paths) {
        // Only ever make way for shorter routes.
        if (place.get(id)! >= place.get(route.id)!) continue;
        let crowding = 0;
        for (const point of middle) {
          let gap = LINE_ROOM;
          for (const spot of other.points) gap = Math.min(gap, apart(point, spot));
          crowding += 1 - gap / LINE_ROOM;
        }
        cost += (crowding / middle.length) * 60 + crossings(middle, other.points) * 14;
      }
      if (cost < least) [least, best] = [cost, path];
    }
    paths.set(route.id, best!);
  };
  for (const route of order) if (isLongHaul(route)) paths.set(route.id, routePath(route));
  for (const route of order) if (!isLongHaul(route)) settle(route);
  return paths;
}

/** How many times two lines cross. */
function crossings(line: Point[], other: Point[]): number {
  const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
  let count = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    for (let j = 1; j < other.length; j++) {
      const [c, d] = [other[j - 1]!, other[j]!];
      if (turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b)) count++;
    }
  }
  return count;
}

const apart = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** An impression of the journey, never a claim about the real road or track. */
export function routePath(line: Line, detour = 0): Path {
  const { a, b, mode } = line;
  const points = isLongHaul(line) ? greatCircle(a, b) : curve(a, b, (BEND[mode] ?? 0) + detour);
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  return { points, lengths };
}

function greatCircle(a: Place, b: Place): Point[] {
  const at = geoInterpolate([a.lng, a.lat], [b.lng, b.lat]);
  let previous: number | undefined;
  return Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const [lng, lat] = at(i / SEGMENTS);
    const [x, y] = mercator(lng, lat);
    previous = previous === undefined ? x : x - Math.round(x - previous);
    return [previous, y];
  });
}

function curve(a: Place, b: Place, bend: number): Point[] {
  const [ax, ay] = mercator(a.lng, a.lat);
  const [bx0, by] = mercator(b.lng, b.lat);
  const bx = bx0 - Math.round(bx0 - ax);
  // Bend the same way whichever end comes first.
  const side = ax < bx || (ax === bx && ay < by) ? 1 : -1;
  const cx = (ax + bx) / 2 + (by - ay) * bend * side;
  const cy = (ay + by) / 2 - (bx - ax) * bend * side;
  return Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const t = i / SEGMENTS;
    const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    return [p * ax + q * cx + r * bx, p * ay + q * cy + r * by];
  });
}

/** Position and heading at a distance along the path, clamped to its ends. */
export function along({ points, lengths }: Path, distance: number): { x: number; y: number; dx: number; dy: number } {
  let i = 1;
  while (i < lengths.length - 1 && lengths[i]! < distance) i += 1;
  const [p, q] = [points[i - 1]!, points[i]!];
  const span = lengths[i]! - lengths[i - 1]! || 1;
  const t = Math.max(0, Math.min(1, (distance - lengths[i - 1]!) / span));
  return { x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, dx: q[0] - p[0], dy: q[1] - p[1] };
}

/** As `along`, but before the start it carries on straight back, so that a long train can wait there whole. */
export function alongFrom(path: Path, distance: number): Point {
  const { x, y, dx, dy } = along(path, distance);
  if (distance >= 0) return [x, y];
  const step = Math.hypot(dx, dy) || 1;
  return [x + (dx / step) * distance, y + (dy / step) * distance];
}

export const reversed = ({ points, lengths }: Path): Path => {
  const total = lengths.at(-1)!;
  return { points: points.toReversed(), lengths: lengths.toReversed().map((length) => total - length) };
};
