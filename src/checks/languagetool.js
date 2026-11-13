/**
 * Spelling, grammar and typography through a self-hosted LanguageTool server
 * (docker compose up -d languagetool). Free, and nothing leaves the machine.
 */

const SEPARATOR = "\n\n";

/** Packs segments into texts of at most `maxChars`, remembering where each segment starts. */
export function buildChunks(segments, maxChars = 12000) {
  const chunks = [];
  let current = { text: "", map: [] };
  for (const segment of segments) {
    const piece = segment.text;
    if (current.text && current.text.length + SEPARATOR.length + piece.length > maxChars) {
      chunks.push(current);
      current = { text: "", map: [] };
    }
    if (current.text) current.text += SEPARATOR;
    const start = current.text.length;
    current.text += piece;
    current.map.push({ id: segment.id, start, end: start + piece.length });
  }
  if (current.text) chunks.push(current);
  return chunks;
}

/** Finds the segment a LanguageTool match (offset in the chunk) belongs to. */
export function segmentAt(map, offset) {
  return map.find((m) => offset >= m.start && offset < m.end) ?? null;
}

const CATEGORY = {
  TYPOS: { type: "spelling", severity: "medium" },
  GRAMMAR: { type: "grammar", severity: "medium" },
  CONFUSED_WORDS: { type: "grammar", severity: "medium" },
  AGREEMENT: { type: "grammar", severity: "medium" },
  TYPOGRAPHY: { type: "typography", severity: "low" },
  PUNCTUATION: { type: "typography", severity: "low" },
};

export async function isLanguageToolUp(url) {
  try {
    const res = await fetch(`${url}/v2/languages`, { signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function check(url, text, language, disabledRules) {
  const body = new URLSearchParams({ text, language });
  if (disabledRules.length) body.set("disabledRules", disabledRules.join(","));
  const res = await fetch(`${url}/v2/check`, { method: "POST", body, signal: AbortSignal.timeout(120000) });
  if (!res.ok) {
    const error = new Error(`LanguageTool answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function runLanguageTool(
  segments,
  { url, language, fallbackLanguage, disabledRules = [], allowlist = [] },
) {
  const allowed = allowlist.map((t) => t.toLowerCase());
  const issues = [];
  let lang = language;
  for (const chunk of buildChunks(segments)) {
    let result;
    try {
      result = await check(url, chunk.text, lang, disabledRules);
    } catch (error) {
      // LanguageTool may not know a regional variant (e.g. "fr-BE"): fall back to the base language once.
      if (error.status !== 400 || !fallbackLanguage || lang === fallbackLanguage) throw error;
      lang = fallbackLanguage;
      result = await check(url, chunk.text, lang, disabledRules);
    }
    const { matches = [] } = result;
    for (const m of matches) {
      const where = segmentAt(chunk.map, m.offset);
      if (!where) continue;
      const word = chunk.text.slice(m.offset, m.offset + m.length);
      // Skip a match on an allowed name ("Stripe", or one word of "Acme Cloud"), never on words that merely contain one.
      const w = word.trim().toLowerCase();
      if (w && allowed.some((a) => a === w || a.split(/\s+/).includes(w))) continue;
      const kind = CATEGORY[m.rule?.category?.id] ?? { type: "style", severity: "low" };
      const suggestions = (m.replacements ?? []).slice(0, 3).map((r) => r.value);
      issues.push({
        segmentId: where.id,
        check: "languagetool",
        type: kind.type,
        severity: kind.severity,
        problem: `${m.message}${word ? ` ("${word}")` : ""}`,
        suggestion: suggestions.length ? suggestions.join(" / ") : undefined,
        rule: m.rule?.id,
      });
    }
  }
  return issues;
}
