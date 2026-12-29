import { z } from "zod";
import { isPartialDate } from "./dates.ts";
import { MODES } from "./schema.ts";

/*
 * The JSON file people keep, laid out to be read and written by hand: trips from top to
 * bottom, each a chain of journeys. file.ts turns it into the flat records the app uses.
 */
export const TRAVELS_VERSION = 1;

const text = z.string().trim().min(1);
const date = z.string().refine(isPartialDate, "must be YYYY, YYYY-MM or YYYY-MM-DD")
  .meta({ description: "As exact as you know: YYYY, YYYY-MM or YYYY-MM-DD.", pattern: "^\\d{4}(-\\d{2}(-\\d{2})?)?$" });
const placeName = text.meta({ description: "A key of `places`." });

export const journeyEntry = z.strictObject({
  to: placeName,
  by: z.enum(MODES).meta({ description: "How you travelled." }),
  date: date.optional(),
  notes: z.string().optional(),
}).meta({ description: "One leg. It leaves from wherever the one before arrived." });

export const tripEntry = z.strictObject({
  id: text.optional().meta({ description: "Any unique word. Leave it out and Atlas makes one from the name." }),
  name: text,
  notes: z.string().optional(),
  start: placeName.meta({ description: "Where the trip sets off from: a key of `places`." }),
  date: date.optional().meta({ description: "Only for a trip with no journeys: when you were in `start`." }),
  journeys: z.array(journeyEntry).default([]).meta({ description: "In travel order. End with a leg home if you came back." }),
});

export const placeEntry = z.strictObject({
  id: z.string().regex(/^(gn:\d+|custom:.+)$/, "must look like gn:123 or custom:…").optional()
    .meta({ description: "gn: and the GeoNames number, so the site knows which city it is. Leave it out for places not in the city list." }),
  name: text.optional().meta({ description: "Only if it differs from the key, such as for two cities called Paris." }),
  country: z.string().regex(/^[A-Z]{2}$/, "must be two capital letters, such as IN").optional().meta({ description: "Two-letter country code (ISO 3166-1)." }),
  region: z.string().optional().meta({ description: "State, province or similar." }),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  timezone: z.string().optional(),
});

export const travelsSchema = z.strictObject({
  $schema: z.string().optional(),
  version: z.literal(TRAVELS_VERSION),
  traveller: text.optional().meta({ description: "Your name. The site is titled after the first word." }),
  trips: z.array(tripEntry),
  places: z.record(text, placeEntry).meta({ description: "Every city the trips mention, by name." }),
  other: z.record(z.string(), z.unknown()).optional().meta({ description: "Written by Atlas for records that do not fit a simple trip. Leave it alone." }),
}).meta({ title: "Atlas travels file" });

export type TravelsJson = z.input<typeof travelsSchema>;
export type TripEntry = z.input<typeof tripEntry>;
export type PlaceEntry = z.input<typeof placeEntry>;

/** Indented like any JSON, except that a journey or a place stays on one line. */
export function formatJson(value: unknown, indent = ""): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const list = Array.isArray(value);
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  const [open, close] = list ? "[]" : "{}";
  if (entries.length === 0) return open! + close!;
  const label = (key: string) => (list ? "" : `${JSON.stringify(key)}: `);
  if (indent && entries.every(([, v]) => v === null || typeof v !== "object")) {
    const line = entries.map(([key, v]) => label(key) + JSON.stringify(v)).join(", ");
    if (line.length <= 200) return list ? `[${line}]` : `{ ${line} }`;
  }
  const inner = `${indent}  `;
  return `${open}\n${entries.map(([key, v]) => inner + label(key) + formatJson(v, inner)).join(",\n")}\n${indent}${close}`;
}
