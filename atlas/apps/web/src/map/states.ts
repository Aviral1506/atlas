import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

/*
 * State maps, one file per country in public/regions. Only countries in the travels are
 * loaded. A country without one is drawn whole. `npm run states` adds more.
 */
export type StateShapes = FeatureCollection<Polygon | MultiPolygon, { id: string; country: string }>;
export interface StateMap {
  shapes: StateShapes;
  bounds: [west: number, south: number, east: number, north: number];
  credit: string;
}
type Index = Record<string, Omit<StateMap, "shapes">>;

const getJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<T>;
};

const loaded = new Map<string, StateMap>();
const failed = new Set<string>();
let index: Promise<Index> | undefined;

/** Never fails: a state map that will not load only leaves its country in one colour. */
export async function loadStates(codes: Iterable<string>): Promise<void> {
  try {
    const available = await (index ??= getJson<Index>("/regions/index.json"));
    await Promise.all([...codes].filter((code) => available[code] && !loaded.has(code)).map(async (code) => {
      try {
        const topology = await getJson<Topology<{ regions: GeometryCollection }>>(`/regions/${code}.json`);
        loaded.set(code, { ...available[code]!, shapes: feature(topology, topology.objects.regions) as unknown as StateShapes });
        failed.delete(code);
      } catch (error) {
        console.warn("Could not load a state map.", error);
        failed.add(code);
      }
    }));
  } catch (error) {
    console.warn("Could not load the list of state maps.", error);
    index = undefined;
  }
}

export const statesOf = (codes: Iterable<string>): Map<string, StateMap> =>
  new Map([...codes].flatMap((code) => (loaded.has(code) ? [[code, loaded.get(code)!] as const] : [])));
export const failedStates = (): ReadonlySet<string> => failed;
