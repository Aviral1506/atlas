# Atlas

An animated map of everywhere you have travelled. Press play and watch your trips by car, train, plane and more draw themselves across coloured states.

## Start

You need [Node.js](https://nodejs.org/) 24 or newer.

```bash
cd atlas
npm install
npm run dev
```

Open http://localhost:5199 and press **Add trip**. To start with example trips, first copy `atlas/example/travels.json` into a new folder, `atlas/my-data/`.

## Your travels

Everything lives in one JSON file in `atlas/my-data/`. Any file name works, but keep only one there.

- The site fills itself from the file each time it opens.
- Edit the file and the open site updates.
- Add, edit or delete a trip on the site and the file is saved.

The site is named after the `owner` in the file, so put your name there. [`atlas/example/travels.schema.json`](atlas/example/travels.schema.json) describes every field. If the file has a mistake, the site says so and leaves it alone.

Git ignores `my-data/`, so your travels are never published with the code. To keep their history, make that folder a private repository of its own:

```bash
cd atlas/my-data
git init
```

This works while Atlas runs on your own computer. A published copy of the site cannot reach the file, and keeps trips in each visitor's browser instead.

## Licence and credits

The code is under the [MIT licence](LICENSE). The map and city data keep their own licences, so keep these credits:

Countries: [Natural Earth](https://www.naturalearthdata.com/). Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0). States: [geoBoundaries](https://www.geoboundaries.org/), from DataMeet India (CC BY 2.5 IN) and Eurostat (CC BY 4.0).

[SPEC.md](SPEC.md) has the plan, and [atlas/README.md](atlas/README.md) the code.
