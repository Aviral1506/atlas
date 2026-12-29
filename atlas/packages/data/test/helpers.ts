import type { Change, EntityInput, Journey, Place, Stay } from "../src/index.ts";

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const manual = { type: "manual", editedByUser: false } as const;

const place = (n: number, name: string, countryCode: string, lat: number, lng: number): Place => ({
  id: `gn:${n}`, name, countryCode, lat, lng,
});
export const delhi = place(1, "Delhi", "IN", 28.65, 77.23);
export const tokyo = place(2, "Tokyo", "JP", 35.69, 139.69);
export const kyoto = place(3, "Kyoto", "JP", 35.02, 135.75);
export const sanFrancisco = place(4, "San Francisco", "US", 37.77, -122.42);

export const stay = (n: number, at: Place, extra: Partial<Stay> = {}): Stay => ({
  id: uuid(n), placeId: at.id, kind: "visit", source: manual, ...extra,
});
export const journey = (n: number, from: Place, to: Place, extra: Partial<Journey> = {}): EntityInput["journeys"] => ({
  id: uuid(n), fromPlaceId: from.id, toPlaceId: to.id, mode: "plane", source: manual, ...extra,
});
export const create = <E extends "places" | "stays" | "journeys" | "trips" | "homes" | "imports">(
  entity: E, value: EntityInput[E],
) => ({ op: "create", entity, value }) as Change;

/** Delhi -> Tokyo -> Kyoto -> Delhi. */
export const japan: Change[] = [
  ...[delhi, tokyo, kyoto].map((p) => create("places", p)),
  create("trips", { id: uuid(100), name: "Japan" }),
  create("journeys", journey(1, delhi, tokyo, { departDate: "2024-04-02", arriveDate: "2024-04-03", tripId: uuid(100) })),
  create("stays", stay(2, tokyo, { start: "2024-04-03", end: "2024-04-07", tripId: uuid(100) })),
  create("journeys", journey(3, tokyo, kyoto, { departDate: "2024-04-07", mode: "train", tripId: uuid(100) })),
  create("stays", stay(4, kyoto, { start: "2024-04-07", end: "2024-04-10", tripId: uuid(100) })),
  create("journeys", journey(5, kyoto, delhi, { departDate: "2024-04-10", tripId: uuid(100) })),
];
