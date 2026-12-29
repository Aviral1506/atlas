import type { Path, Point } from "./routes.ts";

/*
 * Cities the traveller has not been to are context, not content. A few anchors stay on, faintly,
 * and the rest appear only while a journey passes them. Distances are shares of the country's
 * size, so that India and Britain feel equally busy. Cities come most important first.
 */
const MAX_ANCHORS = 4;
const ANCHOR_ROOM = 0.17;
const MAX_PASSED = 5;
const PASSING = 0.13;
const PASSED_ROOM = 0.07;

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function sizeOf(cities: Point[]): number {
  const [xs, ys] = [cities.map(([x]) => x), cities.map(([, y]) => y)];
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/** Indexes of the few cities that always show, well apart from each other and from every visited city. */
export function pickAnchors(cities: Point[], visited: Point[]): Set<number> {
  const room = sizeOf(cities) * ANCHOR_ROOM;
  const anchors = new Set<number>();
  cities.forEach((city, i) => {
    if (anchors.size < MAX_ANCHORS && [...visited, ...[...anchors].map((j) => cities[j]!)].every((other) => gap(city, other) >= room)) anchors.add(i);
  });
  return anchors;
}

export interface Passed {
  index: number;
  /** The part of the journey, 0 to 1, during which the city shows. */
  from: number;
  until: number;
}

/** The cities a journey passes, and when each one comes and goes. */
export function citiesPassed(path: Path, cities: Point[], size: number): Passed[] {
  const total = path.lengths.at(-1)!;
  const chosen: Passed[] = [];
  cities.forEach((city, index) => {
    if (chosen.length === MAX_PASSED || chosen.some((other) => gap(cities[other.index]!, city) < size * PASSED_ROOM)) return;
    let nearest = 0;
    path.points.forEach((point, i) => {
      if (gap(point, city) < gap(path.points[nearest]!, city)) nearest = i;
    });
    if (gap(path.points[nearest]!, city) > size * PASSING) return;
    const at = path.lengths[nearest]! / total;
    // On a short hop the surroundings stay up throughout.
    const spell = Math.max(0.24, (size * PASSING) / total);
    chosen.push({ index, from: at - spell, until: at + spell });
  });
  return chosen;
}
