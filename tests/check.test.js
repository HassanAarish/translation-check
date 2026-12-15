import { test } from "node:test";
import assert from "node:assert/strict";
import { readSourceTexts } from "../src/check.js";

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
