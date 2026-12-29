import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFile } from "../src/index.ts";
import { travelsJsonSchema } from "../src/json-schema.ts";

const example = (name: string) => readFileSync(new URL(`../../../example/${name}`, import.meta.url), "utf8");

describe("example folder", () => {
  it("has a travels file that opens", () => {
    expect(parseFile(example("travels.json")).trips).toHaveLength(2);
  });
  it("has a schema that matches the code (npm run build:schema)", () => {
    expect(example("travels.schema.json")).toBe(travelsJsonSchema());
  });
});
