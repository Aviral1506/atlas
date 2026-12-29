# Atlas

An animated map of everywhere you have travelled. Press play and watch your trips by car, train, plane and more draw themselves across coloured states.

## The easy way: let Claude do it

Open this folder in [Claude Code](https://claude.com/claude-code) and say "set this up for me". [CLAUDE.md](CLAUDE.md) tells it how. Then just describe your trips.

## By hand

You need [Node.js](https://nodejs.org/) 24 or newer.

```bash
cd atlas
npm install
npm run dev
```

Open http://localhost:5199 and press **Add trip**. To start with example trips, first copy `atlas/example/travels.json` into a new folder, `atlas/my-data/`.

## Your travels

Everything lives in one JSON file in `atlas/my-data/`. Any file name works, but keep only one there. Each trip is a starting place and a list of journeys:

```json
{
  "name": "Spain",
  "start": "Lisbon",
  "journeys": [
    { "to": "Madrid", "by": "plane", "date": "2025-09-04" },
    { "to": "Lisbon", "by": "car", "date": "2025-09" }
  ]
}
```

How journeys link up:

- **Each journey leaves from where the last one arrived.** The first leaves from `start`. So you only write where you went `to`.
- **Coming home is a journey too.** For a round trip, end with one back to where you started. For a one-way trip, just stop.
- **No gaps.** If you got somewhere without noting how, add that journey with `"by": "unknown"`, or start a new trip.
- **Dates are optional**, and can be a year, a month or a day. Within a trip they may not run backwards.
- **Spell places the same way** in `start`, `to` and `places`.

[The example](atlas/example/travels.json) shows a whole file, and [the schema](atlas/example/travels.schema.json) describes every field. Put your name in `traveller`, and the site is named after you.

- The site fills itself from the file each time it opens.
- Edit the file and the open site updates.
- Add, edit or delete a trip on the site and the file is saved.

If the file has a mistake, the site says what and where, keeps showing your last good trips, and never saves over the file.

Two commands help, run from `atlas/`:

```bash
npm run travels                 # checks your file and lists your journeys
npm run place -- "Lisbon"       # prints a city's entry for the file
```

Git ignores `my-data/`, so your travels are never published with the code. To keep their history, make that folder a private repository of its own:

```bash
cd atlas/my-data
git init
```

If you upload it, make it private. On another computer, clone Atlas first, then your travels into `atlas/my-data`, and start the site last.

This works while Atlas runs on your own computer. A published copy of the site cannot reach the file, and keeps trips in each visitor's browser instead.

## State maps

Atlas works for every country. Ones with a state map are drawn as coloured states, and the rest in a single colour. India and the United Kingdom are included, and the site only loads the countries you have been to. To see which of yours are missing, and download them from geoBoundaries:

```bash
npm run states
npm run states -- add
```

## Licence and credits

The code is under the [MIT licence](LICENSE). The map and city data keep their own licences, so keep these credits:

Countries: [Natural Earth](https://www.naturalearthdata.com/). Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0). States: [geoBoundaries](https://www.geoboundaries.org/), from DataMeet India (CC BY 2.5 IN) and Eurostat (CC BY 4.0). State maps you add bring their own credit, kept in `atlas/apps/web/public/regions/index.json` and shown in the Trips panel.

[SPEC.md](SPEC.md) has the plan, and [atlas/README.md](atlas/README.md) the code.
