import type { City } from "../src/city.ts";

/** GeoNames admin1CodesASCII.txt: "US.OR<tab>Oregon<tab>…" */
export const parseRegions = (text: string): Map<string, string> =>
  new Map(text.split("\n").filter(Boolean).map((line) => line.split("\t").slice(0, 2) as [string, string]));

/** Indian names arrive transliterated ("Rājkot"); nobody there writes them that way. */
export const plainName = (fields: string[]): string => (fields[8] === "IN" ? fields[2]! : fields[1]!);

/** GeoNames "cities" export, tab-separated. PPLX rows are districts, not cities. */
export function parseCities(text: string, regions: Map<string, string>): City[] {
  return text.split("\n").filter(Boolean).flatMap((line) => {
    const f = line.split("\t");
    if (f[7] === "PPLX") return [];
    const name = plainName(f);
    const others = new Set([f[1]!, f[2]!, ...f[3]!.split(",")].map((n) => n.replaceAll("|", " ").trim()));
    others.delete(name);
    others.delete("");
    return [{
      geonameId: Number(f[0]), name, countryCode: f[8]!, region: regions.get(`${f[8]}.${f[10]}`) ?? "",
      lat: Number(f[4]), lng: Number(f[5]), population: Number(f[14]), timezone: f[17]!, otherNames: [...others],
    }];
  });
}
