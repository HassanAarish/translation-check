#!/usr/bin/env node
/**
 * End-to-end check with a real browser: serves tests/fixtures/site locally, runs
 * `translation-check check` on the French page, and verifies the report finds the
 * problems planted in it (and nothing in the ignored element).
 *
 * Needs the browser: run `npm run setup` first. Run with `npm run test:smoke`.
 */
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "tests", "fixtures", "site");
const CLI = path.join(ROOT, "src", "cli.js");

// Minimal static server: "/fr/" -> fr/index.html
const server = createServer(async (req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(SITE, urlPath.endsWith("/") ? `${urlPath}index.html` : urlPath);
  if (!file.startsWith(SITE)) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const out = await mkdtemp(path.join(tmpdir(), "translation-check-smoke-"));

let failed = false;
const expect = (ok, message) => {
  console.log(`${ok ? "✓" : "✗"} ${message}`);
  if (!ok) failed = true;
};

try {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [CLI, "check", `${base}/fr/`, "--no-llm", "--no-languagetool", "--no-screenshots", "--fail-on", "never", "--out", out],
    { timeout: 120_000 },
  ).catch((error) => {
    console.error(error.stdout ?? "", error.stderr ?? error.message);
    throw new Error("translation-check exited with an error");
  });
  console.log(stdout.split("\n").filter((l) => /Done:|texts read/.test(l)).join("\n"));

  const [run] = await readdir(out);
  const report = JSON.parse(await readFile(path.join(out, run, "report.json"), "utf8"));
  const page = report.pages[0];
  const found = (type, text) =>
    page.issues.some((i) => i.type === type && page.segments.find((s) => s.id === i.segmentId)?.text.includes(text));

  expect(!page.error, "the page was read without errors");
  expect(page.sourceUrl === `${base}/`, "the English page was found and compared");
  expect(found("untranslated", "Subscribe now"), 'untranslated "Subscribe now" is reported');
  expect(found("format", "$12.99"), 'English money format "$12.99" is reported');
  expect(found("placeholder", "{count}"), 'unfilled placeholder "{count}" is reported');
  expect(!page.segments.some((s) => s.text.includes("ignored")), "the ignored element is not read");
  expect(await readFile(path.join(out, run, "report.html"), "utf8").then((h) => h.includes("Subscribe now")), "report.html is written");
} catch (error) {
  console.error(`✗ ${error.message}`);
  failed = true;
} finally {
  server.close();
  await rm(out, { recursive: true, force: true });
}

if (failed) {
  console.error("\nSmoke test failed.");
  process.exit(1);
}
console.log("\nSmoke test passed.");
