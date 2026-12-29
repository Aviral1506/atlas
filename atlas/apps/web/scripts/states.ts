/**
 * State maps for the countries in your travels.
 *   npm run states               lists which countries have one
 *   npm run states -- add        downloads the missing ones from geoBoundaries
 *   npm run states -- add JP     adds one country, by its two or three letter code
 *   npm run states -- add JP file.geojson    uses a file you already have
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseFile } from "@atlas/data";
import type { FeatureCollection } from "geojson";
import iso from "i18n-iso-countries";
import { findFile } from "../travels-file.ts";
import { stateMap, type Bounds, type Shape } from "./shapes.ts";

const folder = new URL("../public/regions/", import.meta.url);
const indexFile = new URL("index.json", folder);
const index = JSON.parse(readFileSync(indexFile, "utf8")) as Record<string, { bounds: Bounds; credit: string }>;
const names = new Intl.DisplayNames(["en"], { type: "region" });

const travelled = (): string[] => {
  const path = findFile();
  if (!existsSync(path)) return [];
  return [...new Set(parseFile(readFileSync(path, "utf8")).places.flatMap(({ countryCode }) => countryCode ?? []))].sort();
};

const get = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (response.status === 404) throw new Error("geoBoundaries has no state map for it.");
  if (!response.ok) throw new Error(`geoBoundaries answered ${response.status}. Try again later.`);
  return response.json() as Promise<unknown>;
};

async function add(code: string, file?: string): Promise<void> {
  let source: FeatureCollection<Shape>;
  let credit = "";
  if (file) source = JSON.parse(readFileSync(file, "utf8")) as typeof source;
  else {
    const entry = (await get(`https://www.geoboundaries.org/api/current/gbOpen/${iso.alpha2ToAlpha3(code)}/ADM1/`)) as { simplifiedGeometryGeoJSON: string; boundarySource: string; boundaryLicense: string };
    source = (await get(entry.simplifiedGeometryGeoJSON)) as typeof source;
    credit = `${entry.boundarySource} (${/\((.+)\)$/.exec(entry.boundaryLicense)?.[1] ?? entry.boundaryLicense})`;
  }
  if (source.type !== "FeatureCollection" || !source.features?.length) throw new Error("That is not a GeoJSON map of states.");
  const { map, bounds } = stateMap(code, source);
  writeFileSync(new URL(`${code}.json`, folder), JSON.stringify(map));
  index[code] = { bounds, credit: credit || index[code]?.credit || "geoBoundaries" };
  writeFileSync(indexFile, `${JSON.stringify(Object.fromEntries(Object.entries(index).sort()), null, 2)}\n`);
  console.log(`✓ ${names.of(code)}: ${source.features.length} states`);
}

try {
  const [command, country, file] = process.argv.slice(2);
  if (command === undefined) {
    const codes = travelled();
    if (!codes.length) console.log("Your travels have no countries yet.");
    for (const code of codes) console.log(index[code] ? `✓ ${names.of(code)} (${code})` : `  ${names.of(code)} (${code}) has no state map, so it shows in one colour`);
    if (codes.some((code) => !index[code])) console.log("\nTo add the missing ones: npm run states -- add");
  } else if (command === "add") {
    const code = country && (country.length === 3 ? iso.alpha3ToAlpha2(country.toUpperCase()) : country.toUpperCase());
    if (country && (!code || !iso.isValid(code))) throw new Error(`“${country}” is not a country code. Use one like JP or JPN.`);
    const wanted = code ? [code] : travelled().filter((one) => !index[one]);
    if (!wanted.length) console.log("Every country in your travels already has its state map.");
    for (const one of wanted) {
      // One country failing should not stop the others.
      await add(one, file).catch((error: unknown) => {
        console.error(`✗ ${names.of(one)}: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
    }
  } else throw new Error(`Unknown command “${command}”. Use: npm run states, or npm run states -- add`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
