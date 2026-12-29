# Atlas: product and technical spec

Status: draft 1, 2026-12-27, with the changes below

## 0. Changes since the draft

These override anything later in this document.

- **Zoom:** the map frames the country you are in. It shows the world only for international flights, or when you ask.
- **State lines** and major cities appear when zoomed into a country. Files exist for India (official map) and the UK; others are added when first visited.
- **Cities** show only their name. There is no city detail panel, no line detail panel and no street-level map.
- **No tile service.** Atlas draws its own map from bundled shapes, so no outside provider sees what you view.
- **Main modes** are car, train and plane, chosen for every journey. The others are under "More".
- **Undated journeys are replayed** in their place within their trip. Wholly undated trips come last.
- **The date** is always large at the top: today, or the date being replayed.
- **No data controls on the site:** no import, backup, restore, samples, accounts or pop-ups for now. Adding, editing and deleting trips stay. The title at the top comes from the dataset's owner.
- **Source of truth:** the JSON file in `atlas/my-data`. The browser's database is a working copy, filled from the file on opening and kept matched both ways while Atlas runs locally. The code is meant to be public and the data private, in separate repositories.
- **Travels file:** trips from top to bottom, each a `start` and a chain of `journeys`, with cities listed by name in `places`. `packages/data/src/travels-format.ts` defines it. The flat records in section 6 are what the app works with, not what the file holds. Anything a simple trip cannot say goes in `other`, so nothing is lost.
- **State maps** load only for countries in the travels. `npm run states -- add` fetches more.
- **Errors** show as a toast that says what is wrong and where, leaves by itself or by hand, and returns if the problem is still there when it matters.
- **Owner:** each dataset names the one person it belongs to.
- **Month and year only** on screen, never the day.
- **`getSnapshot()`** returns the dataset without the export timestamp and version.
- **Look:** see `atlas/apps/web/DESIGN.md`.

Built so far: M1, M2, and the playback part of M3. Not built: filters, country-by-country stats, Google import (M4), globe.

## 1. What it is

A personal world map of every city you have travelled to and how you got there. You add trips by hand or import a Google Timeline export. The map draws cities as dots and journeys as lines styled by transport: plane, train, car and so on.

It differs from Google Timeline in scale. Timeline is about days and addresses; Atlas is about cities and the journeys between them, over years.

### Goals

1. See every visited city on one world map.
2. See the journeys between them, by transport mode.
3. Filter and replay by time.
4. Add a trip by hand in under a minute, even with only a vague date.
5. Import years of Google Timeline data without flooding the map with commutes and errands.
6. Keep data independent of the UI, so either can be replaced.

### Not in v1

- Live GPS tracking or a mobile app
- Accounts, multiple users, social features, sync between devices
- Street-level routes (a journey is a line between two cities)
- Photos, bookings, email parsing, trip planning

## 2. Decisions and assumptions

These are defaults I chose. The first three are the expensive ones to change later.

| # | Decision | Why |
|---|---|---|
| D1 | One user, and data stays in the browser. No backend. | Location history is sensitive, and a static site is free to host. |
| D2 | The unit of place is the **city**. | It is what you asked for, and it keeps the map readable. |
| D3 | Raw Timeline data is discarded after import. | Only derived cities and journeys are kept. Home and work addresses are never stored. |
| D4 | Imports go through a review screen before saving. | Turning GPS data into "visited cities" involves guesses. |
| D5 | City lookup runs offline against a bundled dataset. | No coordinates leave the device, and there is no API key. |

## 3. Concepts

- **City**: a place from the bundled city dataset, or a custom place you add.
- **Stay**: a period spent in one city. A city is *visited* if it has at least one stay.
- **Journey**: one movement between two cities using one transport mode.
- **Trip**: an optional named group of stays and journeys, such as "Japan 2024".
- **Home**: a city you lived in for a date range. You can have several over time. Import uses it to tell travel from daily life.

A layover is a stay with `kind: "transit"`. It appears on journey lines but does not count as visited unless you change it.

## 4. Features

### 4.1 Map (main screen)

- Full-screen world map with pan and zoom, and a toggle between flat map and globe.
- **City dots** sized by number of stays. Nearby dots cluster at low zoom. Homes have a distinct marker.
- **Journey lines** styled by mode (section 4.2). Repeats of the same route and mode merge into one thicker line with a count.
- Flights are great-circle arcs. Other modes are simple lines and are not presented as the actual route.
- Lines crossing the 180° meridian (for example Tokyo to San Francisco) must not wrap across the whole map.
- Click a city: name, country, all stays with dates, journeys in and out, notes.
- Click a line: mode, dates, distance, both cities.
- Visited countries get a subtle fill, which can be turned off.

