import type { PartialDate } from "@atlas/data";
import { useEffect, useRef, useState } from "react";
import { dateParts, formatDate } from "../playback.ts";

/** One part of the date. When it changes, the old one rolls out as the new one rolls in. */
function Rolling({ value }: { value: string }) {
  const [shown, setShown] = useState({ value, previous: "", turn: 0 });
  if (shown.value !== value) setShown({ value, previous: shown.value, turn: shown.turn + 1 });
  const incoming = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);

  // Slide neighbours to their new place rather than letting them jump.
  const width = useRef(0);
  useEffect(() => {
    const next = incoming.current!.offsetWidth;
    const from = width.current;
    width.current = next;
    if (from && from !== next && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      box.current!.animate([{ width: `${from}px` }, { width: `${next}px` }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }
  }, [value]);

  return (
    <span className="rolling" ref={box}>
      {shown.previous && <span key={`out-${shown.turn}`} className="rolling-out">{shown.previous}</span>}
      <span key={`in-${shown.turn}`} ref={incoming} className={shown.turn ? "rolling-in" : undefined}>{shown.value}</span>
    </span>
  );
}

export function BigDate({ title, date, caption }: { title?: string; date: PartialDate | undefined; caption?: string }) {
  const { month, year } = dateParts(date);
  return (
    <header className="big-date">
      {title && <p className="recap-title">{title}</p>}
      <h1>
        <time dateTime={date} aria-label={formatDate(date)}>
          <span aria-hidden="true">
            <span className="big-date-line">
              {month && <Rolling value={month} />}
              {!month && <Rolling value={year ?? "No date"} />}
            </span>
            {month && <span className="big-date-line"><Rolling value={year!} /></span>}
          </span>
        </time>
      </h1>
      {caption && (
        <p key={caption} className="big-date-caption">
          <strong>{caption}</strong>
        </p>
      )}
    </header>
  );
}
