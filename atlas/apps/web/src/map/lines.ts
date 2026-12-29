import type { Mode } from "@atlas/data";
import { WHITE, YELLOW } from "../theme.ts";

/** How each way of travelling is drawn, on the map and everywhere else. Sizes are in pixels at full scale. */
export interface LineStyle {
  colour: string;
  width: number;
  /** Width of the dark band underneath. */
  casing: number;
  dash: number[];
  cap: "butt" | "round";
  wavy?: boolean;
}

const road = { colour: YELLOW, cap: "round" as const };
const trail: LineStyle = { ...road, width: 4, casing: 10, dash: [5, 9] };

export const LINES: Record<Mode, LineStyle> = {
  car: { ...road, width: 8, casing: 15, dash: [] },
  train: { colour: WHITE, width: 8.5, casing: 15, dash: [13, 5], cap: "butt" },
  plane: { colour: WHITE, width: 5, casing: 7.5, dash: [0.1, 12], cap: "round" },
  bus: { ...road, width: 8, casing: 15, dash: [22, 15] },
  motorcycle: { ...road, width: 5, casing: 11, dash: [17, 10, 0.1, 10] },
  bicycle: { ...road, width: 6, casing: 12, dash: [0.1, 12] },
  walk: trail,
  ferry: { colour: "#8fe3ff", width: 5, casing: 11, dash: [], cap: "round", wavy: true },
  other: trail,
  unknown: trail,
};
