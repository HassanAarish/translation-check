#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { isWebUrl, loadConfig, parseLang, parseWidth } from "./config.js";
import { PACKAGE, VERSION } from "./version.js";
import { isMissingBrowser } from "./setup.js";

const HELP = `translation-check v${VERSION} — reads a web page from top to bottom and reports translation problems.

Usage
  translation-check setup                          Download the browser (once, about 150 MB)
  translation-check check <url> [more urls] [options]
  translation-check login <url> --save auth/app.json

  Without installing: npx ${PACKAGE} <command> …
  In a clone of the repository: npm run setup / npm run check -- <url> / npm run login -- <url>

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
  -o, --out <dir>         Where to write reports (default: reports, in the current folder)
  -c, --config <file>     Extra config merged over translator.config.json
      --fail-on <level>   Exit with code 1 when issues of this level or worse exist: high|medium|low|never (default: high)
  -h, --help
  -v, --version

Examples
  translation-check check https://example.com/fr/pricing
  translation-check check https://example.com/fr-ca/pricing --lang fr-CA
  translation-check check "http://localhost:5173/dashboard?lang=fr" --auth auth/app.json
  translation-check check --file urls.txt --no-llm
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

  if (command === "setup") {
    const { runSetup } = await import("./setup.js");
    return runSetup();
  }

  if (command === "login") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { save: { type: "string", short: "s", default: "auth/session.json" } },
    });
    if (!positionals[0]) throw new Error("Give the login page URL, e.g. translation-check login http://localhost:5173/login");
    const { runLogin } = await import("./login.js");
    await runLogin(positionals[0], values.save);
    return 0;
  }

  if (command !== "check") throw new Error(`Unknown command "${command}". Use "check", "login" or "setup".`);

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
      // Relative to where the command is run, not to where the package is installed
      // (which, after `npm install`, is somewhere inside node_modules).
      out: { type: "string", short: "o", default: "reports" },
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
  for (const url of [...urls, values.source].filter(Boolean)) {
    if (!isWebUrl(url)) throw new Error(`Not a valid URL: ${url} (only http:// and https:// pages can be checked)`);
  }
  const width = parseWidth(values.width);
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
      width,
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
    if (isMissingBrowser(error)) {
      console.error(
        `Error: the browser used to read pages isn't installed yet.\n` +
          `Run this once, then try again:\n\n` +
          `  translation-check setup\n\n` +
          `(or "npx ${PACKAGE} setup" if you run it with npx, or "npm run setup" in a clone of the repository)`,
      );
    } else {
      console.error(`Error: ${error.message}`);
    }
    process.exit(2);
  },
);
