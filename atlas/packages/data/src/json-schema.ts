import { z } from "zod";
import { formatJson, travelsSchema } from "./travels-format.ts";

/** The travels file described as JSON Schema, for people and editors. `npm run build:schema` saves it to example/. */
export const travelsJsonSchema = (): string => `${formatJson(z.toJSONSchema(travelsSchema, { io: "input" }))}\n`;
