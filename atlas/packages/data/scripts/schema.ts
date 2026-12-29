import { writeFileSync } from "node:fs";
import { travelsJsonSchema } from "../src/json-schema.ts";

writeFileSync(new URL("../../../example/travels.schema.json", import.meta.url), travelsJsonSchema());
