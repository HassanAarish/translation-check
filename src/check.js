import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { languageInfo } from "./config.js";
import { NAME, VERSION } from "./version.js";
import { readUrl } from "./extract.js";
import { escapeRegExp, runRules, runPageRules } from "./checks/rules.js";
import { isLanguageToolUp, runLanguageTool } from "./checks/languagetool.js";
import { ollamaModels, runLlm } from "./checks/llm.js";
import { countBySeverity, mergeIssues, printPage, sortIssues, writeReports } from "./report.js";

const slug = (url) =>
  url
    .replace(/^https?:\/\//, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 80);

/** Builds the source-language URL for a page: `?lang=en` style, or `/fr/...` -> `/...`. */
export function guessSourceUrl(url, lang, sourceLang, locale) {
  const u = new URL(url);
  if (u.searchParams.has("lang")) {
    u.searchParams.set("lang", sourceLang);
    return u.toString();
  }
  // "/fr/…", "/fr-ca/…" or "/fr_CA/…" -> "/…"
  const codes = [locale, lang].filter(Boolean).flatMap((c) => [c, c.replaceAll("-", "_")]);
  const prefix = new RegExp(`^/(?:${codes.map(escapeRegExp).join("|")})(?=/|$)`, "i");
  if (prefix.test(u.pathname)) {
    u.pathname = u.pathname.replace(prefix, "") || "/";
    return u.toString();
  }
  return null;
}

/**
 * Reads the source-language page for the comparison. Returns `{ texts }`, or `{ skipped }`
 * with the reason when it can't be used: it failed to load (a timeout, a missing `--wait-for`
 * element) or answered with an error status (its texts would be an error page's). Either
 * way the target page is still checked; only the comparison is skipped.
 */
export async function readSourceTexts(context, sourceUrl, options, read = readUrl) {
  let source;
  try {
    source = await read(context, sourceUrl, options);
  } catch (error) {
    return { skipped: `comparison skipped: could not read ${sourceUrl} (${error.message.split("\n")[0]})` };
  }
  if (source.status && source.status >= 400) {
    return { skipped: `comparison skipped: ${sourceUrl} answered HTTP ${source.status}` };
  }
  return { texts: new Set(source.segments.map((s) => s.text)) };
}

/**
 * Creates `<out>/<stamp>` for the report, or `<stamp>-2`, `<stamp>-3`… when a run that
 * started in the same second already has that folder. Returns the folder's path.
 */
export async function makeReportDir(out, stamp) {
  await mkdir(out, { recursive: true });
  for (let n = 1; ; n++) {
    const dir = path.resolve(out, n === 1 ? stamp : `${stamp}-${n}`);
    try {
      await mkdir(dir);
      return dir;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}

/** Fails early, with a clear message, when the --auth session file doesn't exist. */
export async function checkAuthFile(file) {
  if (!file) return;
  try {
    await access(file);
  } catch {
    throw new Error(`--auth: no file at ${path.resolve(file)} (save a session first with the login command)`);
  }
}

export async function runCheck(urls, opts, config) {
  await checkAuthFile(opts.auth);
  const lang = opts.lang;
  const info = languageInfo(lang, opts.locale);
  const sourceLang = opts.sourceLang ?? info.other;
  // Glossary entries for the language ("fr") and for the exact locale ("fr-CA") both apply.
  const glossary = [...(config.glossary?.[lang] ?? []), ...(config.glossary?.[info.locale] ?? [])];
  const startedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  // Which optional checks can run?
  const checks = ["rules"];
  const notes = [];
  let ltLanguage = null;
  if (opts.languagetool) {
    ltLanguage = config.languagetool.language?.[info.locale] ?? config.languagetool.language?.[lang] ?? info.locale;
    if (await isLanguageToolUp(config.languagetool.url)) {
      checks.push("languagetool");
    } else {
      notes.push(
        `LanguageTool skipped: no server at ${config.languagetool.url} (start it with "docker compose up -d")`,
      );
    }
  }
  const model = opts.model ?? config.ollama.model;
  if (opts.llm) {
    try {
      const models = await ollamaModels(config.ollama.host);
      const found = models.some((m) => m === model || m === `${model}:latest`);
      if (found) checks.push("ai");
      else notes.push(`AI review skipped: model "${model}" is not installed (run "ollama pull ${model}")`);
    } catch {
      notes.push(`AI review skipped: Ollama is not running at ${config.ollama.host} (run "ollama serve")`);
    }
  }
  console.log(`${NAME} v${VERSION}`);
  for (const note of notes) console.warn(`! ${note}`);

  const browser = await chromium.launch({ headless: !opts.headed });
  const pages = [];
  let outDir;
  try {
    const makeContext = (locale) =>
      browser.newContext({
        storageState: opts.auth || undefined,
        locale,
        extraHTTPHeaders: { "Accept-Language": locale },
        viewport: { width: opts.width ?? config.browser.width, height: config.browser.height },
        ignoreHTTPSErrors: true,
      });
    const context = await makeContext(info.locale);
    const sourceContext =
      opts.compare && sourceLang ? await makeContext(languageInfo(sourceLang).locale) : null;
    // Created only once the browser and its pages are ready, so a failed start leaves no empty report folder.
    outDir = await makeReportDir(opts.out, startedAt.replace(/[:]/g, "-"));
    await mkdir(path.join(outDir, "screenshots"), { recursive: true });

    for (const url of urls) {
      console.log(`\n→ Reading ${url}`);
      const result = {
        url,
        title: "",
        htmlLang: "",
        segments: [],
        issues: [],
        counts: { high: 0, medium: 0, low: 0 },
        skipped: [...notes],
      };
      try {
        const screenshot = path.join("screenshots", `${pages.length + 1}-${slug(url)}.png`);
        const page = await readUrl(context, url, {
          ...config.browser,
          waitFor: opts.waitFor,
          ignoreSelectors: config.ignoreSelectors ?? [],
          screenshotPath: opts.screenshots ? path.join(outDir, screenshot) : null,
        });
        Object.assign(result, {
          title: page.title,
          htmlLang: page.htmlLang,
          finalUrl: page.finalUrl,
          status: page.status,
          segments: page.segments,
          screenshot: opts.screenshots ? screenshot : null,
        });
        if (page.status && page.status >= 400) {
          result.skipped.push(`the page answered HTTP ${page.status}`);
        }
        if (/\/(login|signin|sign-in)\b/i.test(page.finalUrl) && !/\/(login|signin|sign-in)\b/i.test(url)) {
          result.skipped.push(
            "the page redirected to a login screen — save a session with the login command and pass --auth",
          );
        }
        console.log(`  ${page.segments.length} texts read`);

        // Optional: the same page in the source language, to spot texts that were not translated.
        let sourceTexts = null;
        const sourceUrl = opts.compare ? (opts.source ?? guessSourceUrl(url, lang, sourceLang, info.locale)) : null;
        if (opts.compare && !sourceUrl) {
          result.skipped.push("comparison skipped: could not guess the source-language URL (use --source)");
        }
        if (sourceUrl && sourceContext) {
          console.log(`  comparing with ${sourceUrl}`);
          const compared = await readSourceTexts(sourceContext, sourceUrl, {
            ...config.browser,
            waitFor: opts.waitFor,
            ignoreSelectors: config.ignoreSelectors ?? [],
          });
          if (compared.texts) {
            sourceTexts = compared.texts;
            result.sourceUrl = sourceUrl;
          } else {
            result.skipped.push(compared.skipped);
            console.warn(`  ! ${compared.skipped}`);
          }
        }

        const issues = [
          ...runPageRules(page, { lang }),
          ...runRules(page.segments, {
            lang,
            sourceLang,
            allowlist: config.allowlist,
            sameInBoth: config.sameInBoth,
            sourceTexts,
            glossary,
          }),
        ];
        // Texts already known to be untranslated are not sent for spelling checks in the wrong language.
        const untranslated = new Set(issues.filter((i) => i.type === "untranslated").map((i) => i.segmentId));
        if (checks.includes("languagetool")) {
          console.log("  LanguageTool…");
          try {
            issues.push(
              ...(await runLanguageTool(
                page.segments.filter((s) => !untranslated.has(s.id)),
                { ...config.languagetool, language: ltLanguage, fallbackLanguage: lang, allowlist: config.allowlist },
              )),
            );
          } catch (error) {
            result.skipped.push(`LanguageTool failed: ${error.message}`);
          }
        }
        if (checks.includes("ai") && page.segments.length) {
          try {
            issues.push(
              ...(await runLlm(page.segments, {
                ...config.ollama,
                model,
                language: info.name,
                variant: info.variant,
                allowlist: config.allowlist,
                glossary,
                url,
                title: page.title,
                onProgress: (n, total) => process.stdout.write(`\r  AI review: batch ${n}/${total}…`),
              })),
            );
            process.stdout.write("\n");
          } catch (error) {
            process.stdout.write("\n");
            result.skipped.push(`AI review failed: ${error.message}`);
          }
        }
        result.issues = sortIssues(mergeIssues(issues), page.segments);
        result.counts = countBySeverity(result.issues);
      } catch (error) {
        result.error = error.message.split("\n")[0];
        console.error(`  ✗ ${result.error}`);
      }
      pages.push(result);
      printPage(result);
    }
  } finally {
    await browser.close();
  }

  const run = {
    tool: NAME,
    version: VERSION,
    startedAt,
    language: lang,
    languageName: info.variant,
    checks,
    model: checks.includes("ai") ? model : null,
    pages,
  };
  await writeReports(outDir, run);
  const total = countBySeverity(pages.flatMap((p) => p.issues));
  console.log(`\n${"═".repeat(80)}`);
  console.log(`Done: ${total.high} high · ${total.medium} medium · ${total.low} low`);
  console.log(`Report: ${path.join(outDir, "report.html")}`);
  return { run, total, failed: pages.some((p) => p.error) };
}
