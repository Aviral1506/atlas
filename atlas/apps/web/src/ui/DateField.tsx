import { isPartialDate, type PartialDate } from "@atlas/data";
import { useState } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
type Parts = { day: string; month: string; year: string };

const split = (date?: PartialDate): Parts => {
  const [year = "", month = "", day = ""] = date?.split("-") ?? [];
  return { year, month, day: day.replace(/^0/, "") };
};

/** Blank is fine. Otherwise a year, a month and year, or a full date. */
function read({ day, month, year }: Parts): { date?: PartialDate; error?: string } {
  if (!day && !month && !year) return {};
  if (!/^\d{4}$/.test(year)) return { error: "Add a four-digit year, or clear the date." };
  if (day && !month) return { error: "Add the month too, or clear the day." };
  const date = [year, month, day && day.padStart(2, "0")].filter(Boolean).join("-");
  return isPartialDate(date) ? { date } : { error: "That day does not exist." };
}

export function DateField({ label, value, onChange }: { label: string; value?: PartialDate; onChange: (date: PartialDate | undefined, valid: boolean) => void }) {
  const [parts, setParts] = useState(() => split(value));
  const [touched, setTouched] = useState(false);
  const { error } = read(parts);
  const set = (change: Partial<Parts>) => {
    const next = { ...parts, ...change };
    setParts(next);
    const result = read(next);
    onChange(result.date, !result.error);
  };
  return (
    <fieldset className="date-field" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setTouched(true); }}>
      <legend className="unseen">{label}, optional</legend>
      <input aria-label="Day" inputMode="numeric" maxLength={2} placeholder="Day" value={parts.day} onChange={(e) => set({ day: e.target.value.replace(/\D/g, "") })} />
      <select aria-label="Month" value={parts.month} onChange={(e) => set({ month: e.target.value })}>
        <option value="">Month</option>
        {MONTHS.map((name, i) => <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>)}
      </select>
      <input aria-label="Year" inputMode="numeric" maxLength={4} placeholder="Year" value={parts.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, "") })} />
      {touched && error && <p className="problem" role="alert">{error}</p>}
    </fieldset>
  );
}
