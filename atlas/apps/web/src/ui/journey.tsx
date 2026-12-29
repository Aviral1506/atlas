import type { Mode } from "@atlas/data";
import { useEffect, useId, useRef } from "react";
import { LINES } from "../map/lines.ts";
import { drawPlane, drawTrainCar, drawVehicle, TRAIN } from "../map/vehicles.ts";

/** A stretch of route in the map's own pattern, filling its box along one axis. */
export function RouteSample({ mode, vertical }: { mode?: Mode; vertical?: boolean }) {
  const id = useId();
  const style = mode && LINES[mode];
  const scale = 0.62;
  const ends = vertical ? { x1: 8, x2: 8, y1: "0%", y2: "100%" } : { x1: "0%", x2: "100%", y1: 8, y2: 8 };
  return (
    <svg className="route-sample" data-vertical={vertical || undefined} aria-hidden="true">
      {!style ? <line {...ends} stroke="var(--line)" strokeWidth="3" /> : style.wavy ? (
        <>
          <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse" patternTransform={vertical ? "rotate(90 8 8)" : undefined}>
            <path d="M-4 8Q0 2 4 8T12 8T20 8" fill="none" stroke={style.colour} strokeWidth="3" />
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
        </>
      ) : (
        <line {...ends} stroke={style.colour} strokeWidth={style.width * scale} strokeLinecap={style.cap} strokeDasharray={style.dash.map((n) => n * scale).join(" ") || undefined} />
      )}
    </svg>
  );
}

/** The same toy that drives across the map. */
export function Toy({ mode }: { mode: Mode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    const [width, height] = [84, 60];
    canvas.current!.width = width * ratio;
    canvas.current!.height = height * ratio;
    const ctx = canvas.current!.getContext("2d")!;
    const tall = mode === "walk" || mode === "bicycle" || mode === "motorcycle";
    const scale = ratio * (mode === "motorcycle" ? 0.53 : tall ? 0.6 : 0.64);
    ctx.setTransform(scale, 0, 0, scale, (width / 2) * ratio, (mode === "plane" ? 32 : mode === "ferry" ? 51 : 56) * ratio);
    if (mode === "plane") drawPlane(ctx);
    else if (mode === "train") {
      // Engine and one coach, coupled, in the middle of the box.
      ctx.setTransform(ratio * 0.62, 0, 0, ratio * 0.62, (width / 2) * ratio, (height / 2) * ratio);
      const [engine, coach] = TRAIN.cars as [number, number];
      ctx.translate(-(engine + TRAIN.gap) / 2, 0);
      drawTrainCar(ctx, 2);
      ctx.translate((engine + coach) / 2 + TRAIN.gap, 0);
      drawTrainCar(ctx, 0);
    }
    else drawVehicle(ctx, mode, 4);
  }, [mode]);
  return <canvas ref={canvas} className="toy" aria-hidden="true" />;
}
