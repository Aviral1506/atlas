import { z } from "zod";
import { atlasFileSchema } from "./schema.ts";

/** The travels file described as JSON Schema, for people and editors. `npm run build:schema` saves it to example/. */
export const travelsJsonSchema = (): string =>
  `${JSON.stringify({ title: "Atlas travels file", ...z.toJSONSchema(atlasFileSchema, { io: "input" }) }, null, 2)}\n`;
