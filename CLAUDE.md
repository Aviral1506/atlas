# Atlas: guide for Claude

Atlas is a personal, animated travel map. One person's travels live in one JSON file, and the site replays them. Most people who open this folder with you want it set up with their own trips, so start there unless they ask for something else.

Run every command from `atlas/`.

## Set it up for someone

1. **Install.** Needs Node.js 24 or newer (`node --version`). Then `npm install`.
2. **Ask about their travels.** Let them talk freely, in any order. You need, for each trip: where it started, each place in order, how they got to each one, and roughly when. Also ask what name to put on the map.
3. **Tell them what you understood**, as a short table per trip, and wait for a yes. Point out every guess. Do not invent dates: a year or a month is fine, and so is none.
4. **Write the file** to `atlas/my-data/travels.json` (create the folder). See the format below.
5. **Check it** with `npm run travels`. It lists every journey in order, or says exactly what is wrong. Fix and repeat until it matches what they told you.
6. **State maps.** Run `npm run states` to see which of their countries have one. If any are missing, say which, and that adding them downloads map files from geoBoundaries. If they agree, run `npm run states -- add`. This is optional: a country without one works, in a single colour.
7. **Start it** with `npm run dev` and open http://localhost:5199.

## The travels file

Exactly one `.json` file in `atlas/my-data/`, whatever its name. `atlas/example/travels.json` is a complete example and `atlas/example/travels.schema.json` describes every field.

```json
{
  "$schema": "../example/travels.schema.json",
  "version": 1,
  "traveller": "Asha Rao",
  "trips": [
    {
      "name": "Spain",
      "start": "Lisbon",
      "journeys": [
        { "to": "Madrid", "by": "plane", "date": "2025-09-04" },
        { "to": "Lisbon", "by": "car", "date": "2025-09" }
      ]
    }
  ],
  "places": {
    "Lisbon": { "id": "gn:2267057", "country": "PT", "region": "Lisbon", "lat": 38.72509, "lng": -9.1498 },
    "Madrid": { "id": "gn:3117735", "country": "ES", "region": "Madrid", "lat": 40.4165, "lng": -3.70256 }
  }
}
```

- A trip is an unbroken chain: the first journey leaves from `start`, and each later one from where the last one arrived. There is no `from` field.
- A round trip ends with a journey home. A one-way trip simply stops, and the next trip can start anywhere.
- If there is a gap, ask how they got there. If they do not remember, use `"by": "unknown"`, or make two trips.
- `by` is car, train, plane, bus, ferry, motorcycle, bicycle, walk, other or unknown.
- `date` is `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, or left out. Dates may not run backwards within a trip.
- Trips play by date. Trips that start on the same date play in file order.
- A place someone was simply in, with no journey: give the trip a `start` and a `date`, and no `journeys`.
- `start` and `to` must be spelled exactly as in `places`.
- Never guess coordinates. `npm run place -- "Lisbon" "Paris, France"` prints ready-made entries for `places`. It knows cities over 15,000 people. For anywhere else, such as a lake or an island, look up its position, write the entry without an `id`, and tell the person where you put the pin.
- Leave out trip `id`s. Atlas adds them when it saves. Do not change ones that are there.
- Leave an `other` section alone if there is one.

While `npm run dev` is running, the site follows edits to the file, and saves trips added on the site back to it. So read the file again before each edit.

## Keep their travels private

`atlas/my-data/` is someone's location history. Git ignores it here. Never commit it to this repository, copy it into code, tests, examples or commit messages, or send it anywhere. If they want a history of it, make `atlas/my-data/` a repository of its own, private if it is ever uploaded.

### If they keep their travels in a repository of their own

It sits inside this one, at `atlas/my-data/`, which Git ignores here. It is not a submodule: commit and push each on its own, trips there and code here. To restore both, clone this repository, then theirs into `atlas/my-data`, and only then start the site. Started with no travels file, the site may write one first and block the second clone.

```bash
git clone <this repository> Atlas
git clone <their travels repository> Atlas/atlas/my-data
```

That repository may have a `CLAUDE.md` with their own notes. Read it if so.

## When something goes wrong

| What you see | What to do |
|---|---|
| "Your travels file needs a fix" | Run `npm run travels`. It names the trip, journey and field. |
| "There are 2 JSON files in my-data" | Keep one. Ask which before moving the other out. |
| "Atlas is not running on this computer" | Start `npm run dev` again and reload the page. |
| Port 5199 is in use | Another copy is probably running. Use that one. |
| A country is one flat colour | It has no state map. See step 6. |

## Changing the code

```bash
npm run check    # types, lint, tests: run before every commit
npm run build
```

| Where | What |
|---|---|
| `packages/data` | The data layer: rules, storage, the travels file, replay order. No UI code. |
| `packages/data/src/travels-format.ts` | The travels file format. After changing it, run `npm run build:schema` and update the example. |
| `packages/data/src/file-store.ts` | Keeps the file and the browser's working copy matched |
| `packages/places` | City search |
| `apps/web` | The site. Reaches data only through `AtlasStore`. Read `apps/web/DESIGN.md` before changing how it looks. |
| `apps/web/travels-file.ts` | Local server endpoint that reads and saves the file |

Any page open on the running site can write to the real travels file. To try things out, use a copy on another port:

```bash
ATLAS_FILE=/path/to/copy.json npx -w @atlas/web vite --port 5299
```

`SPEC.md` holds the plan and past decisions.
