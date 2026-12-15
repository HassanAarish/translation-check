import { STOPWORDS, UI_WORDS } from "../wordlists.js";

export const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lower-case words, split on spaces, punctuation and apostrophes ("l'application" -> l, application). */
export function tokenize(text) {
  return (text.toLowerCase().replace(/[’`]/g, "'").match(/[\p{L}]+/gu) ?? []).filter(Boolean);
}

export function languageVotes(text) {
  const words = tokenize(text);
  let en = 0;
  let fr = 0;
  for (const w of words) {
    if (STOPWORDS.en.has(w)) en++;
    if (STOPWORDS.fr.has(w)) fr++;
  }
  return { en, fr, words: words.length };
}

/** Replaces emails, URLs and bare domains with a space ("support_team@acme.com" is not a code value). */
export function stripLinks(text) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/\b[\w-]+\.(?:com|ca|org|net|io)\b\S*/gi, " ");
}

/** True when nothing is left after removing allowed names, emails, URLs, numbers and symbols. */
export function isAllowlisted(text, allowlist = []) {
  let rest = text;
  for (const term of [...allowlist].sort((a, b) => b.length - a.length)) {
    rest = rest.replace(new RegExp(`(?<![\\p{L}])${escapeRegExp(term)}(?![\\p{L}])`, "giu"), " ");
  }
  return !/\p{L}{2,}/u.test(stripLinks(rest));
}

/** Every word is one that means the same in both languages (e.g. "Total", "Description"). */
export function isSameInBoth(text, sameInBoth = []) {
  const words = tokenize(text);
  if (!words.length) return true;
  const set = new Set(sameInBoth.map((w) => w.toLowerCase()));
  return words.every((w) => set.has(w));
}

/**
 * True when a text contains real words (a lower-case word, or a known word of `lang`),
 * not only names and codes like "Maple Court", "INV-002" or "Documentation".
 */
export function hasWords(text, lang) {
  const raw = text.replace(/[’`]/g, "'").match(/\p{L}+/gu) ?? [];
  if (raw.some((w) => w.length >= 3 && w === w.toLowerCase())) return true;
  const known = (w) => STOPWORDS[lang]?.has(w) || UI_WORDS[lang]?.has(w);
  return raw.some((w) => known(w.toLowerCase()));
}

/**
 * Detects text written in `look` (the source language) on a page that should be in `target`.
 * Returns a reason string or null.
 */
export function leftoverReason(text, { look, target }) {
  if (!STOPWORDS[look] || !UI_WORDS[look]) return null;
  const words = tokenize(text);
  if (!words.length) return null;
  const v = languageVotes(text);
  if (v.words >= 3 && v[look] >= 2 && v[look] >= 2 * (v[target] ?? 0) + 1) {
    return "sentence";
  }
  if (words.length <= 4) {
    const known = words.every((w) => UI_WORDS[look].has(w) || STOPWORDS[look].has(w));
    const hasUiWord = words.some((w) => UI_WORDS[look].has(w));
    const hasTargetWord = words.some(
      (w) => STOPWORDS[target]?.has(w) || UI_WORDS[target]?.has(w),
    );
    if (known && hasUiWord && !hasTargetWord) return "label";
  }
  return null;
}

/**
 * @param segments  [{ id, text, kind }]
 * @param options   { lang, sourceLang, allowlist, sameInBoth, sourceTexts:Set|null, glossary }
 */
export function runRules(segments, options) {
  const { lang, sourceLang, allowlist = [], sameInBoth = [], sourceTexts = null, glossary = [] } =
    options;
  const issues = [];
  const add = (segment, issue) => issues.push({ segmentId: segment.id, check: "rules", ...issue });

  for (const segment of segments) {
    const { text } = segment;
    const allowed = isAllowlisted(text, allowlist);

    // 1. Leftover text from the source language.
    let leftover = false;
    if (!allowed && sourceLang) {
      if (sourceTexts?.has(text) && !isSameInBoth(text, sameInBoth) && hasWords(text, sourceLang)) {
        leftover = true;
        add(segment, {
          type: "untranslated",
          severity: "high",
          problem: "Identical to the text on the source-language page — probably not translated.",
        });
      } else {
        const reason = leftoverReason(text, { look: sourceLang, target: lang });
        if (reason && !isSameInBoth(text, sameInBoth)) {
          leftover = true;
          add(segment, {
            type: "untranslated",
            severity: "high",
            problem:
              reason === "sentence"
                ? "This text looks like it is still in the source language."
                : "This label looks like it is still in the source language.",
          });
        }
      }
    }

    // 2. Leaks from the code: placeholders, raw values, broken values.
    const placeholder = text.match(/\{\{?\s*[\w.]+\s*\}?\}|%\{[\w.]+\}|%[sd]\b/);
    if (placeholder) {
      add(segment, {
        type: "placeholder",
        severity: "high",
        problem: `Unfilled placeholder "${placeholder[0]}" is shown to the user.`,
      });
    }
    // Emails and URLs are left out: "support_team@acme.com" or "/api/null" in a link are not leaks.
    const visible = stripLinks(text);
    const broken = visible.match(/\[object Object\]|\bundefined\b|\bNaN\b|\bnull\b|Invalid Date/);
    if (broken) {
      add(segment, {
        type: "broken-value",
        severity: "high",
        problem: `"${broken[0]}" is shown to the user — a value failed to render.`,
      });
    }
    const code = visible.match(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b|\b[a-z]+(?:_[a-z]+)+\b/);
    if (code && !allowed) {
      add(segment, {
        type: "raw-value",
        severity: "medium",
        problem: `Raw code value "${code[0]}" is shown instead of a translated label.`,
      });
    }

    // 3. Formatting that belongs to the other language.
    if (lang === "fr" && !leftover) {
      const enNumber = text.match(/(?<![\d,.])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d,])/);
      const dollarFirst = text.match(/(?<![\p{L}\d])(?:CA|US|AU)?[$€£]\s?\d[\d\s.,]*/u);
      if (dollarFirst) {
        add(segment, {
          type: "format",
          severity: "medium",
          problem: `Amount "${dollarFirst[0].trim()}" uses English formatting; French writes the amount, then the symbol (1 234,50 $ / 1 234,50 €).`,
        });
      }
      if (enNumber && !(dollarFirst && dollarFirst[0].includes(enNumber[0]))) {
        add(segment, {
          type: "format",
          severity: "medium",
          problem: `Number "${enNumber[0]}" uses English formatting (French: 1 234,50).`,
        });
      }
      const clock = text.match(/\b\d{1,2}(?::\d{2})?\s?(?:AM|PM|am|pm|a\.m\.|p\.m\.)(?!\p{L})/u);
      if (clock) {
        add(segment, {
          type: "format",
          severity: "medium",
          problem: `Time "${clock[0]}" uses the 12-hour clock; French uses 24 h (14 h 30).`,
        });
      }
      const decimalPoint = text.match(/(?<![\d.,])\d+\.\d{1,2}\s?[$€£]/);
      if (decimalPoint) {
        add(segment, {
          type: "format",
          severity: "medium",
          problem: `Amount "${decimalPoint[0]}" uses a decimal point; French uses a comma (12,50 €).`,
        });
      }
      const colon = text.match(/[\p{L}\d)»]:(?=\s|$)/u);
      if (colon && !/\d:\d/.test(text) && !/https?:/.test(text)) {
        add(segment, {
          type: "typography",
          severity: "low",
          problem: "French puts a (non-breaking) space before a colon: « Total : ».",
        });
      }
    }

    // 4. Glossary: terms to avoid.
    for (const entry of glossary) {
      const re = new RegExp(`(?<![\\p{L}-])${escapeRegExp(entry.avoid)}(?![\\p{L}-])`, "iu");
      const hit = text.match(re);
      if (hit && !leftover) {
        add(segment, {
          type: "terminology",
          severity: "medium",
          problem: `Uses "${hit[0]}"${entry.note ? ` (${entry.note})` : ""}.`,
          suggestion: `Use "${entry.use}".`,
        });
      }
    }
  }
  return issues;
}

/** Page-level checks that are not tied to a single text. */
export function runPageRules(page, { lang }) {
  const issues = [];
  const htmlLang = (page.htmlLang || "").toLowerCase();
  if (!htmlLang.startsWith(lang.toLowerCase())) {
    issues.push({
      segmentId: null,
      check: "rules",
      type: "html-lang",
      severity: "medium",
      problem: `<html lang="${page.htmlLang || ""}"> does not match the expected language "${lang}". Screen readers and search engines will read the page in the wrong language.`,
    });
  }
  return issues;
}
