import type { Mode } from "@atlas/data";

export const MODE_NAMES: Record<Mode, string> = {
  car: "Car", train: "Train", plane: "Plane", bus: "Bus", ferry: "Ferry", motorcycle: "Motorbike",
  bicycle: "Bicycle", walk: "On foot", other: "Other", unknown: "Not sure",
};

export const byMode = (mode: Mode): string =>
  mode === "walk" ? "on foot" : mode === "other" || mode === "unknown" ? "" : `by ${MODE_NAMES[mode].toLowerCase()}`;
