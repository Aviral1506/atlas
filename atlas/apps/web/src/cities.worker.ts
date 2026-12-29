import { createGazetteer, fromRow, type CityRow, type Gazetteer } from "@atlas/places";

let gazetteer: Promise<Gazetteer> | undefined;
const load = async () => {
  const response = await fetch("/cities.json");
  if (!response.ok) throw new Error(`City list failed to load (${response.status})`);
  return createGazetteer(((await response.json()) as CityRow[]).map(fromRow));
};

self.onmessage = async ({ data: { id, query } }: MessageEvent<{ id: number; query: string }>) => {
  try {
    gazetteer ??= load();
    self.postMessage({ id, cities: (await gazetteer).search(query, 7) });
  } catch {
    gazetteer = undefined;
    self.postMessage({ id, error: true });
  }
};
