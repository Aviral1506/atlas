import {
  createFileStore, createHistory, createIndexedDbStore, deleteTrip, openTrip, saveTrip,
  type AtlasData, type Place, type TripDraft,
} from "@atlas/data";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AtlasMap, type Insets } from "./map/AtlasMap.ts";
import { failedStates, loadStates, statesOf } from "./map/states.ts";
import { localFile } from "./travels.ts";
import { afterReading, type Trouble } from "./trouble.ts";
import { buildTimeline, momentAt, recapTitle, today, type Leg } from "./playback.ts";
import { Player } from "./player.ts";
import { BigDate } from "./ui/BigDate.tsx";
import { CloseIcon, PlusIcon } from "./ui/icons.tsx";
import { Mistakes, Toast } from "./ui/Problem.tsx";
import { TimelineBar } from "./ui/TimelineBar.tsx";
import { TripEditor } from "./ui/TripEditor.tsx";
import { TripsPanel } from "./ui/TripsPanel.tsx";

/** The file can be read before the page is ready to show what is wrong with it. */
const file = { trouble: undefined as Trouble | undefined, onTrouble: (() => {}) as (trouble?: Trouble) => void };
const live = createIndexedDbStore();
// On your own computer the JSON file is the source of truth. A published site has only the browser's copy.
const store = import.meta.env.DEV ? createFileStore(live, localFile, {
  onProblem: (lines) => {
    file.trouble = lines && { title: "Your travels file needs a fix", lines, hint: "The map shows your last good trips. Nothing is saved over the file.", file: true };
    file.onTrouble(file.trouble);
  },
}) : live;
const history = createHistory(store);
const player = new Player();
if (import.meta.env.DEV) Object.assign(window, { atlasPlayer: player });

type Panel = { type: "trips" } | { type: "edit"; draft?: TripDraft };
/** "follow" keeps to the traveller's country, "world" stays zoomed out, "free" is wherever the user left it. */
type View = "follow" | "world" | "free";
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
// The vehicle on the map already shows how.
const caption = ({ from, to }: Leg) => (from ? `${from.name} to ${to.name}` : to.name);

function insetsFor(panelOpen: boolean): Insets {
  if (innerWidth < 760) return { top: 204, right: 14, bottom: 116, left: 14 };
  const left = innerWidth < 1100 ? 40 : Math.min(innerWidth * 0.2, 320);
  return { top: 32, right: panelOpen ? 428 : 48, bottom: 112, left };
}

