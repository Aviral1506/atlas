import type { Mode } from "@atlas/data";
import { INK, PINK, WHITE, YELLOW } from "../theme.ts";

type Context = CanvasRenderingContext2D;

const shapes = new Map<string, Path2D>();
function fill(ctx: Context, colour: string, path: string): void {
  let shape = shapes.get(path);
  if (!shape) shapes.set(path, (shape = new Path2D(path)));
  ctx.fillStyle = colour;
  ctx.fill(shape);
}

function wheel(ctx: Context, x: number, y: number, r: number, turn: number, hub: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#05071a";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 7);
  ctx.fill();
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.5, 0, 7);
  ctx.fill();
  ctx.rotate(turn);
  ctx.fillStyle = "#05071a";
  ctx.fillRect(-r * 0.5, -r * 0.1, r, r * 0.2);
  ctx.restore();
}

/** Each is drawn side-on, facing right, with 0,0 where it touches the route. */
export function drawCar(ctx: Context, rolled: number): void {
  ctx.save();
  ctx.translate(0, Math.sin(rolled / 9) * 0.7);
  fill(ctx, INK, "M-55-5C-57-25-49-32-33-34C-25-49-14-54 2-54C20-54 30-47 38-33C51-31 57-25 55-5Z");
  fill(ctx, YELLOW, "M-51-8C-52-22-45-27-30-29C-23-44-13-49 2-49C18-49 27-42 34-29C47-27 52-22 51-8Z");
  fill(ctx, INK, "M-22-30C-17-40-11-43-3-43V-30ZM3-43C14-43 20-38 26-30H3Z");
  fill(ctx, WHITE, "M-15-31L-8-42H-5L-12-31ZM9-31L15-41L18-39L13-31Z");
  fill(ctx, PINK, "M-51-18H51V-13H-51Z");
  fill(ctx, WHITE, "M45-25C49-24 51-21 51-19H44Z");
  fill(ctx, "#d92b2b", "M-51-25H-46V-19H-51Z");
  ctx.restore();
  wheel(ctx, -28, -7, 11, rolled / 11, WHITE);
  wheel(ctx, 30, -7, 11, rolled / 11, WHITE);
}

/** Lengths of the engine and coaches, front to back, and the gap at each coupling. */
export const TRAIN = { cars: [62, 52, 52], gap: 5 };

/** One car seen from above, centred on 0,0 and heading right. From above, a train looks right on any bearing. */
export function drawTrainCar(ctx: Context, index: number, last = index === TRAIN.cars.length - 1): void {
  const half = TRAIN.cars[index]! / 2;
  if (!last) fill(ctx, INK, `M${-half - TRAIN.gap - 3}-4H${-half + 4}V4H${-half - TRAIN.gap - 3}Z`);
  if (index === 0) {
    fill(ctx, INK, "M-31-14Q-31-17-28-17H4C20-17 34-9 34 0C34 9 20 17 4 17H-28Q-31 17-31 14Z");
    fill(ctx, WHITE, "M-27-13H4C18-13 30-7 30 0C30 7 18 13 4 13H-27Z");
    // Yellow nose, wraparound windscreen, headlights.
    fill(ctx, YELLOW, "M17-10.6C25-8 30-4 30 0C30 4 25 8 17 10.6Z");
    fill(ctx, INK, "M8-10C15-9.5 20-7 21.5-4.5V4.5C20 7 15 9.5 8 10C11 4 11-4 8-10Z");
    fill(ctx, PINK, "M-27-3H4V3H-27Z");
  } else {
    fill(ctx, INK, "M-26-14Q-26-17-23-17H23Q26-17 26-14V14Q26 17 23 17H-23Q-26 17-26 14Z");
    fill(ctx, WHITE, "M-22-13H22V13H-22Z");
    fill(ctx, PINK, "M-22-3H22V3H-22Z");
    if (last) fill(ctx, YELLOW, "M-22-13H-17V13H-22Z");
  }
  // Window strips along both edges.
  const from = -half + 7;
  const to = index === 0 ? 2 : half - 7;
  for (let x = from; x + 7 <= to + 1; x += 10) fill(ctx, INK, `M${x}-11.5H${x + 7}V-6.5H${x}ZM${x} 6.5H${x + 7}V11.5H${x}Z`);
}

