import { applyChanges, emptyData, saveTrip, type AtlasData, type Mode, type PartialDate, type Place } from "@atlas/data";

/** Invented trips for tests: every mode, many states, dates of every kind. Not part of the site. */
const place = (id: string, name: string, countryCode: string, lat: number, lng: number): Place => ({ id: `custom:sample-${id}`, name, countryCode, lat, lng });
const P = {
  delhi: place("delhi", "Delhi", "IN", 28.65, 77.22),
  jaipur: place("jaipur", "Jaipur", "IN", 26.92, 75.79),
  udaipur: place("udaipur", "Udaipur", "IN", 24.58, 73.69),
  mumbai: place("mumbai", "Mumbai", "IN", 19.07, 72.88),
  goa: place("goa", "Goa", "IN", 15.49, 73.83),
  mangaluru: place("mangaluru", "Mangaluru", "IN", 12.87, 74.84),
  bengaluru: place("bengaluru", "Bengaluru", "IN", 12.97, 77.59),
  mysuru: place("mysuru", "Mysuru", "IN", 12.3, 76.64),
  kochi: place("kochi", "Kochi", "IN", 9.94, 76.26),
  chennai: place("chennai", "Chennai", "IN", 13.09, 80.28),
  portBlair: place("portBlair", "Port Blair", "IN", 11.67, 92.74),
  hyderabad: place("hyderabad", "Hyderabad", "IN", 17.38, 78.46),
  kolkata: place("kolkata", "Kolkata", "IN", 22.56, 88.36),
  varanasi: place("varanasi", "Varanasi", "IN", 25.32, 83.01),
  puri: place("puri", "Puri", "IN", 19.8, 85.83),
  guwahati: place("guwahati", "Guwahati", "IN", 26.18, 91.75),
  kohima: place("kohima", "Kohima", "IN", 25.67, 94.11),
  darjeeling: place("darjeeling", "Darjeeling", "IN", 27.04, 88.26),
  maheshwar: place("maheshwar", "Maheshwar", "IN", 22.18, 75.59),
  jabalpur: place("jabalpur", "Jabalpur", "IN", 23.17, 79.95),
  amritsar: place("amritsar", "Amritsar", "IN", 31.62, 74.88),
  manali: place("manali", "Manali", "IN", 32.24, 77.19),
  srinagar: place("srinagar", "Srinagar", "IN", 34.09, 74.81),
  leh: place("leh", "Leh", "IN", 34.16, 77.58),
  bhuj: place("bhuj", "Bhuj", "IN", 23.24, 69.67),
  london: place("london", "London", "GB", 51.51, -0.13),
  york: place("york", "York", "GB", 53.96, -1.08),
  edinburgh: place("edinburgh", "Edinburgh", "GB", 55.95, -3.19),
  liverpool: place("liverpool", "Liverpool", "GB", 53.41, -2.98),
  belfast: place("belfast", "Belfast", "GB", 54.6, -5.93),
};

type Leg = [Place, Mode, PartialDate?];
const trips: [name: string, start: Place, ...legs: Leg[]][] = [
  ["Rajasthan and the coast", P.delhi, [P.jaipur, "car", "2018-11-02"], [P.udaipur, "car", "2018-11-05"], [P.mumbai, "train", "2018-11-09"], [P.goa, "train", "2018-11-12"], [P.delhi, "plane", "2018-11-17"]],
  ["Riding the Konkan", P.goa, [P.mangaluru, "bicycle", "2019-01"], [P.mysuru, "bus"], [P.bengaluru, "train", "2019-01"]],
  ["Slow boat to the Andamans", P.bengaluru, [P.chennai, "train", "2019-12-18"], [P.portBlair, "ferry", "2019-12-20"], [P.kolkata, "plane", "2019-12-29"], [P.delhi, "train", "2020-01-02"]],
  ["Walking the Narmada", P.delhi, [P.maheshwar, "bus", "2021"], [P.jabalpur, "walk"], [P.varanasi, "bus"], [P.delhi, "train", "2021"]],
  ["Hills of the east", P.delhi, [P.darjeeling, "plane", "2022-04-08"], [P.guwahati, "bus", "2022-04-12"], [P.kohima, "motorcycle", "2022-04-15"], [P.guwahati, "motorcycle", "2022-04-20"], [P.delhi, "plane", "2022-04-21"]],
  ["Down the east side", P.delhi, [P.puri, "train", "2023-02"], [P.hyderabad, "car"], [P.kochi, "plane", "2023-02"], [P.delhi, "plane", "2023-02"]],
  ["Britain", P.delhi, [P.london, "plane", "2024-06-08"], [P.york, "train", "2024-06-12"], [P.edinburgh, "bus", "2024-06-14"], [P.liverpool, "train", "2024-06-16"], [P.belfast, "ferry", "2024-06-17"], [P.london, "plane", "2024-06-20"], [P.delhi, "plane", "2024-06-21"]],
  ["Road to Ladakh", P.delhi, [P.amritsar, "train", "2025-08-01"], [P.manali, "car", "2025-08-03"], [P.leh, "motorcycle", "2025-08-06"], [P.srinagar, "motorcycle", "2025-08-12"], [P.delhi, "plane", "2025-08-15"]],
  ["The white desert", P.delhi, [P.bhuj, "train"], [P.delhi, "train"]],
];

export function sampleData(): AtlasData {
  return trips.reduce(
    (data, [name, start, ...legs]) =>
      applyChanges(data, saveTrip(data, { name, stops: [{ place: start }, ...legs.map(([to, mode, date]) => ({ place: to, mode, date }))] })),
    emptyData(),
  );
}