export function App() {
  const mapBox = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<AtlasMap>();
  const [data, setData] = useState<AtlasData>();
  const [failure, setFailure] = useState<Trouble>();
  /** What the toast says. */
  const [trouble, setTrouble] = useState<Trouble>();
  /** What is wrong with the file right now, whether or not the toast is still up. */
  const [fileTrouble, setFileTrouble] = useState<Trouble>();
  const clearTrouble = useCallback(() => setTrouble(undefined), []);
  const [panel, setPanel] = useState<Panel>();
  const [view, setView] = useState<View>("follow");
  const [deleted, setDeleted] = useState<string>();
  const [picking, setPicking] = useState<{ name: string; done: (place?: Place) => void }>();
  const [now, setNow] = useState(today);
  const replayAfterSave = useRef<string>(undefined);

  const timeline = useMemo(() => (data ? buildTimeline(data) : undefined), [data]);
  const playing = useSyncExternalStore(player.subscribe, () => player.playing);
  const resting = useSyncExternalStore(player.subscribe, () => player.resting);
  const legIndex = useSyncExternalStore(player.subscribe, () => Math.floor(player.position));
  const leg = resting ? undefined : timeline?.legs[legIndex];

  useEffect(() => {
    let current = true;
    file.onTrouble = (next) => {
      setFileTrouble(next);
      setTrouble((shown) => afterReading(shown, next));
    };
    file.onTrouble(file.trouble);
    let asked = 0;
    const read = async () => {
      const turn = ++asked;
      try {
        const next = await store.getSnapshot();
        // Loaded first, so that a country never flashes up without its states.
        await loadStates(new Set(next.places.flatMap(({ countryCode }) => countryCode ?? [])));
        if (current && turn === asked) setData(next);
      } catch (error) {
        setFailure({ title: "Your trips could not be opened", lines: [reason(error)], hint: "This browser may be blocking storage, as private windows can." });
      }
    };
    void read();
    const stop = store.subscribe(() => void read());
    return () => {
      current = false;
      stop();
    };
  }, []);

  useEffect(() => {
    let live = true;
    let made: AtlasMap | undefined;
    AtlasMap.create(mapBox.current!).then(
      (created) => {
        if (!live) return created.destroy();
        made = created;
        created.titleBox = () => {
          const [name, date] = [".recap-title", ".big-date h1"].map((part) => document.querySelector(part)?.getBoundingClientRect());
          const top = name?.top ?? date!.top;
          return new DOMRect(date!.left, top, Math.max(date!.width, name?.width ?? 0), date!.bottom - top);
        };
        created.onMoved = () => setView("free");
        setMap(created);
      },
      (error: unknown) => { if (live) setFailure({ title: "The map could not be loaded", lines: [reason(error)], hint: "Reload the page to try again." }); },
    );
    return () => {
      live = false;
      made?.destroy();
    };
  }, []);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      player.still = query.matches;
      if (map) map.reducedMotion = query.matches;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [map]);

  useEffect(() => {
    const timer = setInterval(() => setNow(today()), 20_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (panel?.type !== "trips") setDeleted(undefined);
  }, [panel]);

  const playTrip = useCallback((tripId: string) => {
    if (!timeline) return;
    const first = timeline.legs.findIndex((l) => l.step.tripId === tripId);
    if (first < 0) return;
    setView("follow");
    player.play(first, timeline.legs.findLastIndex((l) => l.step.tripId === tripId) + 1);
  }, [timeline]);

  // The map must know a timeline before the player starts moving through it.
  useEffect(() => {
    if (!map || !timeline) return;
    map.setTimeline(timeline);
    player.load(timeline);
    if (replayAfterSave.current) {
      playTrip(replayAfterSave.current);
      replayAfterSave.current = undefined;
    }
  }, [map, timeline, playTrip]);

  // Position to picture, every frame, without going through React.
  const panelOpen = Boolean(panel) && !picking;
  useEffect(() => {
    if (!map || !timeline) return;
    const draw = () => {
      const moment = momentAt(timeline, player.position);
      map.show(moment, player.position, player.playing);
      const insets = insetsFor(panelOpen);
      const pace = Math.max(1, player.speed * 0.8);
      if (view === "follow") map.frame(moment.shot, insets, 1500 / pace);
      else if (view === "world") map.frame({ key: "world", type: "world", places: [] }, insets, 1200);
      else map.release();
    };
    draw();
    addEventListener("resize", draw);
    const stop = player.subscribe(draw);
    return () => {
      removeEventListener("resize", draw);
      stop();
    };
  }, [map, timeline, view, panelOpen]);

  useEffect(() => {
    if (!map) return;
    map.onCountryClick = () => setView("follow");
    map.setPicking(Boolean(picking));
    map.onPick = picking && (({ lat, lng, countryCode }) => picking.done({ id: `custom:${crypto.randomUUID()}`, name: picking.name, lat, lng, countryCode }));
  }, [map, picking]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (picking) picking.done();
        else setPanel(undefined);
      }
      const typing = (event.target as HTMLElement).closest("input, select, button, a, textarea");
      if (event.key === " " && !typing) {
        event.preventDefault();
        if (player.playing) player.pause();
        else player.play();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [picking]);

  const save = async (draft: TripDraft) => {
    const changes = saveTrip(await store.getSnapshot(), draft);
    const trip = changes.find((change) => "entity" in change && change.entity === "trips");
    const id = draft.id ?? (trip && "value" in trip ? trip.value.id : undefined);
    replayAfterSave.current = id;
    const changed = await history.apply(changes);
    // Nothing was different, so no new timeline is on its way to start the replay.
    if (!changed && id) {
      replayAfterSave.current = undefined;
      playTrip(id);
    }
    setPanel(undefined);
  };

  const remove = async (id: string) => {
    if (!data) return;
    try {
      await history.apply(deleteTrip(data, id));
    } catch (error) {
      return setTrouble({ title: "The trip was not deleted", lines: [reason(error)] });
    }
    setDeleted(data.trips.find((trip) => trip.id === id)!.name);
    setPanel({ type: "trips" });
  };

  /** Still broken? Then say so again when it matters. */
  const remind = () => {
    if (fileTrouble) setTrouble({ ...fileTrouble });
  };

  const startEditing = (draft?: TripDraft) => {
    remind();
    player.pause();
    setPanel({ type: "edit", draft });
  };

  const title = recapTitle(data?.owner[0]?.name);
  useEffect(() => {
    document.title = title ?? "Atlas";
  }, [title]);

  const empty = data && timeline?.legs.length === 0;
  /** With nothing on the map to keep, the page itself explains, and stays until it is sorted out. */
  const blocked = failure ?? (empty ? fileTrouble : undefined);
  const homeCode = (() => {
    const shot = timeline && momentAt(timeline, legIndex).shot;
    return shot?.type === "country" ? shot.code : undefined;
  })();

  return (
    <main data-panel={panelOpen || undefined} data-picking={picking ? "" : undefined}>
      <div className="map" ref={mapBox} />
      <BigDate title={title} date={leg ? leg.step.date : `${now.slice(0, 4)}-01`} caption={leg && caption(leg)} />

      <nav aria-label="Atlas">
        <button className="button primary" type="button" onClick={() => startEditing()}><PlusIcon /> Add trip</button>
        <button className="button" type="button" aria-expanded={panel?.type === "trips"} onClick={() => { remind(); setPanel(panel?.type === "trips" ? undefined : { type: "trips" }); }}>Trips</button>
        <button className="button" type="button" onClick={() => setView(view === "follow" ? "world" : "follow")}>
          {view === "follow" ? "World map" : `Back to ${homeCode && map ? map.countryName(homeCode) : "my travels"}`}
        </button>
      </nav>

      {timeline && !empty && <TimelineBar timeline={timeline} player={player} playing={playing} onUse={() => { if (view === "free") setView("follow"); }} />}

      {blocked && !panel ? (
        <section className="welcome" role="alert">
          <h2>{blocked.title}</h2>
          <div className="welcome-text"><Mistakes {...blocked} hint={blocked.file ? "Your trips appear here as soon as it is fixed." : blocked.hint} /></div>
          {!blocked.file && <button className="button primary" type="button" onClick={() => location.reload()}>Reload the page</button>}
        </section>
      ) : empty && !panel && (
        <section className="welcome">
          <h2>Where have you been?</h2>
          <p>Add a trip and watch it draw itself across the map.</p>
          <button className="button primary" type="button" onClick={() => startEditing()}>Add your first trip</button>
        </section>
      )}

      {panel && (
        <aside className="panel" hidden={Boolean(picking)} aria-label={panel.type === "trips" ? "Trips" : "Trip"}>
          <div className="panel-top">
            <h2>{panel.type === "trips" ? "Trips" : panel.draft ? "Edit trip" : "Add a trip"}</h2>
            <button className="icon-button" type="button" aria-label="Close" onClick={() => setPanel(undefined)}><CloseIcon /></button>
          </div>
          {panel.type === "trips" && data && timeline ? (
            <TripsPanel
              data={data} timeline={timeline} deleted={deleted} credits={[...statesOf(timeline.countries.keys()).values()].map(({ credit }) => credit)} withoutStates={[...timeline.countries.keys()].filter((code) => failedStates().has(code)).map((code) => map?.countryName(code) ?? code)}
              onPlay={(id) => { if (innerWidth < 760) setPanel(undefined); playTrip(id); }}
              onEdit={(id) => startEditing(openTrip(data, id))}
              onDelete={(id) => void remove(id)}
              onUndo={() => { setDeleted(undefined); history.undo().catch((error: unknown) => setTrouble({ title: "The trip could not be brought back", lines: [reason(error)] })); }}
            />
          ) : panel.type === "edit" && (
            <TripEditor
              key={panel.draft?.id ?? "new"} draft={panel.draft} onSave={save} onCancel={() => setPanel(undefined)}
              onDelete={panel.draft?.id && data ? () => void remove(panel.draft!.id!) : undefined}
              pickOnMap={(name) => new Promise((resolve) => setPicking({ name, done: (place) => { setPicking(undefined); resolve(place); } }))}
            />
          )}
        </aside>
      )}

      {picking && (
        <div className="banner" role="status">
          <p>Click where <strong>{picking.name}</strong> is on the map.</p>
          <button className="button" type="button" onClick={() => picking.done()}>Cancel</button>
        </div>
      )}

      {trouble && !(trouble.file && empty) && <Toast trouble={trouble} onGone={clearTrouble} />}
    </main>
  );
}
