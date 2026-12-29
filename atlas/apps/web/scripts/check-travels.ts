/** Checks the travels file and lists what it holds. Run: npm run travels */
import { existsSync, readFileSync } from "node:fs";
import { itinerary, parseFile } from "@atlas/data";
import { findFile } from "../travels-file.ts";

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

try {
  const path = findFile();
  if (!existsSync(path)) throw new Error("There is no travels file yet. Copy example/travels.json into my-data/, or add a trip on the site.");
  const data = parseFile(readFileSync(path, "utf8"));
  const names = new Map(data.places.map(({ id, name }) => [id, name]));
  const trips = new Map(data.trips.map(({ id, name }) => [id, name]));
  console.log(`${path}\n${data.owner[0]?.name ?? "No traveller name yet"}: ${count(data.trips.length, "trip")}, ${count(data.journeys.length, "journey")}\n`);
  let trip: string | undefined;
  for (const step of itinerary(data)) {
    if (step.tripId !== trip) console.log(trips.get((trip = step.tripId)!) ?? "On its own");
    console.log(`  ${(step.date ?? "no date").padEnd(10)}  ${step.journey ? `${names.get(step.journey.fromPlaceId)} to ${names.get(step.placeId)}, ${step.journey.mode}` : names.get(step.placeId)}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