### 4.2 Transport modes

| Mode | Line | Mode | Line |
|---|---|---|---|
| `plane` | thin arc | `ferry` | wavy or dotted |
| `train` | rail-style dashes | `motorcycle` | solid, thin |
| `car` | solid | `bicycle` | short dashes |
| `bus` | long dashes | `walk` | dots |
| `other` / `unknown` | grey | | |

Every mode has a colour, a line pattern **and** an icon, so none relies on colour alone.

### 4.3 Time

- Timeline bar along the bottom, with a draggable date range and year shortcuts.
- Play button: journeys draw in date order and cities appear as they are reached. Speed control and pause. With reduced-motion set, steps replace the animation.
- Entries with no date are left out of playback and appear under an "Undated" filter.

### 4.4 Filters and list

- Filter by date range, mode, country and trip. Filters apply to the map, list and stats together, and are stored in the URL. City names and notes are not.
- Side panel listing trips, stays and journeys by date. Selecting a row focuses the map, and vice versa.
- Search for a city, trip or country.

### 4.5 Manual entry

One form builds a trip as a chain:

```
[Delhi] --plane--> [Tokyo, 3-7 Apr] --train--> [Kyoto, 7-10 Apr] --plane--> [Delhi]
```

- City autocomplete works offline and handles alternate names (Bombay / Mumbai).
- Dates are optional and can be a day, a month or a year. "Sometime in 2015" is valid.
- Quick add: just a city, with an optional date and no journey.
- If a place is missing, drop a pin to create a custom place.
- Edit and delete anything, with undo.

### 4.6 Stats

Cities, countries and continents visited; distance by mode; number of journeys by mode; most visited cities; new cities per year. Distances are great-circle estimates and labelled as such.

### 4.7 Your data

- **Export**: the complete dataset as one `atlas.json` file.
- **Restore**: load that file, choosing replace or merge.
- **Delete everything**, with confirmation.
- A reminder to export after an import or 20 unsaved-to-file changes, because browser storage can be cleared.

## 5. Architecture

```
            ┌──────────────── UI (React) ────────────────┐
            │  map · timeline · forms · import review     │
            └───────────────────┬─────────────────────────┘
                                │ calls only AtlasStore + queries
 importers ──ImportDraft──►  DATA LAYER (plain TypeScript)
 (Google, …)                 schema · validation · queries · merge
                                │ AtlasStore interface
                 ┌──────────────┼───────────────┐
             IndexedDB       in-memory       later: read-only
              (v1)            (tests)        JSON, or an API
```

### Rules for the separation

1. `packages/data` does not import React, the map library or any browser UI API.
2. The UI never touches IndexedDB directly. It uses the `AtlasStore` interface only.
3. Importers do not write to storage. They return an `ImportDraft`, which the data layer commits after review.
4. Map formats such as GeoJSON are produced in the UI from query results and never stored.
5. A lint rule on import boundaries enforces 1 and 2.

### Layout

```
packages/
  data/        types, schema, validation, store interface, IndexedDB + memory stores, queries, migrations
  importers/   google-timeline/ (detect, parse, normalise, infer)
  places/      city dataset build script, search, nearest-city lookup
apps/
  web/         React app
```

### Stack

| Concern | Choice | Reason |
|---|---|---|
| App | TypeScript, React, Vite | Static output |
| Map | MapLibre GL JS v5+ | Open source, no key, flat and globe projections |
| Basemap | OpenFreeMap; Protomaps as fallback | No key. Protomaps can be self-hosted. |
| Storage | IndexedDB via Dexie | Handles large datasets in the browser |
| Validation | Zod | Same schema checks forms, imports and restored files |
| Cities | GeoNames `cities15000`, with alternate names | Offline. Attribution required. |
| Import parsing | Web Worker | Large files must not freeze the page |
| Tests | Vitest, Playwright | |

## 6. Data model

