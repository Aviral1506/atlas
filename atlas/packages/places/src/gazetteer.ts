import { distanceKm, type LatLng } from "@atlas/data";
import type { City } from "./city.ts";

/** Tune how GPS points resolve to cities. */
export const NEAREST_CITY = {
  maxKm: 50,
  /** Higher favours big metros over the suburb you are standing in. */
  softeningKm: 5,
};

export interface Gazetteer {
  /** Best match first. "Paris, US" and "Portland, Oregon" narrow by place. */
  search(query: string, limit?: number): City[];
  /** The city a coordinate belongs to, or undefined in the middle of nowhere. */
  nearest(point: LatLng): City | undefined;
}

export const normaliseName = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number},]+/gu, " ")
    .trim();

/** Lower is better; undefined means no match. */
function rank(names: string[], query: string): number | undefined {
  let best: number | undefined;
  names.forEach((name, i) => {
    const other = i === 0 ? 0 : 1;
    const score =
      name === query ? other : name.startsWith(query) ? 2 + other : name.includes(` ${query}`) ? 4 + other : undefined;
    if (score !== undefined && (best === undefined || score < best)) best = score;
  });
  return best;
}

export function createGazetteer(cities: readonly City[]): Gazetteer {
  const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
  const entries = cities.map((city) => ({
    city,
    names: [city.name, ...city.otherNames].map(normaliseName),
    area: [city.countryCode, countryNames.of(city.countryCode) ?? "", city.region].map(normaliseName),
  }));
  const byLatitude = [...cities].sort((a, b) => a.lat - b.lat);

  return {
    search(query, limit = 8) {
      const [name = "", area = ""] = normaliseName(query).split(",").map((part) => part.trim());
      if (!name) return [];
      return entries
        .flatMap((entry) => {
          if (area && !entry.area.some((a) => a.startsWith(area))) return [];
          const score = rank(entry.names, name);
          return score === undefined ? [] : [{ city: entry.city, score }];
        })
        .sort((a, b) => a.score - b.score || b.city.population - a.city.population)
        .slice(0, limit)
        .map(({ city }) => city);
    },

    nearest(point) {
      const band = NEAREST_CITY.maxKm / 111;
      let [low, high] = [0, byLatitude.length];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (byLatitude[middle]!.lat < point.lat - band) low = middle + 1;
        else high = middle;
      }
      let best: City | undefined;
      let bestPull = 0;
      for (let i = low; i < byLatitude.length && byLatitude[i]!.lat <= point.lat + band; i++) {
        const city = byLatitude[i]!;
        const km = distanceKm(point, city);
        const pull = Math.max(city.population, 1) / (km + NEAREST_CITY.softeningKm);
        if (km <= NEAREST_CITY.maxKm && pull > bestPull) [best, bestPull] = [city, pull];
      }
      return best;
    },
  };
}
