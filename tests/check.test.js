import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkAuthFile, makeReportDir, readSourceTexts } from "../src/check.js";

const SOURCE = "https://example.com/pricing";
const page = (status, texts) => ({ status, segments: texts.map((text) => ({ text })) });

test("the source page's texts are used for the comparison", async () => {
  const result = await readSourceTexts(null, SOURCE, {}, async () => page(200, ["Pricing", "Subscribe now"]));
  assert.deepEqual(result, { texts: new Set(["Pricing", "Subscribe now"]) });
});

test("a source page that fails to load skips only the comparison", async () => {
  const result = await readSourceTexts(null, SOURCE, {}, async () => {
    throw new Error("page.goto: net::ERR_NAME_NOT_RESOLVED at https://example.com/pricing\nCall log: …");
  });
  assert.deepEqual(result, {
    skipped: "comparison skipped: could not read https://example.com/pricing (page.goto: net::ERR_NAME_NOT_RESOLVED at https://example.com/pricing)",
  });
});

test("a source page that answers an error status isn't compared against", async () => {
  for (const status of [404, 500]) {
    const result = await readSourceTexts(null, SOURCE, {}, async () => page(status, ["Not found", "Home"]));
    assert.deepEqual(result, { skipped: `comparison skipped: ${SOURCE} answered HTTP ${status}` });
  }
});

test("a source page without a status (e.g. a file) is still used", async () => {
  const result = await readSourceTexts(null, SOURCE, {}, async () => page(null, ["Pricing"]));
  assert.deepEqual(result, { texts: new Set(["Pricing"]) });
});

test("two runs in the same second get their own report folders", async () => {
  const out = await mkdtemp(path.join(tmpdir(), "tc-out-"));
  try {
    const stamp = "2026-12-15T10-00-00Z";
    const first = await makeReportDir(out, stamp);
    const second = await makeReportDir(out, stamp);
    const third = await makeReportDir(out, stamp);
    assert.deepEqual([first, second, third].map((d) => path.basename(d)), [stamp, `${stamp}-2`, `${stamp}-3`]);
    assert.deepEqual((await readdir(out)).sort(), [stamp, `${stamp}-2`, `${stamp}-3`]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test("a missing --auth file is reported clearly", async () => {
  await assert.rejects(checkAuthFile("auth/does-not-exist.json"), /^Error: --auth: no file at .*does-not-exist\.json/);
  await checkAuthFile(undefined);
  await checkAuthFile(path.join("tests", "check.test.js"));
});
