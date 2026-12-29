import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { findFile } from "../travels-file.ts";

it("finds the one travels file whatever its name, and refuses to guess between two", () => {
  const folder = mkdtempSync(join(tmpdir(), "atlas-"));
  const find = () => findFile(folder, "");
  expect(find()).toBe(join(folder, "travels.json"));
  expect(findFile(join(folder, "not-there"), "")).toBe(join(folder, "not-there", "travels.json"));
  writeFileSync(join(folder, "mine.json"), "{}");
  writeFileSync(join(folder, "README.md"), "");
  writeFileSync(join(folder, ".mine.json.saving"), "");
  expect(find()).toBe(join(folder, "mine.json"));
  writeFileSync(join(folder, "copy.json"), "{}");
  expect(find).toThrow("There are 2 JSON files in my-data (copy.json, mine.json). Keep only one.");
});
