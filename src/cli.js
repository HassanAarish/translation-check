#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadConfig, parseLang, ROOT } from "./config.js";
import { VERSION } from "./version.js";

const HELP = `translation-check v${VERSION} — reads a web page from top to bottom and reports translation problems.

Usage
  npm run check -- <url> [more urls] [options]
  npm run login -- <url> --save auth/app.json

Check options
  -l, --lang <code>       Language the page should be in: fr, fr-CA, en-GB… (default: fr)
      --source-lang <c>   Language it was translated from (default: en for fr, fr for en)
      --source <url>      Same page in the source language, for comparison
                          (default: guessed from ?lang=… or a /fr/ path prefix)
      --no-compare        Do not load the source-language page
  -a, --auth <file>       Saved session from the login command, for pages behind a login
  -f, --file <file>       Text file with one URL per line (# for comments)
      --no-llm            Skip the AI review (much faster)
      --no-languagetool   Skip spelling and grammar
  -m, --model <name>      Ollama model (default from translator.config.json)
      --wait-for <css>    Wait for this element before reading the page
      --width <px>        Browser width (e.g. 390 to check the mobile layout)
      --no-screenshots    Do not save full-page screenshots
      --headed            Show the browser while it works
  -o, --out <dir>         Where to write reports (default: reports)
  -c, --config <file>     Extra config merged over translator.config.json
      --fail-on <level>   Exit with code 1 when issues of this level or worse exist: high|medium|low|never (default: high)
  -h, --help
  -v, --version

Examples
  npm run check -- https://example.com/fr/pricing
  npm run check -- https://example.com/fr-ca/pricing --lang fr-CA
  npm run check -- "http://localhost:5173/dashboard?lang=fr" --auth auth/app.json
  npm run check -- --file urls.txt --no-llm
`;

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help") {
    console.log(HELP);
    return 0;
  }
  if (command === "-v" || command === "--version") {
    console.log(VERSION);
    return 0;
  }

  if (command === "login") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { save: { type: "string", short: "s", default: "auth/session.json" } },
    });
    if (!positionals[0]) throw new Error("Give the login page URL, e.g. npm run login -- http://localhost:5173/login");
    const { runLogin } = await import("./login.js");
    await runLogin(positionals[0], values.save);
    return 0;
  }

  if (command !== "check") throw new Error(`Unknown command "${command}". Use "check" or "login".`);

  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    allowNegative: true,
    options: {
      lang: { type: "string", short: "l", default: "fr" },
      "source-lang": { type: "string" },
      source: { type: "string" },
      compare: { type: "boolean", default: true },
      auth: { type: "string", short: "a" },
      file: { type: "string", short: "f" },
      llm: { type: "boolean", default: true },
      languagetool: { type: "boolean", default: true },
      model: { type: "string", short: "m" },
      "wait-for": { type: "string" },
      width: { type: "string" },
      screenshots: { type: "boolean", default: true },
      headed: { type: "boolean", default: false },
      out: { type: "string", short: "o", default: path.join(ROOT, "reports") },
      config: { type: "string", short: "c" },
      "fail-on": { type: "string", default: "high" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }

  const urls = [...positionals];
  if (values.file) {
    const lines = (await readFile(values.file, "utf8")).split(/\r?\n/);
    urls.push(...lines.map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
  }
  if (!urls.length) throw new Error("Give at least one URL (or --file). Run with --help for examples.");
  for (const url of urls) {
    try {
      new URL(url);
    } catch {
      throw new Error(`Not a valid URL: ${url} (include http:// or https://)`);
    }
  }
  if (values.source && urls.length > 1) {
    throw new Error("--source only works with a single URL; for several pages rely on the automatic guess.");
  }
  const failOn = values["fail-on"];
  if (!["high", "medium", "low", "never"].includes(failOn)) throw new Error("--fail-on must be high, medium, low or never");

  const { lang, locale } = parseLang(values.lang);
  const config = await loadConfig(values.config);
  const { runCheck } = await import("./check.js");
  const { total, failed } = await runCheck(
    urls,
    {
      lang,
      locale,
      sourceLang: values["source-lang"],
      source: values.source,
      compare: values.compare,
      auth: values.auth,
      llm: values.llm,
      languagetool: values.languagetool,
      model: values.model,
      waitFor: values["wait-for"],
      width: values.width ? Number(values.width) : undefined,
      screenshots: values.screenshots,
      headed: values.headed,
      out: values.out,
    },
    config,
  );

  if (failed) return 2;
  const levels = { high: ["high"], medium: ["high", "medium"], low: ["high", "medium", "low"], never: [] }[failOn];
  return levels.some((l) => total[l] > 0) ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`Error: ${error.message}`);
    process.exit(2);
  },
);
