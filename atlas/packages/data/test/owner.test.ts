import { describe, expect, it } from "vitest";
import { applyChanges, emptyData, exportFile, InvalidDataError, mergeWith, parseFile, replaceWith, type AtlasData } from "../src/index.ts";

const owned = (name: string): AtlasData =>
  applyChanges(emptyData(), [{ op: "create", entity: "owner", value: { id: crypto.randomUUID(), name } }]);

describe("owner", () => {
  it("survives a backup, and allows only one per dataset", () => {
    const mine = owned("Asha");
    expect(parseFile(exportFile(mine)).owner).toEqual(mine.owner);
    expect(() => applyChanges(mine, [{ op: "create", entity: "owner", value: { id: crypto.randomUUID(), name: "Ravi" } }])).toThrow(InvalidDataError);
  });
  it("stays put when another dataset is added, or restored from a file without one", () => {
    const mine = owned("Asha");
    expect(applyChanges(mine, mergeWith(mine, owned("Ravi")).changes).owner).toEqual(mine.owner);
    expect(applyChanges(mine, replaceWith(mine, emptyData())).owner).toEqual(mine.owner);
  });
  it("opens backups from before there were owners", () => {
    const old = JSON.parse(exportFile(emptyData()));
    delete old.owner;
    old.schemaVersion = 1;
    expect(parseFile(JSON.stringify(old)).owner).toEqual([]);
  });
});
