/** Usage: npm run build:cities -- <folder with cities15000.txt and admin1CodesASCII.txt> <output.json> */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toRow } from "../src/city.ts";
import { parseCities, parseRegions } from "./geonames.ts";

const [folder, output] = process.argv.slice(2);
if (!folder || !output) {
  console.error("Usage: npm run build:cities -- <geonames folder> <output.json>");
  process.exit(1);
}
const read = (file: string) => readFileSync(join(folder, file), "utf8");
const cities = parseCities(read("cities15000.txt"), parseRegions(read("admin1CodesASCII.txt")));
writeFileSync(output, JSON.stringify(cities.map(toRow)));
console.log(`Wrote ${cities.length} cities to ${output}`);
