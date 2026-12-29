import { comparePartialDates, openTrip, stats, type AtlasData, type Mode } from "@atlas/data";
import { formatDate, type Timeline } from "../playback.ts";
import { PlayIcon } from "./icons.tsx";
import { RouteSample, Toy } from "./journey.tsx";
import { byMode } from "./modes.ts";

interface Props {
  data: AtlasData;
  timeline: Timeline;
  /** Name of the trip just deleted, which can still be brought back. */
  deleted?: string;
  onPlay: (tripId: string) => void;
  onEdit: (tripId: string) => void;
  onDelete: (tripId: string) => void;
  /** Who made the state maps on show. */
  credits: string[];
  /** Countries whose state map should be there but failed. */
  withoutStates: string[];
  onUndo: () => void;
}

export function TripsPanel({ data, timeline, deleted, credits, withoutStates, onPlay, onEdit, onDelete, onUndo }: Props) {
  const trips = data.trips
    .map((trip) => ({ trip, legs: timeline.legs.filter((leg) => leg.step.tripId === trip.id) }))
    .sort((a, b) => {
      const [x, y] = [a.legs[0]?.step.date, b.legs[0]?.step.date];
      return x && y ? comparePartialDates(y, x) : Number(!x) - Number(!y);
    });
  const { cities, countries } = stats(data);
  // Each trip shows its least usual way of travelling, so that the list is not all trains and planes.
  const uses = new Map<Mode, number>();
  for (const { mode } of timeline.legs) if (mode) uses.set(mode, (uses.get(mode) ?? 0) + 1);
  const favourite = (modes: Mode[]): Mode => modes.toSorted((a, b) => uses.get(a)! - uses.get(b)!)[0] ?? "unknown";

  return (
    <>
      {deleted && <p className="panel-undo" role="status">Deleted “{deleted}”. <button type="button" onClick={onUndo}>Undo</button></p>}
      {trips.length === 0 ? (
        <p className="panel-note">Your trips will be listed here.</p>
      ) : (
        <p className="panel-note">
          {cities} {cities === 1 ? "city" : "cities"} in {countries.length} {countries.length === 1 ? "country" : "countries"}
        </p>
      )}
      <ul className="trips">
        {trips.map(({ trip, legs }) => {
          const start = legs[0]?.from;
          return (
            <li key={trip.id}>
              <h3><button type="button" onClick={() => onPlay(trip.id)}><span className="unseen">Replay </span>{trip.name}</button></h3>
              <p className="trip-date"><PlayIcon /> {formatDate(legs[0]?.step.date)}</p>
              <Toy mode={favourite(legs.flatMap((leg) => leg.mode ?? []))} />
              <p className="trip-route">
                {start && <span className="trip-stop">{start.name}</span>}
                {legs.map((leg) => (
                  <span key={leg.step.id} className="trip-stop">
                    {leg.mode && <><RouteSample mode={leg.mode} /><span className="unseen"> {byMode(leg.mode)} to </span></>}
                    {leg.to.name}
                  </span>
                ))}
              </p>
              {openTrip(data, trip.id)
                ? <button className="trip-edit" type="button" aria-label={`Edit ${trip.name}`} onClick={() => onEdit(trip.id)}>Edit</button>
                : <button className="trip-edit" type="button" aria-label={`Delete ${trip.name}`} onClick={() => onDelete(trip.id)}>Delete</button>}
            </li>
          );
        })}
      </ul>
      <footer className="panel-footer">
        <p>
          Map: Natural Earth. Cities: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> (CC BY 4.0).
          {credits.length > 0 && <>States: <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">geoBoundaries</a>, from {credits.join(" and ")}.</>}
          {withoutStates.length > 0 && <> The state map did not load for {withoutStates.join(" and ")}, so it shows in one colour. Reload to try again.</>}
        </p>
      </footer>
    </>
  );
}