```ts
type Id = string;                       // UUID

type PartialDate = string;              // "2015" | "2015-04" | "2015-04-03"

interface Place {
  id: Id;                               // "gn:1850147" for GeoNames, "custom:<uuid>" otherwise
  name: string;
  countryCode?: string;                 // ISO 3166-1 alpha-2
  region?: string;
  lat: number;
  lng: number;
  timezone?: string;                    // IANA
}

interface Source {
  type: "manual" | "google-timeline";
  importId?: Id;
  key?: string;                         // stable fingerprint, for safe re-import
  editedByUser: boolean;
}

interface Stay {
  id: Id;
  placeId: Id;
  start?: PartialDate;                  // local date at the place
  end?: PartialDate;
  kind: "visit" | "transit";
  tripId?: Id;
  notes?: string;
  source: Source;
}

interface Journey {
  id: Id;
  fromPlaceId: Id;
  toPlaceId: Id;
  mode: "plane" | "train" | "car" | "bus" | "ferry" | "motorcycle"
      | "bicycle" | "walk" | "other" | "unknown";
  departDate?: PartialDate;             // local date at origin
  arriveDate?: PartialDate;             // local date at destination
  departAt?: string;                    // ISO timestamp with offset, when known
  arriveAt?: string;
  order?: number;                       // sequence among entries on the same date
  distanceKm: number;                   // great-circle, computed
  tripId?: Id;
  notes?: string;
  source: Source;
}

interface Trip { id: Id; name: string; notes?: string; }

interface Home { id: Id; placeId: Id; from?: PartialDate; to?: PartialDate; }

interface ImportRecord {
  id: Id;
  importedAt: string;
  format: string;
  rangeStart: string;
  rangeEnd: string;
  counts: { stays: number; journeys: number; skipped: number };
}

interface AtlasFile {                   // the atlas.json export
  schemaVersion: 1;
  exportedAt: string;
  places: Place[];                      // only places in use
  stays: Stay[]; journeys: Journey[]; trips: Trip[]; homes: Home[]; imports: ImportRecord[];
  ignoredKeys: string[];                // fingerprints of deleted or rejected imported entries
}
```

Rules:

- `end` is never before `start`; a journey's two cities differ; every referenced ID exists.
- Local dates are stored as dates, not UTC timestamps, so a stay never shifts by a day.
- A trip's dates and visited counts are computed, not stored.
- Deleting a trip ungroups its entries rather than deleting them.
- Each `schemaVersion` change ships with a tested migration.

### Store interface

```ts
interface AtlasStore {
  getSnapshot(): Promise<AtlasFile>;
  apply(changes: Change[]): Promise<void>;       // atomic: all or nothing
  subscribe(listener: () => void): () => void;
}
```

`Change` is a create, update or delete of one entity, or an addition to or removal from `ignoredKeys`. Queries (`visitedCities`, `routes`, `stats`, `entriesInRange`) are pure functions over a snapshot, so they work with any store. Undo applies the inverse changes.

## 7. Google Timeline import

### 7.1 Getting the file

Timeline data now lives on the phone, so the export happens there. The import screen shows these steps:

- **Android**: Settings > Location > Location services > Timeline > Export Timeline data
- **iPhone**: Google Maps > Settings > Personal content > Export Timeline data

Menu names change, so keep this text easy to edit.

### 7.2 Formats

Google publishes no schema that I found. The details below come from an open-source importer and must be checked against a real export before the parser is considered done.

| | Android | iPhone |
|---|---|---|
| Top level | object with `semanticSegments` | array of segments (inferred) |
| Coordinates | `"31.1234567°, -73.1234567°"` inside `latLng` | `"geo:30.123456,-105.987654"` |
| Numbers | JSON numbers | strings |
| Place ID key | `placeId` | `placeID` |
| Path point time | full timestamp per point | minutes after segment start, as a string |
| Order | chronological | path segments grouped at the end, so sort first |

A segment carries a `visit`, an `activity` (movement) or a `timelinePath` (raw points). Android files can also contain `timelineMemory`, which is ignored.

Older Google Takeout files (`Semantic Location History` monthly files and `Records.json`) are detected and rejected with a clear message in v1. Monthly files are a v2 candidate.

The importer source confirms place IDs but no place names, so cities come from coordinates. Never look up place IDs through a Google API.

### 7.3 Pipeline

1. **Detect** the format from content, not filename.
2. **Parse** in a worker. Skip and count malformed segments instead of failing.
3. **Normalise** both formats to one internal shape and sort by time.
4. **Assign cities.** Take the nearest dataset city within 50 km, favouring larger cities so a suburb resolves to its metro area. If none is in range, mark it "unknown place" for review.
5. **Build stays.** Merge consecutive visits in the same city. Classify each by the rules below.
6. **Build journeys.** Join consecutive stays, taking the mode from the activities between them.
7. **Suggest trips.** Everything between leaving home and returning becomes one suggested trip.
8. **Review**, then commit in one atomic change.

### 7.4 Inference rules

All thresholds live in one config file.

| Question | Rule |
|---|---|
| Is it a visit? | Overnight, or at least 3 hours in the city |
| Is it transit? | Shorter than that, and between two journeys |
| Is it daily life? | Within 50 km of the home for that date: skipped |
| Which mode? | The activity covering the most distance between the two cities |
| Missing or unknown mode? | `plane` if over 300 km at an average above 250 km/h, otherwise `unknown` |
| Gap in the data? | If the city changed across a gap of more than 48 hours, create an `unknown` journey and flag it |