export function drawBus(ctx: Context, rolled: number): void {
  fill(ctx, INK, "M-58-60H50C58-60 61-50 61-36V-4H-58Z");
  fill(ctx, YELLOW, "M-54-56H49C55-56 57-48 57-35V-8H-54Z");
  fill(ctx, INK, "M-47-48H-31V-32H-47ZM-26-48H-10V-32H-26ZM-5-48H11V-32H-5ZM16-48H32V-32H16ZM38-48H48C52-48 53-40 53-32H38Z");
  fill(ctx, PINK, "M-54-25H57V-19H-54Z");
  wheel(ctx, -33, -8, 10, rolled / 10, WHITE);
  wheel(ctx, 34, -8, 10, rolled / 10, WHITE);
}

export const drawPlaneShadow = (ctx: Context): void =>
  fill(ctx, INK, "M-66 0C-69-6-66-9-62-10L-77-44H-54L-33-15C-12-18 10-18 28-17C52-16 67-6 67 2C67 11 50 17 26 17H17L-13 46H-37L-14 17H-32C-52 16-63 9-66 0Z");

/** Centred on the route rather than standing on it. */
export function drawPlane(ctx: Context): void {
  drawPlaneShadow(ctx);
  fill(ctx, YELLOW, "M-56-8L-70-40H-56L-34-13Z");
  fill(ctx, WHITE, "M-62-1C-55-11-22-14 27-13C48-12 62-4 62 2C62 9 48 13 26 13H-31C-49 12-59 7-62-1Z");
  fill(ctx, INK, "M40-10C49-9 55-5 57-1H41Z");
  ctx.fillStyle = INK;
  for (const x of [-30, -17, -4, 9, 22]) {
    ctx.beginPath();
    ctx.arc(x, -3, 3.4, 0, 7);
    ctx.fill();
  }
  fill(ctx, YELLOW, "M-8 4H18L-14 42H-29Z");
}

type Part = [colour: string, path: string, strokeWidth?: number];

/** Draws parts over one shared ink outline. Parts with a stroke width are lines; the rest are filled. */
function outlined(ctx: Context, parts: Part[]): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  for (const [, path, width = 0] of parts) {
    ctx.lineWidth = width + 7;
    ctx.stroke(new Path2D(path));
  }
  for (const [colour, path, width] of parts) {
    if (width) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke(new Path2D(path));
    } else fill(ctx, colour, path);
  }
}

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const SKIN = "#f3b98a";
const BLUE = "#1f6bff";

function thinWheel(ctx: Context, x: number, r: number, turn: number): void {
  outlined(ctx, [[WHITE, circle(x, -r, r - 2), 3.5]]);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const angle = turn + (i * Math.PI) / 3;
    const [dx, dy] = [Math.cos(angle) * (r - 3), Math.sin(angle) * (r - 3)];
    ctx.moveTo(x - dx, -r - dy);
    ctx.lineTo(x + dx, -r + dy);
  }
  ctx.stroke();
}

/** Hip to foot by way of a knee that always bends forwards. */
function leg(hip: [number, number], foot: [number, number], length: number): string {
  const [mx, my] = [(hip[0] + foot[0]) / 2, (hip[1] + foot[1]) / 2];
  const [dx, dy] = [foot[0] - hip[0], foot[1] - hip[1]];
  const reach = Math.hypot(dx, dy) || 1;
  const bend = Math.sqrt(Math.max(0, length ** 2 - (reach / 2) ** 2));
  return `M${hip[0]} ${hip[1]}L${mx + (dy / reach) * bend} ${my - (dx / reach) * bend}L${foot[0]} ${foot[1]}`;
}

export function drawMotorcycle(ctx: Context, rolled: number): void {
  ctx.save();
  ctx.scale(1.16, 1.16);
  wheel(ctx, -29, -13, 13, rolled / 13, WHITE);
  wheel(ctx, 31, -13, 13, rolled / 13, WHITE);
  ctx.translate(0, Math.sin(rolled / 8) * 0.6);
  outlined(ctx, [
    [WHITE, "M18-43L31-14", 4.5],
    [YELLOW, "M-34-33C-26-38-14-37-6-35C2-44 16-45 22-37L17-24L9-14H-12L-17-26Z"],
    [WHITE, "M14-46L22-50", 4],
    [BLUE, "M-13-39L-1-36L-4-19H3", 8],
    [PINK, "M-13-42L-3-60", 14],
    [PINK, "M-3-58L9-49L19-49", 7],
    [WHITE, circle(2, -76, 11)],
  ]);
  fill(ctx, INK, "M3-82H12.5C14-78 14-74 12.5-71H3Z");
  fill(ctx, INK, "M-9-14L-6-21H7L4-14Z");
  ctx.restore();
}

