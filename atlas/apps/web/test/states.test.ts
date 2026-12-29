import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const folder = new URL("../public/regions/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const asked: string[] = [];
let broken: string[] = [];

beforeEach(() => {
  asked.length = 0;
  broken = [];
  vi.resetModules();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) => {
    const name = url.split("/").at(-1)!;
    asked.push(name);
    return broken.includes(name) ? new Response("", { status: 500 }) : Response.json(read(name));
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("state maps", () => {
  it("are listed exactly when there is a file", () => {
    expect(Object.keys(read("index.json")).map((code) => `${code}.json`).sort()).toEqual(readdirSync(folder).filter((name) => name !== "index.json").sort());
  });
  it("load only for countries travelled to, and only once", async () => {
    const { loadStates, statesOf } = await import("../src/map/states.ts");
    await loadStates(["GB", "JP"]);
    await loadStates(["GB"]);
    expect(asked).toEqual(["index.json", "GB.json"]);
    expect([...statesOf(["GB", "IN", "JP"]).keys()]).toEqual(["GB"]);
  });
  it("say which country failed, keep the rest, and try again next time", async () => {
    const { failedStates, loadStates, statesOf } = await import("../src/map/states.ts");
    broken = ["GB.json"];
    await loadStates(["GB", "IN"]);
    expect([[...failedStates()], [...statesOf(["GB", "IN"]).keys()]]).toEqual([["GB"], ["IN"]]);
    broken = [];
    await loadStates(["GB"]);
    expect([failedStates().size, statesOf(["GB"]).size]).toEqual([0, 1]);
  });
  it("recover when even the list was out of reach", async () => {
    const { loadStates, statesOf } = await import("../src/map/states.ts");
    broken = ["index.json"];
    await expect(loadStates(["IN"])).resolves.toBeUndefined();
    broken = [];
    await loadStates(["IN"]);
    expect(statesOf(["IN"]).size).toBe(1);
  });
});
