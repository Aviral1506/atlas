import { z } from "zod";
import { isPartialDate } from "./dates.ts";

export const SCHEMA_VERSION = 2;

/** Car, train and plane lead the UI; the rest exist so real trips always fit. */
export const PRIMARY_MODES = ["car", "train", "plane"] as const;
export const MODES = [
  ...PRIMARY_MODES, "bus", "ferry", "motorcycle", "bicycle", "walk", "other", "unknown",
] as const;

const id = z.uuid();
const placeId = z.string().regex(/^(gn:\d+|custom:.+)$/, "must look like gn:123 or custom:…");
const partialDate = z.string().refine(isPartialDate, "must be YYYY, YYYY-MM or YYYY-MM-DD");
const timestamp = z.iso.datetime({ offset: true });
const count = z.int().nonnegative();

export const placeSchema = z.strictObject({
  id: placeId,
  name: z.string().trim().min(1),
  countryCode: z.string().regex(/^[A-Z]{2}$/).optional(),
  region: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  timezone: z.string().optional(),
});

export const sourceSchema = z.strictObject({
  type: z.enum(["manual", "google-timeline"]),
  importId: id.optional(),
  key: z.string().optional(),
  editedByUser: z.boolean(),
});

export const staySchema = z.strictObject({
  id,
  placeId,
  start: partialDate.optional(),
  end: partialDate.optional(),
  kind: z.enum(["visit", "transit"]),
  tripId: id.optional(),
  notes: z.string().optional(),
  source: sourceSchema,
});

export const journeySchema = z.strictObject({
  id,
  fromPlaceId: placeId,
  toPlaceId: placeId,
  mode: z.enum(MODES),
  departDate: partialDate.optional(),
  arriveDate: partialDate.optional(),
  departAt: timestamp.optional(),
  arriveAt: timestamp.optional(),
  order: z.number().optional(),
  /** Always recomputed by the data layer; whatever callers pass is ignored. */
  distanceKm: z.number().nonnegative().default(0),
  tripId: id.optional(),
  notes: z.string().optional(),
  source: sourceSchema,
});

export const tripSchema = z.strictObject({
  id,
  name: z.string().trim().min(1),
  notes: z.string().optional(),
});

export const homeSchema = z.strictObject({
  id,
  placeId,
  from: partialDate.optional(),
  to: partialDate.optional(),
});

/** Whose dataset this is. One dataset has at most one owner. */
export const ownerSchema = z.strictObject({
  id,
  name: z.string().trim().min(1),
});

export const importRecordSchema = z.strictObject({
  id,
  importedAt: timestamp,
  format: z.string(),
  rangeStart: z.string(),
  rangeEnd: z.string(),
  counts: z.strictObject({ stays: count, journeys: count, skipped: count }),
});

export const entitySchemas = {
  places: placeSchema,
  stays: staySchema,
  journeys: journeySchema,
  trips: tripSchema,
  homes: homeSchema,
  imports: importRecordSchema,
  owner: ownerSchema,
};

export const atlasDataSchema = z.strictObject({
  places: z.array(placeSchema),
  stays: z.array(staySchema),
  journeys: z.array(journeySchema),
  trips: z.array(tripSchema),
  homes: z.array(homeSchema),
  imports: z.array(importRecordSchema),
  owner: z.array(ownerSchema),
  ignoredKeys: z.array(z.string()),
});

export const atlasFileSchema = atlasDataSchema.extend({
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: timestamp,
});

export type Mode = (typeof MODES)[number];
export type Place = z.infer<typeof placeSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Stay = z.infer<typeof staySchema>;
export type Journey = z.infer<typeof journeySchema>;
export type Trip = z.infer<typeof tripSchema>;
export type Home = z.infer<typeof homeSchema>;
export type Owner = z.infer<typeof ownerSchema>;
export type ImportRecord = z.infer<typeof importRecordSchema>;
/** One person's whole dataset. */
export type AtlasData = z.infer<typeof atlasDataSchema>;
/** The exported file: the dataset plus a version and timestamp. */
export type AtlasFile = z.infer<typeof atlasFileSchema>;

export const ENTITIES = ["places", "stays", "journeys", "trips", "homes", "imports", "owner"] as const;
export type EntityName = (typeof ENTITIES)[number];

export interface EntityInput {
  places: Place;
  stays: Stay;
  journeys: z.input<typeof journeySchema>;
  trips: Trip;
  homes: Home;
  imports: ImportRecord;
  owner: Owner;
}

export const emptyData = (): AtlasData => ({
  places: [], stays: [], journeys: [], trips: [], homes: [], imports: [], owner: [], ignoredKeys: [],
});
