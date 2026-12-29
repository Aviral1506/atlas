import { distanceKm, type Mode, type Place } from "@atlas/data";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { Map as MapLibre, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { routeId, type Moment, type RouteLine, type Shot, type Timeline } from "../playback.ts";
import { BORDER, FONT, INK, LAND, PATCHWORK, WHITE, YELLOW } from "../theme.ts";
import { citiesPassed, pickAnchors, sizeOf, type Passed } from "./context.ts";
import { LINES } from "./lines.ts";
import { statesOf, type StateMap } from "./states.ts";
import { along, alongFrom, layOutRoutes, mercator, reversed, routePath, type Path, type Point } from "./routes.ts";
import { unwrapDateLine } from "./unwrap.ts";
import { drawPlane, drawPlaneShadow, drawTrainCar, drawVehicle, TRAIN } from "./vehicles.ts";

setWorkerUrl(workerUrl);

type Shapes<P> = FeatureCollection<Polygon | MultiPolygon, P>;
type Bounds = [west: number, south: number, east: number, north: number];
interface WorldFile {
  topology: Topology<{ countries: GeometryCollection }>;
  bounds: Record<string, Bounds>;
}
type Box = [left: number, top: number, right: number, bottom: number];
type Majors = Record<string, [name: string, lng: number, lat: number][]>;

interface RegionInfo {
  id: string;
  country: string;
  centre: Point;
}
interface Slot {
  box: Box;
  tx: number;
  ty: number;
}
interface Label {
  text: string;
  point: Point;
  lit: boolean;
  /** Higher wins when labels would overlap. */
  rank: number;
  /** Eases towards 1 when there is room, 0 when not. */
  shown: number;
  side: number;
  /** Eases to 1 for cities on the trip being replayed or being passed, 0 for the rest. */
  lead: number;
  /** Where the name sits relative to its city; eases, so that names slide rather than jump. */
  offset?: Point;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const FALLBACK_COUNTRY = "IN";
const COUNTRY_ZOOM = 3.1;
/** How far the drawn line stops behind the middle of each vehicle. */
const TAIL: Partial<Record<Mode, number>> = { car: 24, bus: 28, motorcycle: 24, bicycle: 20, ferry: 30, train: 18, plane: 30 };
/** On a short hop the vehicle shrinks, so that it does not hide the whole route. */
const vehicleSize = (scale: number, length: number) => clamp(scale, 0.62, 1.1) * clamp(length / 110, 0.6, 1);
interface Train {
  cars: number[];
  /** Drawing scale. */
  s: number;
  /** Where the nose is for a share of the journey, as a distance along the path. */
  nose: (travelled: number) => number;
}

/** A train that suits its journey: smaller and shorter on short ones, and leaving with its tail at the station. */
function trainFor(scale: number, total: number, world: number): Train {
  const route = total * world;
  const cars = route > 190 ? TRAIN.cars : TRAIN.cars.slice(0, 2);
  const length = cars.reduce((sum, car) => sum + car + TRAIN.gap, -TRAIN.gap);
  const s = clamp((route * 0.5) / length, 0.46, clamp(scale, 0.62, 1.1) * 0.86);
  // Where even a small train nearly fills the route, it starts further back so that there is still a journey to watch.
  const start = Math.min(length * s, route * 0.4) / world;
  return { cars, s, nose: (travelled) => start + (total - start) * travelled };
}

/** Where each car sits, front first. Every car follows the track by its own two axles. */
function trainCars(path: Path, { cars, s }: Train, nose: number, world: number, at: (p: Point) => Point) {
  let front = 0;
  return cars.map((length, index) => {
    const axle = (share: number) => at(alongFrom(path, nose - ((front + length * share) * s) / world));
    const [fore, aft] = [axle(0.2), axle(0.8)];
    front += length + TRAIN.gap;
    const centre: Point = [(fore[0] + aft[0]) / 2, (fore[1] + aft[1]) / 2];
    return { index, length, centre, angle: Math.atan2(fore[1] - aft[1], fore[0] - aft[0]) };
  });
}

/** Cars and buses follow any slope, as toys do. Riders lean only so far, and walkers and boats stay level. */
const MAX_TILT: Partial<Record<Mode, number>> = { bicycle: 0.87, motorcycle: 0.5, walk: 0, ferry: 0 };
const tiltOf = (mode: Mode, { dx, dy }: { dx: number; dy: number }, flip: boolean) => {
  const most = MAX_TILT[mode] ?? Math.PI;
  return clamp(Math.atan2(dy, flip ? -dx : dx), -most, most);
};
/** Lines from earlier trips step back, so the one being travelled leads. */
const PAST = 0.62;
const expoOut = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

const getJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response.json() as Promise<T>;
};

const patchwork: ExpressionSpecification = [
  "interpolate", ["linear"], ["number", ["feature-state", "lit"], 0],
  0, LAND,
  1, ["match", ["get", "colour"], ...PATCHWORK.slice(0, -1).flatMap((colour, i) => [i, colour]), PATCHWORK.at(-1)!],
] as unknown as ExpressionSpecification;

/**
 * The map: MapLibre draws land, and a canvas above it draws routes, cities and
 * vehicles from a Timeline and a Moment. Holds no travel data of its own.
 */
export class AtlasMap {
  /** The user moved the map by hand. */
  onMoved: () => void = () => {};
  onCountryClick: (code: string) => void = () => {};
  /** Set while the user is choosing a spot for a city we do not know. */
  onPick: ((spot: { lat: number; lng: number; countryCode?: string }) => void) | undefined;
  reducedMotion = false;

  readonly #map: MapLibre;
  readonly #canvas: HTMLCanvasElement;
  readonly #ctx: CanvasRenderingContext2D;
  readonly #world: WorldFile;
  readonly #majors: Majors;
  readonly #countryNames: Map<string, string>;
  #regions: RegionInfo[] = [];
  /** Countries drawn state by state, as a sorted list. */
  #inStates = "";
  #timeline: Timeline | undefined;
  #moment: Moment | undefined;
  #live = false;
  #shownAt = 0;
  /** Longest first, so that short routes end up on top. */
  #drawOrder: RouteLine[] = [];
  #paths = new Map<string, Path>();
  /** Where the date is, so that the map can keep clear of it. */
  titleBox?: () => DOMRect;
  #labels = new Map<string, Label>();
  /** Unvisited cities that always show. */
  #anchors = new Set<string>();
  /** Unvisited cities along each leg, by leg and country. */
  #passed = new Map<string, (Passed & { id: string })[]>();
  /** How strongly each route is drawn, easing between PAST and 1. */
  #weights = new Map<string, number>();
  #litAt = new Map<string, number>();
  #litCountries = new Set<string>();
  #glow = new Map<string, number>();
  #ripples: { code: string; from: Point; started: number }[] = [];
  #insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  #shot: Shot | undefined;
  #focus: string | undefined;
  #frame = 0;
  #lastDraw = 0;
  #hover: string | undefined;
  #observer: ResizeObserver;

  static async create(container: HTMLElement): Promise<AtlasMap> {
    const world = await getJson<WorldFile>("/world.json");
    const [majors] = await Promise.all([
      getJson<Majors>("/majors.json"),
      document.fonts.load(`800 20px ${FONT}`),
    ]);
    const countries = feature(world.topology, world.topology.objects.countries) as unknown as Shapes<{ code: string; name: string }>;
    countries.features = countries.features.map(unwrapDateLine);
    const map = new MapLibre({
      container,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      maxZoom: 7.5,
      minZoom: 0,
      fadeDuration: 0,
      center: [82, 22],
      zoom: 2,
      style: {
        version: 8,
        sources: {
          countries: { type: "geojson", data: countries, promoteId: "code", tolerance: 0.3 },
          regions: { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id", tolerance: 0.3 },
        },
        layers: [
          { id: "sea", type: "background", paint: { "background-color": INK } },
          {
            id: "countries", type: "fill", source: "countries",
            paint: { "fill-color": patchwork, "fill-antialias": false },
          },
          {
            id: "borders", type: "line", source: "countries",
            paint: {
              "line-color": ["interpolate", ["linear"], ["number", ["feature-state", "lit"], 0], 0, BORDER, 1, INK],
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 4, 1.4],
            },
          },
          { id: "regions", type: "fill", source: "regions", paint: { "fill-color": patchwork, "fill-antialias": false } },
          {
            id: "region-lines", type: "line", source: "regions", layout: { "line-join": "round" },
            paint: {
              "line-color": ["interpolate", ["linear"], ["number", ["feature-state", "lit"], 0], 0, BORDER, 1, INK],
              "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.3, 2.5, 0.8, 4, 2.2, 6, 3],
            },
          },
        ],
      },
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    await map.once("load");
    return new AtlasMap(map, world, majors, countries);
  }

  private constructor(map: MapLibre, world: WorldFile, majors: Majors, countries: Shapes<{ code: string; name: string }>) {
    this.#map = map;
    this.#world = world;
    this.#majors = majors;
    this.#countryNames = new Map(countries.features.map(({ properties }) => [properties.code, properties.name]));

    this.#canvas = document.createElement("canvas");
    this.#canvas.className = "map-overlay";
    this.#ctx = this.#canvas.getContext("2d")!;
    map.getCanvasContainer().append(this.#canvas);
    this.#observer = new ResizeObserver(() => this.#resize());
    this.#observer.observe(map.getContainer());

    // Drawing with the map's own frames keeps routes glued to the land.
    map.on("render", () => this.#draw(performance.now()));
    const moved = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) this.onMoved();
    };
    map.on("dragstart", moved);
    map.on("zoomstart", moved);
    map.on("mousemove", ({ point }) => this.#setHover(this.#cityAt(point.x, point.y)));
    map.on("mouseout", () => this.#setHover(undefined));
    map.on("click", ({ point, lngLat }) => {
      const [hit] = map.queryRenderedFeatures(point, { layers: ["regions", "countries"] });
      const code = (hit?.properties.country ?? hit?.properties.code) as string | undefined;
      const spot = lngLat.wrap();
      if (this.onPick) this.onPick({ lat: spot.lat, lng: spot.lng, countryCode: code && /^[A-Z]{2}$/.test(code) ? code : undefined });
      else if (code && this.#litCountries.has(code) && map.getZoom() < COUNTRY_ZOOM) this.onCountryClick(code);
    });
    this.#resize();
  }

  destroy(): void {
    cancelAnimationFrame(this.#frame);
    this.#observer.disconnect();
    this.#map.remove();
  }

  countryName(code: string): string {
    return this.#countryNames.get(code) ?? code;
  }

  setPicking(on: boolean): void {
    this.#map.getCanvas().style.cursor = on ? "crosshair" : "";
  }

  setTimeline(timeline: Timeline): void {
    this.#timeline = timeline;
    this.#showStates(statesOf(timeline.countries.keys()));
    this.#paths = layOutRoutes(timeline.routes, [...timeline.places.values()].map(({ place }) => place));
    const lengthOf = (route: RouteLine) => this.#paths.get(route.id)!.lengths.at(-1)!;
    this.#drawOrder = timeline.routes.toSorted((a, b) => lengthOf(b) - lengthOf(a));
    const labels = new Map<string, Label>();
    const keep = (id: string, label: Omit<Label, "shown" | "side" | "lead" | "offset">) => {
      const old = this.#labels.get(id);
      labels.set(id, { ...label, shown: old?.shown ?? 0, side: old?.side ?? 0, lead: old?.lead ?? 0, offset: old?.offset });
    };
    const visited = [...timeline.places.values()];
    for (const { place, visits } of visited) {
      keep(place.id, { text: place.name, point: mercator(place.lng, place.lat), lit: false, rank: 1000 + visits });
    }
    // By distance rather than name, because one city can go by two names.
    const isTaken = (code: string, lng: number, lat: number) => visited.some(({ place }) => place.countryCode === code && distanceKm(place, { lng, lat }) < 20);
    this.#anchors.clear();
    this.#passed.clear();
    for (const [code, all] of Object.entries(this.#majors)) {
      const cities = all.filter(([, lng, lat]) => !isTaken(code, lng, lat));
      const points = cities.map(([, lng, lat]) => mercator(lng, lat));
      const been = visited.filter(({ place }) => place.countryCode === code).map(({ place }) => mercator(place.lng, place.lat));
      const anchors = pickAnchors(points, been);
      cities.forEach(([name], i) => {
        const id = `major:${code}:${name}`;
        if (anchors.has(i)) this.#anchors.add(id);
        keep(id, { text: name, point: points[i]!, lit: false, rank: 100 - i });
      });
    }
    this.#labels = labels;
    this.#shot = undefined;
    this.redraw();
  }

  /** Draws these countries state by state, and every other one whole. */
  #showStates(states: Map<string, StateMap>): void {
    const codes = [...states.keys()].sort();
    if (codes.join() === this.#inStates) return;
    this.#inStates = codes.join();
    const features = [...states.values()].flatMap(({ shapes }) => shapes.features);
    (this.#map.getSource("regions") as GeoJSONSource).setData({ type: "FeatureCollection", features });
    this.#regions = features.map(({ properties, geometry }) => ({ id: properties.id, country: properties.country, centre: middle(geometry) }));
    for (const layer of ["countries", "borders"]) this.#map.setFilter(layer, ["!", ["in", ["get", "code"], ["literal", codes]]]);
    for (const { id, country } of this.#regions) this.#glowOf("regions", id, this.#litCountries.has(country) ? 1 : 0);
  }

  /** `live` is true while playing: things light up with a flourish rather than at once. */
  show(moment: Moment, position: number, live: boolean): void {
    this.#moment = moment;
    this.#live = live && !this.reducedMotion;
    const now = performance.now();
    // Starting over: put out whatever is about to be reached, so it can light up again.
    if (this.#live && position < this.#shownAt) {
      const from = Math.floor(position);
      for (const [id, { at }] of this.#timeline?.places ?? []) if (at >= from) this.#labels.get(id)!.lit = false;
      for (const [code, { at }] of this.#timeline?.countries ?? []) {
        if (at >= from && this.#litCountries.delete(code)) this.#dim(code);
      }
    }
    this.#shownAt = position;
    for (const [id, { at }] of this.#timeline?.places ?? []) {
      const label = this.#labels.get(id)!;
      const lit = position >= at;
      if (lit && !label.lit) this.#litAt.set(id, this.#live ? now : -Infinity);
      label.lit = lit;
    }
    const lit = new Map([...(this.#timeline?.countries ?? [])].filter(([, { at }]) => position >= at));
    for (const code of this.#litCountries) if (!lit.has(code)) this.#dim(code);
    for (const [code, { place }] of lit) if (!this.#litCountries.has(code)) this.#light(code, mercator(place.lng, place.lat), now);
    this.#litCountries = new Set(lit.keys());
    this.redraw();
  }

  /** Moves the camera, unless it is already there. */
  frame(shot: Shot | undefined, insets: Insets, duration = 1500): void {
    const next = shot ?? { key: `country:${FALLBACK_COUNTRY}`, type: "country", code: FALLBACK_COUNTRY };
    const sameInsets = Object.entries(insets).every(([side, value]) => this.#insets[side as keyof Insets] === value);
    if (this.#shot?.key === next.key && sameInsets) return;
    const first = !this.#shot && this.#lastDraw === 0;
    this.#shot = next;
    this.#insets = insets;
    this.#focus = next.type === "country" ? next.code : undefined;
    const target = next.type === "world" ? this.#worldCamera(next.places) : this.#boundsCamera(next);
    if (!target) return;
    if (first || this.reducedMotion) this.#map.jumpTo(target);
    else this.#map.easeTo({ ...target, duration, easing: inOut, essential: true });
  }

  /** Forget the current shot, so that the next frame() call moves even if it is the same one. */
  release(): void {
    this.#shot = undefined;
  }

  redraw(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame((now) => {
      this.#frame = 0;
      this.#draw(now);
    });
  }

  #boundsCamera(shot: Exclude<Shot, { type: "world" }>) {
    let box: Bounds | undefined;
    const include = ({ lng: raw, lat }: Place) => {
      const lng = box ? raw - Math.round((raw - (box[0] + box[2]) / 2) / 360) * 360 : raw;
      box = box ? [Math.min(box[0], lng), Math.min(box[1], lat), Math.max(box[2], lng), Math.max(box[3], lat)] : [lng, lat, lng, lat];
    };
    if (shot.type === "country") {
      const country = this.#world.bounds[shot.code];
      if (country) box = [...country];
      // Far-off cities in the same country still have to fit.
      for (const { place } of this.#timeline?.places.values() ?? []) if (place.countryCode === shot.code) include(place);
    } else shot.places.forEach(include);
    if (!box) return undefined;
    const bounds: LngLatBoundsLike = [[box[0], box[1]], [box[2], box[3]]];
    return this.#map.cameraForBounds(bounds, { padding: this.#insets, maxZoom: shot.type === "country" ? 7 : 5.5 });
  }

  #worldCamera(places: Place[]) {
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const { top, bottom } = this.#insets;
    // The inhabited world spans just over half the height of a Mercator square.
    const zoom = Math.max(Math.log2(width / 512), Math.log2((height - bottom) / 512 / 0.62));
    const [first, last] = places.map((place) => mercator(place.lng, place.lat));
    let x = mercator(20, 0)[0];
    if (first && last) x = (first[0] + last[0] - Math.round(last[0] - first[0])) / 2;
    const y = 0.425 + (bottom - Math.min(top, 40)) / 2 / (512 * 2 ** zoom);
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
    return { center: [(x - 0.5) * 360, lat] as [number, number], zoom };
  }

  // ---- Lighting up countries ----

  #glowOf(source: "countries" | "regions", id: string, lit: number): void {
    if (this.#glow.get(id) === lit) return;
    this.#glow.set(id, lit);
    this.#map.setFeatureState({ source, id }, { lit });
  }

  #dim(code: string): void {
    this.#ripples = this.#ripples.filter((ripple) => ripple.code !== code);
    this.#glowOf("countries", code, 0);
    for (const region of this.#regions) if (region.country === code) this.#glowOf("regions", region.id, 0);
  }

  #light(code: string, from: Point, now: number): void {
    this.#ripples.push({ code, from, started: this.#live ? now : -Infinity });
    this.#ripple(now);
  }

  /** Colour spreads from the arrival city, nearest regions first. */
  #ripple(now: number): void {
    this.#ripples = this.#ripples.filter(({ code, from, started }) => {
      const age = now - started;
      this.#glowOf("countries", code, expoOut(clamp(age / 700, 0, 1)));
      const regions = this.#regions.filter((region) => region.country === code);
      const reach = (region: RegionInfo) => Math.hypot(region.centre[0] - from[0], region.centre[1] - from[1]);
      const farthest = Math.max(...regions.map(reach), 1e-9);
      for (const region of regions) {
        this.#glowOf("regions", region.id, expoOut(clamp((age - (reach(region) / farthest) * 900) / 650, 0, 1)));
      }
      return age < 1600;
    });
  }

  // ---- Drawing ----

  /** The unvisited cities the traveller is passing right now. */
  #passing({ leg, travelled }: Moment): Set<string> {
    const code = this.#focus;
    if (!code || !leg?.from || !leg.mode || travelled <= 0 || travelled >= 1) return new Set();
    const key = `${code}:${leg.from.id}:${routeId(leg.from.id, leg.to.id, leg.mode)}`;
    let passed = this.#passed.get(key);
    if (!passed) {
      const path = this.#paths.get(routeId(leg.from.id, leg.to.id, leg.mode))!;
      const nearby = [...this.#labels].filter(([id]) => id.startsWith(`major:${code}:`));
      const size = sizeOf((this.#majors[code] ?? []).map(([, lng, lat]) => mercator(lng, lat)));
      passed = citiesPassed(leg.from.id > leg.to.id ? reversed(path) : path, nearby.map(([, { point }]) => point), size)
        .map((city) => ({ ...city, id: nearby[city.index]![0] }));
      this.#passed.set(key, passed);
    }
    return new Set(passed.filter(({ from, until }) => travelled >= from && travelled <= until).map(({ id }) => id));
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const ratio = Math.min(devicePixelRatio, 2);
    this.#canvas.width = width * ratio;
    this.#canvas.height = height * ratio;
    // Keep the same framing at the new size.
    const shot = this.#shot;
    if (shot && this.#lastDraw) {
      this.#shot = undefined;
      const { reducedMotion } = this;
      this.reducedMotion = true;
      this.frame(shot, this.#insets);
      this.reducedMotion = reducedMotion;
    }
    this.redraw();
  }

  /** Screen position of a Mercator point, for this frame. */
  #projector(): { toScreen: (point: Point) => Point; world: number } {
    const centre = this.#map.getCenter();
    const origin = this.#map.project(centre);
    const [cx, cy] = mercator(centre.lng, centre.lat);
    const world = 512 * 2 ** this.#map.getZoom();
    return { world, toScreen: ([x, y]) => [origin.x + (x - cx) * world, origin.y + (y - cy) * world] };
  }

  #draw(now: number): void {
    const timeline = this.#timeline;
    const moment = this.#moment;
    if (!timeline || !moment) return;
    const elapsed = Math.min(now - this.#lastDraw, 50);
    this.#lastDraw = now;
    if (this.#ripples.length) this.#ripple(now);

    const ctx = this.#ctx;
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const ratio = this.#canvas.width / width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";

    const { toScreen, world } = this.#projector();
    const zoom = this.#map.getZoom();
    const scale = clamp(0.42 + (zoom - 1.4) * 0.22, 0.42, 1.1) * (width < 700 ? 0.85 : 1);

    // The world repeats sideways, so draw every copy that is in view.
    const copies: number[] = [];
    const left = toScreen([0, 0])[0];
    for (let copy = Math.floor(-left / world) - 1; copy <= Math.ceil((width - left) / world); copy++) copies.push(copy);

    const title = this.titleBox?.();
    let easing = false;
    for (const route of timeline.routes) {
      const target = this.#leads(route, moment) ? 1 : PAST;
      const weight = this.#weights.get(route.id) ?? target;
      const next = this.reducedMotion || Math.abs(target - weight) < 0.01 ? target : weight + (target - weight) * (1 - Math.exp(-elapsed / 130));
      this.#weights.set(route.id, next);
      if (next !== target) easing = true;
    }

    for (const copy of copies) {
      const at = ([x, y]: Point): Point => toScreen([x + copy, y]);
      for (const strong of [false, true]) {
        for (const route of this.#drawOrder) if (this.#leads(route, moment) === strong) this.#drawRoute(ctx, route, moment, at, scale, width, world);
      }
    }
    if (title) {
      // Routes fade out behind the date.
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.shadowColor = "#000";
      ctx.shadowBlur = 36 * ratio;
      ctx.fillRect(title.left - 40, title.top - 60, title.width + 48, title.height + 56);
      ctx.restore();
    }
    const bodies = copies.map((copy) => this.#vehicleBody(moment, ([x, y]) => toScreen([x + copy, y]), scale, world));
    const vehicle = { now: bodies.flatMap(({ now }) => now), stages: bodies.flatMap(({ stages }) => stages) };
    const settling = this.#drawCities(ctx, copies, toScreen, scale, width, height, now, elapsed, vehicle, title);
    for (const copy of copies) this.#drawVehicle(ctx, moment, ([x, y]) => toScreen([x + copy, y]), scale, world);

    if (settling || easing || this.#ripples.length) this.redraw();
  }

  /** Part of the trip being replayed, or touching the city under the pointer. */
  #leads(route: RouteLine, { tripId }: Moment): boolean {
    if (this.#hover) return route.a.id === this.#hover || route.b.id === this.#hover;
    return tripId !== undefined && route.trips.has(tripId);
  }

  #drawRoute(ctx: CanvasRenderingContext2D, route: RouteLine, moment: Moment, at: (p: Point) => Point, scale: number, width: number, world: number): void {
    if (route.firstLeg > moment.index) return;
    let path = this.#paths.get(route.id)!;
    let share = 1;
    if (route.firstLeg === moment.index && moment.leg) {
      share = moment.travelled;
      if (moment.leg.from!.id !== route.a.id) path = reversed(path);
    }
    if (share <= 0) return;
    const total = path.lengths.at(-1)!;
    // While under way, the line ends beneath the back of the vehicle.
    const behind = share < 1 ? (TAIL[route.mode] ?? 0) * vehicleSize(scale, total * world) : 0;
    const front = share < 1 && route.mode === "train" ? trainFor(scale, total, world).nose(share) : total * share;
    const reach = Math.max(0, front - behind / world);
    let line: Point[] = [];
    for (let i = 0; i < path.points.length && path.lengths[i]! <= reach; i++) line.push(at(path.points[i]!));
    if (share < 1) {
      const tip = along(path, reach);
      line.push(at([tip.x, tip.y]));
    }
    if (line.every(([x]) => x < -40) || line.every(([x]) => x > width + 40)) return;
    // Dashes start from the same end whichever way it is drawn, so they do not jump on arrival.
    if (share === 1 && path !== this.#paths.get(route.id)) line.reverse();

    if (LINES[route.mode].wavy) line = wavy(line, scale);

    const trace = () => {
      ctx.beginPath();
      line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    const busy = 1 + Math.min(route.count - 1, 5) * 0.12;
    const w = scale * busy * this.#weights.get(route.id)!;
    ctx.setLineDash([]);
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = LINES[route.mode].casing * w;
    trace();
    lineStyle(ctx, route.mode, w);
    trace();
    ctx.setLineDash([]);
  }

  /** Points over the body of the vehicle, now and at stages along its whole leg. */
  #vehicleBody({ leg, travelled }: Moment, at: (p: Point) => Point, scale: number, world: number): { now: Point[]; stages: Point[][] } {
    if (!leg?.from || !leg.mode || travelled >= 1) return { now: [], stages: [] };
    let path = this.#paths.get(routeId(leg.from.id, leg.to.id, leg.mode))!;
    if (leg.from.id > leg.to.id) path = reversed(path);
    const total = path.lengths.at(-1)!;
    const size = vehicleSize(scale, total * world);
    const flip = path.points.at(-1)![0] < path.points[0]![0];
    const [halfLength, height] = leg.mode === "walk" ? [20, 76] : leg.mode === "bicycle" || leg.mode === "motorcycle" ? [38, 84] : [50, 52];
    const body = (share: number): Point[] => {
      if (leg.mode === "train") {
        const train = trainFor(scale, total, world);
        return trainCars(path, train, train.nose(share), world, at).flatMap(({ length, centre: [x, y], angle }) =>
          [-0.5, -0.25, 0, 0.25, 0.5].flatMap((along) =>
            [-16, 0, 16].map((across): Point => {
              const [px, py] = [along * length * train.s, across * train.s];
              return [x + px * Math.cos(angle) - py * Math.sin(angle), y + px * Math.sin(angle) + py * Math.cos(angle)];
            })));
      }
      const spot = along(path, total * share);
      const [x, y] = at([spot.x, spot.y]);
      const angle = tiltOf(leg.mode!, spot, flip);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const points: Point[] = [];
      for (let across = -1; across <= 1; across += 0.25) {
        for (let up = 0; up <= 1; up += 0.25) {
          const [px, py] = [across * halfLength * size, (leg.mode === "plane" ? 24 - up * 48 : -up * height) * size];
          points.push([x + (px * cos - py * sin) * (flip ? -1 : 1), y + px * sin + py * cos]);
        }
      }
      return points;
    };
    const stages = Array.from({ length: 13 }, (_, i) => body(i / 12));
    return { now: travelled > 0 ? body(travelled) : [], stages };
  }

  #drawVehicle(ctx: CanvasRenderingContext2D, { leg, travelled }: Moment, at: (p: Point) => Point, scale: number, world: number): void {
    if (!leg?.from || !leg.mode || travelled >= 1) return;
    const { mode } = leg;
    const [a, b] = leg.from.id < leg.to.id ? [leg.from, leg.to] : [leg.to, leg.from];
    let path = routePathCache(this.#paths, a, b, mode);
    if (leg.from !== a) path = reversed(path);
    const total = path.lengths.at(-1)!;
    const distance = total * travelled;
    const size = vehicleSize(scale, total * world);
    const rolled = distance * world;

    const flip = path.points.at(-1)![0] < path.points[0]![0];
    const place = (behind: number, tilt: number, draw: () => void) => {
      const spot = along(path, clamp(distance - behind / world, 0, total));
      const [x, y] = at([spot.x, spot.y]);
      const angle = tilt * tiltOf(mode, spot, flip);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(flip ? -1 : 1, 1);
      ctx.rotate(angle);
      draw();
      ctx.restore();
    };

    if (mode === "plane") {
      const height = Math.sin(Math.PI * travelled);
      place(0, 1, () => {
        const s = size * (0.8 + height * 0.5);
        ctx.save();
        ctx.translate(6 * size, (10 + 34 * height) * size);
        ctx.scale(s * 0.92, s * 0.55);
        ctx.globalAlpha = 0.32;
        drawPlaneShadow(ctx);
        ctx.restore();
        ctx.translate(0, -8 * height * size);
        ctx.scale(s, s);
        drawPlane(ctx);
      });
    } else if (mode === "train") {
      // The whole train is there from the first moment.
      const train = trainFor(scale, total, world);
      ctx.save();
      ctx.globalAlpha = clamp(Math.min(travelled, 1 - travelled) / 0.015, 0, 1);
      for (const { centre, angle, index } of trainCars(path, train, train.nose(travelled), world, at).reverse()) {
        ctx.save();
        ctx.translate(...centre);
        ctx.rotate(angle);
        ctx.scale(train.s, train.s);
        drawTrainCar(ctx, index, index === train.cars.length - 1);
        ctx.restore();
      }
      ctx.restore();
    } else {
      const s = size * 0.82;
      const dusty = mode === "car" || mode === "bus" || mode === "motorcycle";
      for (let puff = dusty ? 4 : 0; puff >= 1; puff--) {
        const age = puff / 5;
        if (rolled < (34 + puff * 13) * s) continue;
        place((34 + puff * 13) * s, 0, () => {
          ctx.globalAlpha = 0.55 * (1 - age);
          ctx.fillStyle = WHITE;
          ctx.beginPath();
          ctx.arc(0, (-5 - age * 9) * s, (3.5 + age * 8) * s, 0, 7);
          ctx.fill();
        });
      }
      place(0, 1, () => {
        ctx.scale(s, s);
        drawVehicle(ctx, mode, rolled / s);
      });
    }
  }

  /** Returns true while anything is still moving. */
  #drawCities(ctx: CanvasRenderingContext2D, copies: number[], toScreen: (p: Point) => Point, scale: number, width: number, height: number, now: number, elapsed: number, vehicle: { now: Point[]; stages: Point[][] }, title: DOMRect | undefined): boolean {
    let moving = false;
    const zoom = this.#map.getZoom();
    const moment = this.#moment!;
    const close = clamp((zoom - (COUNTRY_ZOOM - 0.6)) / 0.6, 0, 1);
    const boxes: Box[] = title ? [[title.left, title.top, title.right, title.bottom]] : [];
    const fits = (box: Box) =>
      boxes.every((other) => box[2] < other[0] || box[0] > other[2] || box[3] < other[1] || box[1] > other[3]);
    const small = width < 700;
    const passing = this.#passing(moment);

    const visible = [...this.#labels]
      .flatMap(([id, label]) => {
        const isMajor = id.startsWith("major:");
        // Cities yet to be reached stay quiet, and appear only once the trip is under way.
        const next = !label.lit && moment.leg?.to.id === id;
        if (!label.lit && !next && !isMajor) return [];
        if (isMajor && (close === 0 || (this.#focus && !id.startsWith(`major:${this.#focus}:`)))) return [];
        // The rest stay out of the way, once they have finished fading.
        if (isMajor && !this.#anchors.has(id) && !passing.has(id) && label.shown === 0) return [];
        const hits = copies.map((copy) => toScreen([label.point[0] + copy, label.point[1]])).filter(([x, y]) => x > -60 && x < width + 60 && y > -40 && y < height + 40);
        return hits.map((screen) => ({ id, label, screen, next, rank: label.rank + (passing.has(id) ? 200 : 0) + (id === this.#hover ? 1e4 : 0) + (next ? 5e3 : 0) + (moment.leg?.to.id === id ? 4e3 : 0) }));
      })
      .sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));

    // Out at world scale there is room to name only the ends of the journey, or one city per country.
    const named = new Set<string>();
    if (close < 0.5) {
      const homes = new Set<string>();
      for (const { place } of [...(this.#timeline?.places.values() ?? [])].sort((a, b) => b.visits - a.visits)) {
        if (!place.countryCode || homes.has(place.countryCode)) continue;
        homes.add(place.countryCode);
        if (!moment.leg) named.add(place.id);
      }
      if (moment.leg) named.add(moment.leg.to.id).add(moment.leg.from?.id ?? moment.leg.to.id);
    }

    const r = 10 * clamp(scale, 0.3, 1.1) * (small ? 0.75 : 1);
    // Every bold dot is an obstacle, so that no name covers a city.
    const cities = visible.filter(({ label, next }) => label.lit || next).map(({ id, screen: [x, y] }) => ({ id, x, y }));
    for (const { x, y } of cities) boxes.push([x - r, y - r, x + r, y + r]);
    const gapTo = (box: Box, x: number, y: number) => Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - y, 0, y - box[3]));

    // Names prefer the side with the fewest routes under them. All routes count, travelled or not, so names hold still during playback.
    const trails: Point[][] = [];
    for (const copy of copies) {
      for (const path of this.#paths.values()) {
        const seen = path.points.map(([px, py]) => toScreen([px + copy, py])).filter(([px, py]) => px > 0 && px < width && py > 0 && py < height);
        if (seen.length) trails.push(seen);
      }
    }
    const inside = ([left, top, right, bottom]: Box) => ([px, py]: Point) => px > left && px < right && py > top && py < bottom;
    const crossed = (box: Box) => trails.reduce((lines, points) => lines + Number(points.some(inside(box))), 0);

    /** For how much of the current leg the vehicle would hide this spot. */
    const covered = (box: Box) => vehicle.stages.reduce((stages, points) => stages + Number(points.some(inside(box))), 0);

    const onTrip = new Set<string>();
    if (moment.tripId) {
      for (const route of this.#timeline!.routes) if (route.trips.has(moment.tripId)) onTrip.add(route.a.id).add(route.b.id);
    }

    ctx.textBaseline = "middle";
    for (const { id, label, screen: [x, y], next } of visible) {
      const age = label.lit ? now - (this.#litAt.get(id) ?? -Infinity) : 0;
      const pop = label.lit ? expoOut(clamp(age / 520, 0, 1)) : 0;
      if (label.lit && age < 1100) moving = true;

      if (label.lit) {
        if (age < 1000) {
          const spread = expoOut(age / 1000);
          for (const [reach, thickness] of [[58, 7], [34, 5]] as const) {
            ctx.globalAlpha = 1 - spread;
            ctx.strokeStyle = YELLOW;
            ctx.lineWidth = thickness * (1 - spread) + 0.5;
            ctx.beginPath();
            ctx.arc(x, y, r + reach * spread, 0, 7);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        dot(ctx, x, y, r * (1 + 0.55 * Math.sin(Math.PI * Math.min(age / 420, 1))), YELLOW);
      } else if (next) dot(ctx, x, y, r * 0.75, LAND, WHITE);
      else {
        ctx.globalAlpha = close * (0.55 + 0.45 * label.lead) * label.shown;
        ctx.fillStyle = WHITE;
        ctx.beginPath();
        ctx.arc(x, y, 2.5 + label.lead, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const strong = label.lit || next;
      const target = next || id === this.#hover || onTrip.has(id) || passing.has(id) ? 1 : 0;
      label.lead += (target - label.lead) * (this.reducedMotion ? 1 : 1 - Math.exp(-elapsed / 130));
      if (Math.abs(target - label.lead) > 0.01) moving = true;
      else label.lead = target;
      const [quiet, loud] = small ? [15, 18] : [clamp(11 + scale * 9, 16, 21), clamp(15 + scale * 10, 17, 26)];
      const size = strong ? quiet + (loud - quiet) * label.lead : (small ? 11 : 13) + 2 * label.lead;
      ctx.font = `${strong ? 800 : 600} ${size}px ${FONT}`;
      const w = ctx.measureText(label.text).width;
      const gap = strong ? r + (small ? 5 : 7) : 8;
      const spot = (tx: number, ty: number): Slot => ({ box: [tx - 3, ty - size * 0.55, tx + w + 3, ty + size * 0.55], tx, ty });
      const slots = [
        spot(x + gap, y), spot(x - gap - w, y), spot(x - w / 2, y - gap - size * 0.55), spot(x - w / 2, y + gap + size * 0.6),
        spot(x + gap * 0.6, y - gap * 0.6 - size * 0.4), spot(x + gap * 0.6, y + gap * 0.6 + size * 0.45),
        spot(x - gap * 0.6 - w, y - gap * 0.6 - size * 0.4), spot(x - gap * 0.6 - w, y + gap * 0.6 + size * 0.45),
      ];
      const near = slots.length;
      // With no room beside its city, a name moves further off on a short leader line.
      if (strong) {
        for (const reach of [30, 48, 70, 96]) {
          for (let turn = 0; turn < 12; turn++) {
            const [cx, cy] = [x + Math.cos((turn * Math.PI) / 6) * reach, y + Math.sin((turn * Math.PI) / 6) * reach];
            const lean = Math.cos((turn * Math.PI) / 6);
            slots.push(spot(cx - w / 2 + (lean * w) / 2, cy));
          }
        }
      }
      let side: number | undefined;
      let least = Infinity;
      const wanted = strong || this.#anchors.has(id) || passing.has(id);
      const allowed = wanted && (close >= 0.5 || !strong || named.has(id) || id === this.#hover) && (strong || fits([x - 4, y - 4, x + 4, y + 4]));
      if (allowed) {
        slots.forEach(({ box }, i) => {
          const base = i < near ? i * 0.7 : 20 + (i - near) * 0.4;
          if (base >= least || box[0] <= 4 || box[2] >= width - 4 || !fits(box)) return;
          // A name must not look as if it belongs to a neighbour.
          const own = gapTo(box, x, y);
          const confusing = strong && cities.some((city) => city.id !== id && gapTo(box, city.x, city.y) < own + 3);
          // A small lead for the current side stops names hopping about while zooming.
          const cost = base + crossed(box) * 3 + (confusing ? 14 : 0) + (strong ? covered(box) * 3 : 0) - (i === label.side && label.shown > 0 ? 2.5 : 0);
          if (cost < least) [least, side] = [cost, i];
        });
      }
      // A name still under the vehicle leaves completely until it has passed, but never the two ends of the journey.
      const isEnd = id === moment.leg?.from?.id || id === moment.leg?.to.id;
      const under = side !== undefined && !isEnd && vehicle.now.some(inside(slots[side]!.box));
      const room = side === undefined ? (id === this.#hover ? 1 : 0) : under ? 0 : 1;
      if (side !== undefined) {
        label.side = side;
        boxes.push(slots[side]!.box);
        if (!strong) boxes.push([x - 4, y - 4, x + 4, y + 4]);
      }
      label.shown += (room - label.shown) * (this.reducedMotion ? 1 : 1 - Math.exp(-elapsed / (strong ? 70 : 240)));
      if (Math.abs(room - label.shown) > 0.02) moving = true;
      else label.shown = room;
      if (label.shown < 0.02) continue;

      const { box, tx: goalX, ty: goalY } = slots[label.side] ?? slots[0]!;
      const goal: Point = [goalX + w / 2 - x, goalY - y];
      const offset = (label.offset ??= goal);
      const slide = this.reducedMotion || label.shown < 0.1 ? 1 : 1 - Math.exp(-elapsed / 90);
      offset[0] += (goal[0] - offset[0]) * slide;
      offset[1] += (goal[1] - offset[1]) * slide;
      if (Math.hypot(goal[0] - offset[0], goal[1] - offset[1]) > 0.3) moving = true;
      const [tx, ty] = [x + offset[0] - w / 2, y + offset[1]];
      if (label.side >= near) {
        const [lx, ly] = [clamp(x, box[0], box[2]), clamp(y, box[1], box[3])];
        ctx.globalAlpha = label.shown;
        for (const [colour, thickness] of [[INK, 5], [WHITE, 1.75]] as const) {
          ctx.strokeStyle = colour;
          ctx.lineWidth = thickness;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(lx, ly);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        dot(ctx, x, y, r, label.lit ? YELLOW : LAND, label.lit ? INK : WHITE);
      }
      ctx.save();
      ctx.globalAlpha = label.shown * (strong ? 1 : close * (0.6 + 0.4 * label.lead));
      ctx.translate(tx + w / 2, ty);
      if (label.lit) ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
      ctx.lineJoin = "round";
      ctx.strokeStyle = INK;
      ctx.lineWidth = strong ? size * 0.23 : 3.5;
      ctx.strokeText(label.text, -w / 2, 0);
      ctx.fillStyle = WHITE;
      ctx.fillText(label.text, -w / 2, 0);
      ctx.restore();
    }
    return moving;
  }

  #cityAt(px: number, py: number): string | undefined {
    const { toScreen, world } = this.#projector();
    let best: string | undefined;
    let nearest = 18;
    for (const [id, label] of this.#labels) {
      if (!label.lit) continue;
      const [x, y] = toScreen(label.point);
      const distance = Math.hypot((((x - px) % world) + world * 1.5) % world - world / 2, y - py);
      if (distance < nearest) [best, nearest] = [id, distance];
    }
    return best;
  }

  #setHover(id: string | undefined): void {
    if (id === this.#hover) return;
    this.#hover = id;
    this.redraw();
  }
}

function lineStyle(ctx: CanvasRenderingContext2D, mode: Mode, w: number): void {
  const { colour, width, dash, cap } = LINES[mode];
  ctx.lineCap = cap;
  ctx.lineWidth = width * w;
  ctx.strokeStyle = colour;
  // Gaps close up more slowly than widths, so faint lines keep their pattern.
  ctx.setLineDash(dash.map((n) => n * Math.sqrt(w)));
}

/** Turns a route into gentle waves, a few pixels high, flat at both ends. */
function wavy(line: Point[], scale: number): Point[] {
  const [height, length, step] = [4.5 * scale, 26 * scale, 2.5];
  const result: Point[] = [];
  let travelled = 0;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
    const span = Math.hypot(bx - ax, by - ay);
    if (!span) continue;
    const pieces = Math.ceil(span / step);
    for (let piece = 0; piece < pieces; piece++) {
      const along = (span * piece) / pieces;
      const lift = Math.sin(((travelled + along) / length) * Math.PI * 2) * height;
      result.push([ax + ((bx - ax) * along) / span - ((by - ay) / span) * lift, ay + ((by - ay) * along) / span + ((bx - ax) / span) * lift]);
    }
    travelled += span;
  }
  if (line.length) result.push(line.at(-1)!);
  return result;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring = INK): void {
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.22, 0, 7);
  ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.8, 0, 7);
  ctx.fill();
}

function routePathCache(paths: Map<string, Path>, a: Place, b: Place, mode: Mode): Path {
  const id = `${a.id}|${b.id}|${mode}`;
  let path = paths.get(id);
  if (!path) paths.set(id, (path = routePath({ a, b, mode })));
  return path;
}

/** Centre of a shape's bounding box, in Mercator. Good enough to order a ripple. */
function middle(shape: Polygon | MultiPolygon): Point {
  const box = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
  const rings = shape.type === "Polygon" ? [shape.coordinates[0]!] : shape.coordinates.map((polygon) => polygon[0]!);
  for (const ring of rings) {
    for (const [x, y] of ring as [number, number][]) {
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
  }
  return mercator((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
}

