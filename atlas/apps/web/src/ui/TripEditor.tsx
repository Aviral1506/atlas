import { defaultTripName, draftProblems, MODES, PRIMARY_MODES, type Mode, type PartialDate, type Place, type TripDraft } from "@atlas/data";
import { useRef, useState, type FormEvent } from "react";
import { CityField } from "./CityField.tsx";
import { DateField } from "./DateField.tsx";
import { CloseIcon, ModeIcon, MoreIcon, PlusIcon } from "./icons.tsx";
import { RouteSample } from "./journey.tsx";
import { MODE_NAMES } from "./modes.ts";

interface Row {
  key: number;
  place?: Place;
  mode?: Mode;
  date?: PartialDate;
  dateValid: boolean;
}

const OTHER_MODES = MODES.filter((mode) => !(PRIMARY_MODES as readonly Mode[]).includes(mode));
let nextKey = 0;
const blank = (): Row => ({ key: nextKey++, dateValid: true });

interface Props {
  draft?: TripDraft;
  onSave: (draft: TripDraft) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
  pickOnMap: (name: string) => Promise<Place | undefined>;
}

export function TripEditor({ draft, onSave, onCancel, onDelete, pickOnMap }: Props) {
  const [name, setName] = useState(draft?.name ?? "");
  const [rows, setRows] = useState<Row[]>(() => draft?.stops.map((stop) => ({ ...blank(), ...stop })) ?? [blank(), blank()]);
  const [problems, setProblems] = useState<{ key?: number; field: "place" | "mode" | "date" | "form"; message: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(-1);
  const form = useRef<HTMLFormElement>(null);

  const change = (key: number, patch: Partial<Row>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setProblems((current) => current.filter((problem) => problem.key !== key));
  };
  const filled = rows.filter((row) => row.place);

  async function submit(event: FormEvent) {
    event.preventDefault();
    // A spare empty stop is not a mistake, unless something else was entered for it.
    const used = rows.filter((row, i) => row.place || row.mode || row.date || (i === 0 && rows.length === 1));
    const found: typeof problems = used.filter((row) => !row.place).map((row) => ({ key: row.key, field: "place", message: "Pick a city from the list." }));
    if (used.length === 0) found.push({ key: rows[0]!.key, field: "place", message: "Add at least one city." });
    for (const row of used) if (!row.dateValid) found.push({ key: row.key, field: "date", message: "Fix this date, or clear it." });
    const next: TripDraft = { id: draft?.id, name, stops: used.filter((row) => row.place).map(({ place, mode, date }) => ({ place: place!, mode, date })) };
    if (found.length === 0) found.push(...draftProblems(next).map(({ stop, field, message }) => ({ key: used[stop]!.key, field, message })));
    setProblems(found);
    if (found.length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[data-problem] input, [data-problem] select")?.focus());
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
    } catch (error) {
      setProblems([{ field: "form", message: `The trip was not saved. ${error instanceof Error ? error.message : "Please try again."}` }]);
      setSaving(false);
    }
  }

  const problemFor = (key: number, field: string) => problems.find((problem) => problem.key === key && problem.field === field)?.message;

  return (
    <form className="editor" ref={form} onSubmit={submit} noValidate>
      <p className="editor-note">Dates are optional. A year on its own is fine.</p>
      <ol className="stops">
        {rows.map((row, i) => {
          const errors = { place: problemFor(row.key, "place"), mode: problemFor(row.key, "mode"), date: problemFor(row.key, "date") };
          const other = row.mode && OTHER_MODES.includes(row.mode) ? row.mode : undefined;
          const onward = rows[i + 1];
          return (
            <li key={row.key} className={i > 0 ? "stop" : "stop stop-first"}>
              {onward && <RouteSample vertical mode={onward.mode} />}
              <div className="stop-city" data-problem={errors.place ? "" : undefined}>
                <CityField
                  label={i === 0 ? "Start" : "Then to"} value={row.place} autoFocus={(i === 0 && !draft) || row.key === added}
                  countryBefore={rows[i - 1]?.place?.countryCode}
                  onChange={(place) => change(row.key, { place })}
                  onPlaceOnMap={async (wanted) => {
                    const place = await pickOnMap(wanted);
                    if (place) change(row.key, { place });
                  }}
                />
                {rows.length > 1 && (
                  <button className="icon-button" type="button" aria-label={`Remove ${row.place?.name ?? "this stop"}`} onClick={() => setRows(rows.filter((other) => other !== row))}>
                    <CloseIcon />
                  </button>
                )}
                {errors.place && <p className="problem" role="alert">{errors.place}</p>}
              </div>
              {i > 0 && (
                <fieldset className="mode-field" data-problem={errors.mode ? "" : undefined}>
                  <legend className="unseen">How did you get to {row.place?.name ?? "this stop"}?</legend>
                  <div className="mode-choices">
                    {PRIMARY_MODES.map((mode) => (
                      <label key={mode}>
                        <input type="radio" name={`mode-${row.key}`} checked={row.mode === mode} onChange={() => change(row.key, { mode })} />
                        <ModeIcon mode={mode} /> {MODE_NAMES[mode]}
                      </label>
                    ))}
                    <label data-chosen={other ? "" : undefined}>
                      <select aria-label="Another way" value={other ?? ""} onChange={(event) => change(row.key, { mode: (event.target.value || undefined) as Mode | undefined })}>
                        <option value="">More</option>
                        {OTHER_MODES.map((mode) => <option key={mode} value={mode}>{MODE_NAMES[mode]}</option>)}
                      </select>
                      {other ? <ModeIcon mode={other} /> : <MoreIcon />} {other ? MODE_NAMES[other] : "More"}
                    </label>
                  </div>
                  {errors.mode && <p className="problem" role="alert">{errors.mode}</p>}
                </fieldset>
              )}
              {(i > 0 || rows.length === 1) && (
                <div data-problem={errors.date ? "" : undefined}>
                  <DateField label="When" value={row.date} onChange={(date, dateValid) => change(row.key, { date, dateValid })} />
                  {errors.date && <p className="problem" role="alert">{errors.date}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button className="add-stop" type="button" onClick={() => { const row = blank(); setAdded(row.key); setRows([...rows, row]); }}>
        <PlusIcon /> Add a stop
      </button>
      <label className="trip-name">
        Trip name <span>optional</span>
        <input type="text" value={name} placeholder={filled.length ? defaultTripName(filled.map((row) => ({ place: row.place! }))) : ""} onChange={(event) => setName(event.target.value)} />
      </label>
      {onDelete && <button className="delete" type="button" onClick={onDelete}>Delete this trip</button>}
      <footer>
        {problems.filter((problem) => problem.field === "form").map(({ message }) => <p key={message} className="problem" role="alert">{message}</p>)}
        <button className="button primary" type="submit" disabled={saving}>{draft ? "Save changes" : "Save trip"}</button>
        <button className="button" type="button" onClick={onCancel}>Cancel</button>
      </footer>
    </form>
  );
}
