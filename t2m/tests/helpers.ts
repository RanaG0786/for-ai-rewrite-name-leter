import { readFileSync } from "node:fs";

type Any = any; // tests edit raw JSON freely
export const example = (name: string): Any =>
  JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8"));
