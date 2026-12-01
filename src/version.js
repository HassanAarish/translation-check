import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));

/** The single source of truth for the name and version is package.json. */
/** The npm package name, e.g. "@aarishjafri/translation-check" (for `npx` instructions). */
export const PACKAGE = pkg.name;
/** The tool's short name, without the npm scope, as shown in the terminal and reports. */
export const NAME = pkg.name.replace(/^@[^/]+\//, "");
export const VERSION = pkg.version;