export function drawBicycle(ctx: Context, rolled: number): void {
  const turn = rolled / 15;
  const pedal = (offset: number): [number, number] => [-2 + Math.cos(turn * 0.8 + offset) * 7, -15 + Math.sin(turn * 0.8 + offset) * 7];
  thinWheel(ctx, -25, 15, turn);
  thinWheel(ctx, 27, 15, turn);
  outlined(ctx, [
    [WHITE, leg([-9, -45], pedal(Math.PI), 17), 7],
    [PINK, "M-25-15L-9-38L15-38L-2-15L-25-15M-2-15L-10-42M27-15L14-44L20-47", 4],
    [WHITE, "M-16-43H-4", 5],
    [YELLOW, "M-9-47L3-64", 12],
    [WHITE, leg([-9, -45], pedal(0), 17), 7],
    [SKIN, "M3-62L10-51L19-47", 6],
    [SKIN, circle(8, -77, 8)],
    [BLUE, "M-3-78C-2-90 16-90 18-78Z"],
  ]);
}

export function drawWalker(ctx: Context, rolled: number): void {
  const stride = Math.sin(rolled / 7);
  ctx.save();
  ctx.translate(0, -Math.abs(Math.cos(rolled / 7)) * 2.5);
  const foot = (swing: number): [number, number] => [swing * 13, Math.min(0, -Math.max(0, -swing) * 5)];
  outlined(ctx, [
    [WHITE, leg([0, -32], foot(-stride), 17.5), 8],
    [PINK, "M-21-62C-22-66-19-68-16-68H-5V-36H-16C-20-36-21-38-21-41Z"],
    [YELLOW, "M0-36V-58", 14],
    [WHITE, leg([0, -32], foot(stride), 17.5), 8],
    [YELLOW, `M1-57L${6 + stride * 4}-46L${15 + stride * 4}-44`, 6],
    [WHITE, `M${17 + stride * 4}-52L${20 + stride * 9} 0`, 2.5],
    [SKIN, circle(3, -76, 8.5)],
    [BLUE, "M-11-78H18C15-81 13-81 12-81C11-91-5-91-6-81Z"],
  ]);
  ctx.restore();
}

export function drawFerry(ctx: Context, rolled: number): void {
  ctx.save();
  ctx.rotate(Math.sin(rolled / 22) * 0.045);
  ctx.translate(0, Math.sin(rolled / 15) * 1.5);
  outlined(ctx, [
    [PINK, "M-24-66H-8V-46H-24Z"],
    [WHITE, "M-44-48H24L32-26H-44Z"],
    [YELLOW, "M-64-28H66C62-12 54 0 42 6H-46C-56 2-62-10-64-28Z"],
  ]);
  fill(ctx, WHITE, "M-24-60H-8V-55H-24Z");
  fill(ctx, INK, "M-37-42H-26V-32H-37ZM-20-42H-9V-32H-20ZM-3-42H8V-32H-3ZM14-42H20L24-32H14Z");
  fill(ctx, PINK, "M-62-18H61L58-11H-59Z");
  ctx.restore();
}

function drawToken(ctx: Context): void {
  fill(ctx, INK, circle(0, 0, 17));
  fill(ctx, YELLOW, circle(0, 0, 12));
}

const DRAWINGS: Partial<Record<Mode, (ctx: Context, rolled: number) => void>> = {
  car: drawCar, bus: drawBus, motorcycle: drawMotorcycle, bicycle: drawBicycle, walk: drawWalker, ferry: drawFerry,
};

/** Everything except trains and planes. `rolled` is the distance covered, in drawing units. */
export const drawVehicle = (ctx: Context, mode: Mode, rolled: number): void => (DRAWINGS[mode] ?? drawToken)(ctx, rolled);
