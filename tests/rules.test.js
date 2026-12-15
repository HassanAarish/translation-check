import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowlisted, isSameInBoth, leftoverReason, runRules, runPageRules } from "../src/checks/rules.js";
import { buildChunks, segmentAt } from "../src/checks/languagetool.js";
import { dedupeSegments } from "../src/extract.js";
import { mergeIssues, writeReports } from "../src/report.js";
import { guessSourceUrl } from "../src/check.js";
import { deepMerge, isWebUrl, languageInfo, mergeConfig, parseLang, parseWidth } from "../src/config.js";

const seg = (text, id = 1, kind = "text") => ({ id, text, kind });
const fr = { lang: "fr", sourceLang: "en", allowlist: ["Acme Cloud", "Acme Cloud Pro", "Pro"], sameInBoth: ["total", "description"] };
const types = (issues) => issues.map((i) => i.type);

test("English sentences and labels are flagged on a French page", () => {
  assert.equal(leftoverReason("Please sign in to your account", { look: "en", target: "fr" }), "sentence");
  assert.equal(leftoverReason("Sign in", { look: "en", target: "fr" }), "label");
  assert.equal(leftoverReason("Dashboard", { look: "en", target: "fr" }), "label");
  assert.deepEqual(types(runRules([seg("View all properties")], fr)), ["untranslated"]);
});

test("French text and words shared by both languages are not flagged", () => {
  assert.equal(leftoverReason("Connectez-vous à votre compte", { look: "en", target: "fr" }), null);
  assert.equal(leftoverReason("Description", { look: "en", target: "fr" }), null);
  assert.equal(leftoverReason("Frais de copropriété", { look: "en", target: "fr" }), null);
  assert.deepEqual(runRules([seg("Total"), seg("Gérer les propriétés", 2)], fr), []);
});

test("brand names, emails and URLs are allowed", () => {
  assert.ok(isAllowlisted("Acme Cloud", fr.allowlist));
  assert.ok(isAllowlisted("Acme Cloud Pro — hello@example.com", fr.allowlist));
  assert.ok(!isAllowlisted("Acme Cloud plan", fr.allowlist));
  assert.ok(isSameInBoth("Total", fr.sameInBoth));
});

test("comparison with the source page flags identical texts", () => {
  const issues = runRules([seg("Lease Start"), seg("Total", 2)], { ...fr, sourceTexts: new Set(["Lease Start", "Total"]) });
  assert.deepEqual(issues.map((i) => [i.segmentId, i.type]), [[1, "untranslated"]]);
});

test("comparison ignores names and codes that are the same in both languages", () => {
  const texts = ["INV-002", "Maple Court - Unit 264", "Documentation", "View All Orders", "Track your order"];
  const issues = runRules(texts.map((t, i) => seg(t, i + 1)), { ...fr, sourceTexts: new Set(texts) });
  assert.deepEqual(issues.map((i) => i.segmentId), [4, 5]);
});

test("placeholders, broken values and raw codes are flagged", () => {
  const issues = runRules([seg("Bonjour {name}"), seg("Montant : undefined", 2), seg("Statut : past_due", 3), seg("USER_BLOCKED", 4)], fr);
  assert.deepEqual(types(issues), ["placeholder", "broken-value", "raw-value", "raw-value"]);
});

test("English number, money and time formats are flagged in French", () => {
  const t = (text) => types(runRules([seg(text)], fr));
  assert.ok(t("Solde : 1,234.50").includes("format"));
  assert.ok(t("Loyer : $1 200").includes("format"));
  assert.ok(t("Rendez-vous à 2:30 PM").includes("format"));
  assert.ok(t("Frais : 12.50 $").includes("format"));
  assert.ok(!t("Solde : 1 234,50 $").includes("format"));
  assert.ok(!t("Rendez-vous à 14 h 30").includes("format"));
});

test("missing space before a colon is a low typography issue", () => {
  const issues = runRules([seg("Total:"), seg("Total : 12 $", 2), seg("Heure 14:30", 3)], fr);
  assert.deepEqual(issues.map((i) => [i.segmentId, i.type, i.severity]), [[1, "typography", "low"]]);
});

test("glossary terms to avoid are reported with the preferred term", () => {
  const glossary = [{ avoid: "souscription", use: "abonnement" }, { avoid: "e-mail", use: "courriel" }];
  const issues = runRules([seg("Gérer la souscription"), seg("Votre adresse e-mail", 2), seg("Gérer l'abonnement", 3)], { ...fr, glossary });
  assert.deepEqual(issues.map((i) => [i.segmentId, i.suggestion]), [[1, 'Use "abonnement".'], [2, 'Use "courriel".']]);
});

