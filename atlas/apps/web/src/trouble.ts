/** Something the traveller should know about. */
export interface Trouble {
  title: string;
  /** One for each mistake. */
  lines?: string[];
  hint?: string;
  /** About the travels file, so it goes once the file is fine. */
  file?: boolean;
}

export const MOST_LINES = 4;

/** Long enough to read everything twice, near enough: the more it says, the longer it stays. */
export const readingTime = ({ lines = [], hint }: Trouble): number => 6000 + Math.min(lines.length, MOST_LINES) * 1500 + (hint ? 1500 : 0);

/** What the toast should say after the file was read again. Other messages are left to finish. */
export const afterReading = (shown: Trouble | undefined, file: Trouble | undefined): Trouble | undefined =>
  file ? { ...file } : shown?.file ? undefined : shown;

/** Counts down once, but only while nobody is holding it. Letting go starts it again, so there is always time to finish reading. */
export function countdown(ms: number, done: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  const start = () => {
    stop();
    timer = setTimeout(done, ms);
  };
  start();
  return { hold: stop, release: start, stop };
}
