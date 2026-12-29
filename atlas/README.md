# Atlas code

To set Atlas up, see [../README.md](../README.md). See [../SPEC.md](../SPEC.md) for the plan and [apps/web/DESIGN.md](apps/web/DESIGN.md) for the look.

```bash
npm install
npm run dev      # http://localhost:5199
npm run check    # types, lint, tests
```

| Folder | What it is |
|---|---|
| `packages/data` | Your data: schema, checks, storage, undo, backups, trip and playback order. No UI code allowed. |
| `example` | A travels file to copy, and its schema. After changing `travels-format.ts`, run `npm run build:schema`. |
| `packages/places` | City search and lookup |
| `apps/web` | The map and forms. Reaches data only through `AtlasStore`. |

`my-data/*.json` is the source of truth. `packages/data/src/file-store.ts` keeps it and the browser's working copy matched, through `apps/web/travels-file.ts` on the local server. A built site has no such server, so it uses the browser's copy alone.

To sync or support several people later, write another `AtlasStore` and use it in `apps/web/src/App.tsx`. Each store holds one person's dataset.

## State maps

`npm run states -- add JP` downloads one country's states from [geoBoundaries](https://www.geoboundaries.org/), or uses a file you have: `npm run states -- add JP file.geojson`. Each becomes `apps/web/public/regions/<code>.json`, with its credit in `index.json`.

## Rebuilding the city list

Put `cities15000.txt` and `admin1CodesASCII.txt` from [GeoNames](https://download.geonames.org/export/dump/) in `geonames/`, then:

```bash
npm run build:cities -- geonames apps/web/public/cities.json
```

`npm run build:map` rebuilds the world map and the background cities from the same files.