test("html lang must match the expected language", () => {
  assert.equal(runPageRules({ htmlLang: "fr-CA" }, { lang: "fr" }).length, 0);
  assert.equal(runPageRules({ htmlLang: "en" }, { lang: "fr" })[0].type, "html-lang");
});

test("LanguageTool chunks map offsets back to the right text", () => {
  const segments = [seg("Bonjour", 1), seg("Au revoir", 2), seg("Merci", 3)];
  const [chunk] = buildChunks(segments);
  assert.equal(chunk.text, "Bonjour\n\nAu revoir\n\nMerci");
  assert.equal(segmentAt(chunk.map, chunk.text.indexOf("revoir")).id, 2);
  assert.equal(segmentAt(chunk.map, 7), null); // the separator belongs to no text
  assert.equal(buildChunks(segments, 12).length, 3);
});

test("duplicate texts are merged and the page is read top to bottom", () => {
  const out = dedupeSegments([
    { text: "Footer", kind: "text", y: 900, x: 0 },
    { text: "Save", kind: "text", y: 100, x: 0 },
    { text: "Save", kind: "text", y: 500, x: 0, clipped: true },
    { text: "Page", kind: "page-title", y: 0, x: 0 },
  ]);
  assert.deepEqual(out.map((s) => [s.id, s.text, s.count]), [[1, "Page", 1], [2, "Save", 2], [3, "Footer", 1]]);
  assert.equal(out[1].clipped, true);
});

test("AI findings that repeat a rule finding are dropped", () => {
  const merged = mergeIssues([
    { segmentId: 1, check: "ai", type: "untranslated", severity: "high", problem: "English" },
    { segmentId: 1, check: "rules", type: "untranslated", severity: "high", problem: "Looks English" },
    { segmentId: 2, check: "ai", type: "grammar", severity: "medium", problem: "Agreement" },
  ]);
  assert.deepEqual(merged.map((i) => [i.segmentId, i.check]), [[1, "rules"], [2, "ai"]]);
});

test("source URL is guessed from ?lang= or a language prefix", () => {
  assert.equal(guessSourceUrl("https://example.com/fr/pricing", "fr", "en"), "https://example.com/pricing");
  assert.equal(guessSourceUrl("https://example.com/fr", "fr", "en"), "https://example.com/");
  assert.equal(guessSourceUrl("https://example.com/fr-ca/pricing", "fr", "en", "fr-CA"), "https://example.com/pricing");
  assert.equal(guessSourceUrl("https://example.com/fr_CA/pricing", "fr", "en", "fr-CA"), "https://example.com/pricing");
  assert.equal(guessSourceUrl("http://x.test/dashboard?lang=fr&plan=basic", "fr", "en"), "http://x.test/dashboard?lang=en&plan=basic");
  assert.equal(guessSourceUrl("http://x.test/dashboard", "fr", "en"), null);
  assert.equal(guessSourceUrl("http://x.test/france", "fr", "en"), null);
});

test("config merge keeps nested defaults", () => {
  const merged = deepMerge({ ollama: { model: "a", host: "h" }, allowlist: ["x"] }, { ollama: { model: "b" }, allowlist: ["y"] });
  assert.deepEqual(merged, { ollama: { model: "b", host: "h" }, allowlist: ["y"] });
});

test("project configs add to the built-in lists", () => {
  const merged = mergeConfig({ allowlist: ["OK"], glossary: {}, ollama: { model: "a" } }, { allowlist: ["Acme"], ollama: { model: "b" } });
  assert.deepEqual(merged.allowlist, ["OK", "Acme"]);
  assert.equal(merged.ollama.model, "b");
});

test("--lang accepts a language or a locale", () => {
  assert.deepEqual(parseLang("fr"), { lang: "fr", locale: undefined });
  assert.deepEqual(parseLang("fr-ca"), { lang: "fr", locale: "fr-CA" });
  assert.deepEqual(parseLang("en_GB"), { lang: "en", locale: "en-GB" });
  assert.equal(languageInfo("fr").locale, "fr-FR");
  assert.equal(languageInfo("fr", "fr-CA").variant, "Canadian French (fr-CA)");
  assert.equal(languageInfo("de").variant, "de (de)");
});