If no home is set, propose the city with the most nights in each period and ask you to confirm before step 5.

Mode mapping ignores case, spaces and underscores. Neither source lists all activity values, so the starting map is an assumption: `FLYING` → plane; `IN_TRAIN` → train; `IN_PASSENGER_VEHICLE` → car; `IN_BUS` → bus; `IN_FERRY` → ferry; `MOTORCYCLING` → motorcycle; `CYCLING` → bicycle; `WALKING` and `RUNNING` → walk. Unrecognised values become `unknown` and are listed in the review.

High-speed trains can exceed 250 km/h, so speed is used only when Google gives no usable mode.

### 7.5 Review screen

- Summary first: "14 trips, 38 cities, 61 journeys. 9 need a look."
- Flagged items at the top: unknown places, unknown modes, gaps, likely duplicates.
- Accept or reject by trip, or open one to fix a city, date or mode.
- Preview on the map before saving.

### 7.6 Re-importing

Exports overlap, so importing a newer file must be safe:

- Each entry gets a fingerprint from its city or cities, mode and start date. A match is skipped.
- A stay that extends one already imported updates its end date.
- Entries you edited are never overwritten. Entries you deleted or rejected stay gone, because their fingerprints are kept in `ignoredKeys`.
- An imported entry overlapping a manual one in the same city is flagged as a likely duplicate, not merged automatically.
- Any import can be undone as a whole. Entries you edited since are kept unless you say otherwise.

## 8. Privacy

- Timeline files are read in the browser and never uploaded.
- No analytics and no third-party scripts.
- The basemap provider sees which map tiles are requested, and so roughly which areas you view. Self-hosted Protomaps tiles remove this.
- If a public version is added later, it needs a separate export that drops notes and homes and reduces dates to the year.

## 9. Quality targets

| Area | Target |
|---|---|
| Import | 100 MB file in under 30 s on a recent laptop, with progress and cancel |
| Map | Smooth pan and zoom with 1,000 cities and 5,000 journeys |
| First load | Under 3 s on broadband; city dataset loaded only when needed |
| Offline | Data, list and entry work without a network; the basemap may not |
| Accessibility | Keyboard usable, WCAG AA contrast, list view as the alternative to the map |
| Browsers | Current Chrome, Safari, Firefox, Edge; phone layout supported |

Empty state: the world map with two actions, "Add a trip" and "Import Google Timeline".

### Tests that matter most

- Both Timeline formats, using small synthetic fixtures. Never commit a real export.
- Importing the same file twice changes nothing.
- Export, wipe and restore returns an identical dataset.
- Journeys across the 180° meridian and the date line.
- Partial dates in sorting and filtering.
- Every store implementation passes the same test suite.

## 10. Build order

| Milestone | Scope | Done when |
|---|---|---|
| **M1 Data layer** | Schema, stores, queries, city search, JSON export and restore | Tests pass with no UI |
| **M2 Map and manual entry** | Map, dots, lines by mode, trip form, detail panels | You can enter a past trip and see it after a reload |
| **M3 Time and stats** | Timeline bar, playback, filters, list, stats | You can replay a year |
| **M4 Google import** | Parser, inference, review, re-import | Your real export produces a result you accept |
| **M5 Polish** | Globe, country fill, phone layout, accessibility | Section 9 targets met |

M4 carries the most uncertainty. Get a real export early, even though the parser comes later.

## 11. Open questions

1. **Private or public?** Spec assumes private. A shareable read-only page would be a separate milestone.
2. **One device or several?** Spec assumes one, moving data by file. Sync would need a backend behind `AtlasStore`.
3. **Android or iPhone?** Both are specced; yours should be built and tested first.
4. **Is 3 hours or overnight the right test for "visited"?**
5. **Should day trips near home count?** Currently anything within 50 km is skipped.

## Sources

- Timeline format: [timelinize importer source](https://gitdab.com/cobertos/timelinize/src/branch/main/datasources/googlelocation), [Dawarich on Timeline exports](https://dawarich.app/blog/whats-inside-your-google-timeline-export/)
- Export steps: [Google Maps support thread](https://support.google.com/maps/thread/334584618/exporting-local-google-maps-timeline-fails?hl=en)
- Globe: [MapLibre globe example](https://maplibre.org/maplibre-gl-js/docs/examples/display-a-globe-with-a-vector-map/)
- Basemap: [Protomaps](https://protomaps.com/about)
