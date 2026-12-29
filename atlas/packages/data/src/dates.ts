/** "2015", "2015-04" or "2015-04-03": a local calendar date that may be vague. */
export type PartialDate = string;

const PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function isPartialDate(value: string): boolean {
  const match = PATTERN.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  if (month === undefined) return true;
  if (+month < 1 || +month > 12) return false;
  return day === undefined || (+day >= 1 && +day <= daysInMonth(+year!, +month));
}

/** First full day the date could mean. Full days compare correctly as strings. */
export function earliestDay(date: PartialDate): string {
  if (date.length === 4) return `${date}-01-01`;
  return date.length === 7 ? `${date}-01` : date;
}

/** Last full day the date could mean. */
export function latestDay(date: PartialDate): string {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length === 10) return date;
  const [year, month] = date.split("-").map(Number) as [number, number];
  return `${date}-${pad(daysInMonth(year, month))}`;
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** True unless `end` is certainly before `start`. */
export function canFollow(start: PartialDate, end: PartialDate, toleranceDays = 0): boolean {
  return addDays(latestDay(end), toleranceDays) >= earliestDay(start);
}

/** By earliest possible day; on a tie the vaguer date comes first. */
export function comparePartialDates(a: PartialDate, b: PartialDate): number {
  const [x, y] = [earliestDay(a), earliestDay(b)];
  return x < y ? -1 : x > y ? 1 : a.length - b.length;
}
