import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const FOLDER = fileURLToPath(new URL("../../my-data", import.meta.url));
const LIMIT = 50 * 1024 * 1024;
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** The one JSON file in my-data, whatever it is called. ATLAS_FILE points somewhere else. */
export function findFile(folder = FOLDER, chosen = process.env.ATLAS_FILE): string {
  if (chosen) return resolve(chosen);
  const files = (existsSync(folder) ? readdirSync(folder) : []).filter((name) => name.endsWith(".json") && !name.startsWith("."));
  if (files.length > 1) throw new Error(`There are ${files.length} JSON files in my-data (${files.join(", ")}). Keep only one.`);
  return join(folder, files[0] ?? "travels.json");
}

function load(path: string): { text?: string; version: string } {
  try {
    const text = readFileSync(path, "utf8");
    return { text, version: createHash("sha256").update(text).digest("hex") };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: "none" };
    throw error;
  }
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > LIMIT) throw new Error("That file is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Lets the site read and save the travels file while it runs on this computer. Not part of the built site. */
export function travelsFile(): Plugin {
  return {
    name: "atlas-travels-file",
    apply: "serve",
    configureServer(server) {
      if (!process.env.ATLAS_FILE) mkdirSync(FOLDER, { recursive: true });
      const folder = process.env.ATLAS_FILE ? dirname(resolve(process.env.ATLAS_FILE)) : FOLDER;
      server.watcher.add(folder);
      server.watcher.on("all", (_, path) => {
        if (dirname(path) === folder && path.endsWith(".json")) server.ws.send({ type: "custom", event: "atlas:file" });
      });
      server.middlewares.use("/api/travels", async (request, response) => {
        const reply = (status: number, text = "", version?: string) => {
          response.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...(version && { etag: `"${version}"` }) });
          response.end(text);
        };
        try {
          // Someone's travels: only this site, on this computer, may read or change them.
          const { host = "", origin } = request.headers;
          const site = request.headers["sec-fetch-site"];
          if (!LOCAL.test(host) || (origin && new URL(origin).host !== host) || (site && site !== "same-origin" && site !== "none")) return reply(403, "Only Atlas itself can use this.");
          const path = findFile();
          if (request.method === "GET") {
            const { text, version } = load(path);
            return reply(text === undefined ? 204 : 200, text, version);
          }
          if (request.method !== "PUT") return reply(405);
          const text = await bodyOf(request);
          JSON.parse(text);
          if (request.headers["if-match"] !== `"${load(path).version}"`) return reply(412);
          // Written beside it, then swapped in, so a crash cannot leave half a file.
          const draft = join(dirname(path), `.${basename(path)}.saving`);
          writeFileSync(draft, text.endsWith("\n") ? text : `${text}\n`);
          renameSync(draft, path);
          return reply(200, "", load(path).version);
        } catch (error) {
          reply(500, error instanceof Error ? error.message : String(error));
        }
      });
    },
  };
}
