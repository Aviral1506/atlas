/** Prints cities as entries for `places` in a travels file. Run: npm run place -- "Lisbon" "Paris, France" */
import { readFileSync } from "node:fs";
import { fromRow, type CityRow } from "../src/city.ts";
import { createGazetteer } from "../src/gazetteer.ts";

const queries = process.argv.slice(2);
if (!queries.length) {
  console.error('Usage: npm run place -- "Lisbon" "Paris, France"');
  process.exit(1);
}
const rows = JSON.parse(readFileSync(new URL("../../../apps/web/public/cities.json", import.meta.url), "utf8")) as CityRow[];
const gazetteer = createGazetteer(rows.map(fromRow));
for (const query of queries) {
  const found = gazetteer.search(query, 3);
  if (!found.length) {
    console.log(`${query}: not in the city list (places over 15,000 people). Write it by hand with its lat and lng, and leave out the id.`);
    process.exitCode = 1;
  }
  found.forEach((city, i) => {
    if (i === 1) console.log("  or:");
    const { name, geonameId, countryCode: country, region, lat, lng, timezone } = city;
    const entry = Object.entries({ id: `gn:${geonameId}`, country, region: region || undefined, lat, lng, timezone }).filter(([, v]) => v !== undefined);
    console.log(`${i ? "  " : ""}${JSON.stringify(name)}: { ${entry.map(([k, v]) => `"${k}": ${JSON.stringify(v)}`).join(", ")} }`);
  });
}
