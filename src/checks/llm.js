/**
 * AI review by a local model served by Ollama (https://ollama.com). Free and offline.
 * The model reads the page's texts in order, in batches, and reports real problems only.
 */

const TYPES = [
  "untranslated",
  "mistranslation",
  "grammar",
  "spelling",
  "terminology",
  "regional",
  "style",
  "inconsistency",
];

const SCHEMA = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          type: { type: "string", enum: TYPES },
          severity: { type: "string", enum: ["high", "medium", "low"] },
          problem: { type: "string" },
          suggestion: { type: "string" },
        },
        required: ["id", "type", "severity", "problem"],
      },
    },
  },
  required: ["issues"],
};

export function buildPrompt({ language, variant, allowlist, glossary, explainIn, url, title }) {
  const preferred = glossary.length
    ? `\nPreferred terms for this product:\n${glossary.map((g) => `- "${g.use}", not "${g.avoid}"`).join("\n")}\n`
    : "";
  return `You are a senior ${variant} translator reviewing the user interface of a web application before release.
You receive numbered texts read from top to bottom on one page (${url}${title ? `, title "${title}"` : ""}). The whole page should be in ${language} (${variant}).

Report ONLY real problems:
- untranslated: text still in English or another language
- mistranslation: wrong or misleading meaning for a web interface
- grammar / spelling: agreement, conjugation, accents, typos
- terminology: wrong technical or business term, or not the preferred term
- regional: wording that is wrong for ${variant} (e.g. a European French term where Canadian French is expected)
- inconsistency: the same thing named differently on this page
- style: clearly unnatural or machine-translated phrasing
${preferred}
Do NOT report:
- product, brand, plan and company names: ${allowlist.join(", ")}
- names of people, emails, URLs, numbers, prices, dates that are correctly formatted
- data that users typed (addresses, titles of their records) — only interface text matters
- acceptable alternative wordings or personal preference
- capitalization of single labels

When a text is fine, say nothing about it. If the page has no problem, return an empty list.
"problem" explains the issue in ${explainIn}, in one sentence. "suggestion" is the corrected ${language} text.
Use the number in brackets as "id". Severity: high = wrong meaning or untranslated, medium = clear error, low = polish.`;
}

export async function ollamaModels(host) {
  const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
  const { models = [] } = await res.json();
  return models.map((m) => m.name);
}

async function chat(host, payload, timeoutMs) {
  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Ollama answered ${res.status}: ${text}`);
  return JSON.parse(text);
}

export async function runLlm(segments, options) {
  const {
    host,
    model,
    batchSize = 30,
    numCtx = 8192,
    timeoutMinutes = 15,
    onProgress = () => {},
  } = options;
  const system = buildPrompt(options);
  const byId = new Map(segments.map((s) => [s.id, s]));
  const issues = [];
  const batches = [];
  for (let i = 0; i < segments.length; i += batchSize) batches.push(segments.slice(i, i + batchSize));

  let useThink = true;
  for (const [index, batch] of batches.entries()) {
    onProgress(index + 1, batches.length);
    const user = batch.map((s) => `[${s.id}] ${s.text.slice(0, 600)}`).join("\n");
    const payload = {
      model,
      stream: false,
      format: SCHEMA,
      keep_alive: "10m",
      options: { temperature: 0, num_ctx: numCtx },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    };
    let answer;
    try {
      answer = await chat(host, useThink ? { ...payload, think: false } : payload, timeoutMinutes * 60000);
    } catch (error) {
      // Models without a thinking mode reject the `think` flag: retry once without it.
      if (useThink && /think/i.test(error.message)) {
        useThink = false;
        answer = await chat(host, payload, timeoutMinutes * 60000);
      } else {
        throw error;
      }
    }
    let parsed;
    try {
      parsed = JSON.parse(answer.message?.content ?? "{}");
    } catch {
      continue; // A malformed answer only loses this batch.
    }
    for (const item of parsed.issues ?? []) {
      const segment = byId.get(item.id);
      if (!segment || !batch.includes(segment)) continue; // ignore invented ids
      const suggestion = item.suggestion?.trim();
      const same = (a) => a.replace(/[\s\u00a0\u202f]+/g, "").toLowerCase();
      if (suggestion && same(suggestion) === same(segment.text)) continue; // "fix" identical to the original
      issues.push({
        segmentId: segment.id,
        check: "ai",
        type: TYPES.includes(item.type) ? item.type : "style",
        severity: ["high", "medium", "low"].includes(item.severity) ? item.severity : "low",
        problem: item.problem,
        suggestion: suggestion || undefined,
      });
    }
  }
  return issues;
}
