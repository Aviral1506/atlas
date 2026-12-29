import type { TravelsFile } from "@atlas/data";

const URL = "/api/travels";
const ask = async (options?: RequestInit) => {
  let response: Response;
  try {
    response = await fetch(URL, options);
  } catch {
    throw new Error("Atlas is not running on this computer, so your travels file cannot be reached.");
  }
  if (!response.ok && response.status !== 412) throw new Error((await response.text()) || `Your travels file could not be reached (${response.status}).`);
  return response;
};
const versionOf = (response: Response) => response.headers.get("etag")!.replaceAll('"', "");

/** The JSON file in my-data, through the local server. See travels-file.ts. */
export const localFile: TravelsFile = {
  async read() {
    const response = await ask();
    return { text: response.status === 204 ? undefined : await response.text(), version: versionOf(response) };
  },
  async write(text, version) {
    const response = await ask({ method: "PUT", body: text, headers: { "if-match": `"${version}"` } });
    return response.status === 412 ? undefined : versionOf(response);
  },
  watch(listener) {
    import.meta.hot?.on("atlas:file", listener);
    // In case a change was missed while the computer slept.
    addEventListener("focus", listener);
    return () => {
      import.meta.hot?.off("atlas:file", listener);
      removeEventListener("focus", listener);
    };
  },
};
