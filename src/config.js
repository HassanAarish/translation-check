import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Languages the rule-based checks understand. Other languages still get LanguageTool + AI review. */
export const LANGUAGES = {
  fr: { name: "French", locale: "fr-FR", other: "en" },
  en: { name: "English", locale: "en-US", other: "fr" },
};

const VARIANTS = {
  "fr-FR": "French (France)",
  "fr-CA": "Canadian French",
  "fr-BE": "Belgian French",
  "fr-CH": "Swiss French",
  "en-US": "American English",
  "en-GB": "British English",
  "en-CA": "Canadian English",
  "en-AU": "Australian English",
};

const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);

/** Objects merge key by key; arrays and plain values are replaced. */
export function deepMerge(base, extra) {
  const out = { ...base };
  for (const [key, value] of Object.entries(extra ?? {})) {
    out[key] = isObject(value) && isObject(base?.[key]) ? deepMerge(base[key], value) : value;
  }
  return out;
}

/** Lists a project config adds to instead of replacing. */
const ADDITIVE = ["allowlist", "sameInBoth", "ignoreSelectors"];

export function mergeConfig(base, extra) {
  const merged = deepMerge(base, extra);
  for (const key of ADDITIVE) {
    if (Array.isArray(extra?.[key])) merged[key] = [...new Set([...(base[key] ?? []), ...extra[key]])];
  }
  return merged;
}

export async function loadConfig(file) {
  const base = JSON.parse(await readFile(path.join(ROOT, "translator.config.json"), "utf8"));
  if (!file) return base;
  const extra = JSON.parse(await readFile(path.resolve(file), "utf8"));
  return mergeConfig(base, extra);
}

/** "fr-ca" -> { lang: "fr", locale: "fr-CA" }; "fr" -> { lang: "fr", locale: undefined }. */
export function parseLang(value) {
  const [lang, region] = String(value).trim().split(/[-_]/);
  return {
    lang: lang.toLowerCase(),
    locale: region ? `${lang.toLowerCase()}-${region.toUpperCase()}` : undefined,
  };
}

/** True for an http: or https: URL, the only kinds of page the tool reads (and links to in reports). */
export function isWebUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** "390" -> 390. Throws a clear error for anything but a positive whole number ("390px", "0", "1.5"). */
export function parseWidth(value) {
  if (value === undefined) return undefined;
  const text = String(value).trim();
  if (!/^\d+$/.test(text) || Number(text) < 1) {
    throw new Error(`--width must be a positive whole number of pixels, e.g. --width 390 (got "${value}")`);
  }
  return Number(text);
}

export function languageInfo(lang, locale) {
  const base = LANGUAGES[lang] ?? { name: lang, locale: lang, other: lang === "en" ? null : "en" };
  const loc = locale ?? base.locale;
  const label = VARIANTS[loc] ?? base.name;
  return { ...base, locale: loc, variant: `${label} (${loc})` };
}
