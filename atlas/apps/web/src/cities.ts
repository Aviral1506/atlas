import type { City } from "@atlas/places";
import CitiesWorker from "./cities.worker.ts?worker";

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (cities: City[]) => void; reject: (error: Error) => void }>();

/** Runs off the main thread, so typing never makes the map stutter. */
export function searchCities(query: string): Promise<City[]> {
  if (!worker) {
    worker = new CitiesWorker();
    worker.onmessage = ({ data }: MessageEvent<{ id: number; cities?: City[] }>) => {
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.cities) request?.resolve(data.cities);
      else request?.reject(new Error("City list unavailable"));
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, query });
  });
}
