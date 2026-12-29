import { useEffect, useMemo, useRef, useState } from "react";
import { buildCalendar, formatDate, type Timeline } from "../playback.ts";
import type { Player } from "../player.ts";
import { byMode } from "./modes.ts";
import { PauseIcon, PlayIcon } from "./icons.tsx";

const SPEEDS = [1, 2, 4];
/** Least room for a dot and the gap beside it, in pixels. */
const DOT_ROOM = 7;

export function TimelineBar({ timeline, player, playing, onUse }: { timeline: Timeline; player: Player; playing: boolean; onUse: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const [width, setWidth] = useState(0);
  const [speed, setSpeed] = useState(player.speed);
  const count = timeline.legs.length;
  const calendar = useMemo(() => buildCalendar(timeline), [timeline]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, []);

  // Moves every frame, so it goes around React.
  useEffect(() => {
    const update = () => {
      const { position } = player;
      track.current!.style.setProperty("--done", String(calendar.toBar(position)));
      slider.current!.value = String(calendar.toBar(position));
      const leg = timeline.legs[Math.min(Math.floor(position), count - 1)];
      const text = !leg || position >= count ? "Everything shown" : `${formatDate(leg.step.date)}, ${leg.from ? `${leg.from.name} to ${leg.to.name} ${byMode(leg.mode!)}` : leg.to.name}`;
      if (slider.current!.getAttribute("aria-valuetext") !== text) slider.current!.setAttribute("aria-valuetext", text);
    };
    update();
    return player.subscribe(update);
  }, [player, timeline, calendar, count]);

  const room = width / calendar.spans.length;
  // Where a busy month has more journeys than space, it shows as many dots as fit.
  const dots = calendar.spans.flatMap(({ legs }, span) => {
    const shown = Math.min(legs, Math.max(1, Math.floor(room / DOT_ROOM)));
    return Array.from({ length: shown }, (_, i) => (span + (i + 0.5) / shown) / calendar.spans.length);
  });
  const dotRow = dots.map((at) => <b key={at} style={{ left: `${at * 100}%` }} />);

  return (
    <section className="timeline" aria-label="Playback">
      <button
        className="play" type="button" disabled={count === 0} aria-label={playing ? "Pause" : "Play my travels"}
        onClick={() => {
          onUse();
          if (playing) player.pause();
          else player.play();
        }}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="track" ref={track}>
        <div className="track-spans" aria-hidden="true">
          {calendar.spans.map(({ label }) => <i key={label} />)}
          {dotRow}
        </div>
        <div className="track-done" aria-hidden="true">{dotRow}</div>
        <div className="track-labels" aria-hidden="true">
          {calendar.spans.map(({ label, short, legs }) => <span key={label} data-quiet={legs === 0 || undefined}>{room < (label.length > 3 ? 56 : 34) ? short : label}</span>)}
        </div>
        <input
          ref={slider} type="range" min={0} max={1} step="any" defaultValue={1} disabled={count === 0} aria-label="Point in your travels"
          onChange={(event) => {
            onUse();
            player.pause();
            player.seek(calendar.toPosition(Number(event.target.value)));
          }}
          onKeyDown={(event) => {
            const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
            if (!move) return;
            event.preventDefault();
            onUse();
            player.pause();
            player.seek(move > 0 ? Math.floor(player.position) + 1 : Math.ceil(player.position) - 1);
          }}
        />
      </div>
      <button
        className="speed" type="button" disabled={count === 0} aria-label={`Speed: ${speed} times. Change speed`}
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
          player.speed = next;
          setSpeed(next);
        }}
      >
        {speed}×
      </button>
    </section>
  );
}
