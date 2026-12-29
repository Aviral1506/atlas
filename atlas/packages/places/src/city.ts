import type { Place } from "@atlas/data";

export interface City {
  geonameId: number;
  name: string;
  countryCode: string;
  region: string;
  lat: number;
  lng: number;
  population: number;
  timezone: string;
  /** Other spellings and names, such as Bombay for Mumbai. */
  otherNames: string[];
}

/** Rows rather than objects, to keep the downloaded file small. */
export type CityRow = [
  geonameId: number, name: string, countryCode: string, region: string, lat: number, lng: number,
  population: number, timezone: string, otherNames: string,
];

export const fromRow = (row: CityRow): City => ({
  geonameId: row[0], name: row[1], countryCode: row[2], region: row[3], lat: row[4], lng: row[5],
  population: row[6], timezone: row[7], otherNames: row[8] ? row[8].split("|") : [],
});

export const toRow = (city: City): CityRow => [
  city.geonameId, city.name, city.countryCode, city.region, city.lat, city.lng,
  city.population, city.timezone, city.otherNames.join("|"),
];

export const toPlace = (city: City): Place => ({
  id: `gn:${city.geonameId}`,
  name: city.name,
  countryCode: city.countryCode,
  ...(city.region && { region: city.region }),
  lat: city.lat,
  lng: city.lng,
  timezone: city.timezone,
});