test("euro and pound amounts written the English way are flagged in French", () => {
  assert.ok(types(runRules([seg("Prix : €12,50")], fr)).includes("format"));
  assert.ok(types(runRules([seg("Prix : 12.50 €")], fr)).includes("format"));
  assert.ok(!types(runRules([seg("Prix : 12,50 €")], fr)).includes("format"));
});

test("releasing moves Unreleased notes under the new version and updates links", async () => {
  const { releaseChangelog, repoUrlOf } = await import("../scripts/changelog.mjs");
  const repoUrl = repoUrlOf({ repository: { url: "git+https://github.com/me/tool.git" } });
  assert.equal(repoUrl, "https://github.com/me/tool");
  const before = "# Changelog\n\n## [Unreleased]\n\n- New rule\n\n## [0.1.0] - 2026-11-13\n\n- First\n\n[Unreleased]: https://github.com/me/tool/compare/v0.1.0...HEAD\n[0.1.0]: https://github.com/me/tool/releases/tag/v0.1.0\n";
  const after = releaseChangelog(before, { version: "0.2.0", date: "2026-12-01", repoUrl });
  assert.match(after, /## \[Unreleased\]\n\n## \[0\.2\.0\] - 2026-12-01\n\n- New rule/);
  assert.match(after, /\[Unreleased\]: https:\/\/github\.com\/me\/tool\/compare\/v0\.2\.0\.\.\.HEAD\n\[0\.2\.0\]: https:\/\/github\.com\/me\/tool\/compare\/v0\.1\.0\.\.\.v0\.2\.0\n\[0\.1\.0\]/);
  assert.equal(releaseChangelog(after, { version: "0.2.0", date: "2026-12-02", repoUrl }), after);
});

test("the version comes from package.json", async () => {
  const { VERSION } = await import("../src/version.js");
  const { readFileSync } = await import("node:fs");
  assert.equal(VERSION, JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version);
});

test("snake_case inside emails and URLs is not a raw code value", () => {
  const texts = [
    "Écrivez à support_team@acme.com",
    "Voir https://example.com/user_settings/null",
    "Consultez acme_docs.io/getting_started",
    "Statut : past_due — support_team@acme.com",
  ];
  const issues = runRules(texts.map((t, i) => seg(t, i + 1)), fr);
  assert.deepEqual(issues.map((i) => [i.segmentId, i.type, i.problem.match(/"([^"]+)"/)[1]]), [[4, "raw-value", "past_due"]]);
});

test("source URL guess handles multi-part locales and regex characters", () => {
  assert.equal(guessSourceUrl("https://example.com/zh-Hant-TW/a", "zh", "en", "zh-Hant-TW"), "https://example.com/a");
  assert.equal(guessSourceUrl("https://example.com/zh_Hant_TW/a", "zh", "en", "zh-Hant-TW"), "https://example.com/a");
  assert.equal(guessSourceUrl("https://example.com/fr/a", "fr(", "en"), null);
  assert.equal(guessSourceUrl("https://example.com/frx/a", "fr.", "en"), null);
});

test("only http and https URLs are accepted", () => {
  assert.ok(isWebUrl("https://example.com/fr"));
  assert.ok(isWebUrl("http://localhost:5173/?lang=fr"));
  assert.ok(!isWebUrl("javascript:alert(1)"));
  assert.ok(!isWebUrl("file:///etc/passwd"));
  assert.ok(!isWebUrl("example.com/fr"));
});

test("--width must be a positive whole number", () => {
  assert.equal(parseWidth(undefined), undefined);
  assert.equal(parseWidth("390"), 390);
  for (const bad of ["390px", "0", "-390", "1.5", "", "abc"]) {
    assert.throws(() => parseWidth(bad), /--width must be a positive whole number/);
  }
});

test("the HTML report only links to http and https pages", async () => {
  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const dir = await mkdtemp(path.join(tmpdir(), "tc-report-"));
  try {
    const page = (url) => ({ url, title: "", htmlLang: "fr", segments: [], issues: [], counts: { high: 0, medium: 0, low: 0 }, skipped: [] });
    const run = { tool: "t", version: "0", startedAt: "x", language: "fr", languageName: "French", checks: ["rules"], model: null };
    await writeReports(dir, { ...run, pages: [page("javascript:alert(1)"), page("https://example.com/fr")] });
    const html = await readFile(path.join(dir, "report.html"), "utf8");
    assert.ok(!html.includes('href="javascript:'));
    assert.ok(html.includes("javascript:alert(1)"));
    assert.ok(html.includes('<a href="https://example.com/fr">'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
