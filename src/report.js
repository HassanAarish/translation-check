import { writeFile } from "node:fs/promises";
import path from "node:path";
import { isWebUrl } from "./config.js";

const RANK = { high: 0, medium: 1, low: 2 };
const COLORS = { high: "\x1b[31m", medium: "\x1b[33m", low: "\x1b[36m" };
const RESET = "\x1b[0m";
const DIM = "\x1b[2m";

/** Removes duplicates: the same problem type on the same text found by two checks is kept once. */
export function mergeIssues(issues) {
  const order = { rules: 0, languagetool: 1, ai: 2 };
  const sorted = [...issues].sort((a, b) => order[a.check] - order[b.check]);
  const seen = new Set();
  const out = [];
  for (const issue of sorted) {
    const type = ["untranslated", "mistranslation"].includes(issue.type) ? "untranslated" : issue.type;
    const key =
      issue.check === "ai" ? `${issue.segmentId}|${type}` : `${issue.segmentId}|${type}|${issue.problem}`;
    const anyKey = `${issue.segmentId}|${type}`;
    if (seen.has(key) || (issue.check === "ai" && seen.has(anyKey))) continue;
    seen.add(key);
    seen.add(anyKey);
    out.push(issue);
  }
  return out;
}

export function sortIssues(issues, segments) {
  const pos = new Map(segments.map((s, i) => [s.id, i]));
  return [...issues].sort(
    (a, b) =>
      (pos.get(a.segmentId) ?? -1) - (pos.get(b.segmentId) ?? -1) || RANK[a.severity] - RANK[b.severity],
  );
}

export function countBySeverity(issues) {
  const counts = { high: 0, medium: 0, low: 0 };
  for (const i of issues) counts[i.severity] += 1;
  return counts;
}

const short = (text, n = 90) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

export function printPage(result) {
  const { url, issues, segments, counts, skipped } = result;
  const byId = new Map(segments.map((s) => [s.id, s]));
  console.log(`\n${"─".repeat(80)}\n${url}`);
  console.log(
    `${segments.length} texts read · ${COLORS.high}${counts.high} high${RESET} · ${COLORS.medium}${counts.medium} medium${RESET} · ${COLORS.low}${counts.low} low${RESET}`,
  );
  for (const note of skipped) console.log(`${DIM}  (${note})${RESET}`);
  for (const issue of issues) {
    const seg = byId.get(issue.segmentId);
    const color = COLORS[issue.severity];
    console.log(
      `${color}[${issue.severity.toUpperCase()}]${RESET} ${issue.type} ${DIM}(${issue.check})${RESET}${seg ? `  "${short(seg.text)}"` : ""}`,
    );
    console.log(`    ${issue.problem}`);
    if (issue.suggestion) console.log(`    → ${issue.suggestion}`);
    if (seg) console.log(`    ${DIM}${seg.kind} · ${seg.path}${RESET}`);
  }
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function pageHtml(result, index) {
  const byId = new Map(result.segments.map((s) => [s.id, s]));
  const rows = result.issues
    .map((issue) => {
      const seg = byId.get(issue.segmentId);
      return `<tr class="sev-${issue.severity}" data-sev="${issue.severity}">
  <td><span class="badge ${issue.severity}">${issue.severity}</span></td>
  <td>${esc(issue.type)}<div class="muted">${esc(issue.check === "ai" ? "AI review — verify" : issue.check)}</div></td>
  <td class="text">${seg ? esc(seg.text) : "<em>whole page</em>"}${seg?.count > 1 ? `<div class="muted">shown ${seg.count}×</div>` : ""}</td>
  <td>${esc(issue.problem)}${issue.suggestion ? `<div class="fix">→ ${esc(issue.suggestion)}</div>` : ""}</td>
  <td class="muted">${seg ? `${esc(seg.kind)}<br>${esc(seg.path)}` : ""}</td>
</tr>`;
    })
    .join("\n");
  const clipped = result.segments.filter((s) => s.clipped);
  return `<section>
  <h2>${index + 1}. ${isWebUrl(result.url) ? `<a href="${esc(result.url)}">${esc(result.url)}</a>` : esc(result.url)}</h2>
  <p class="muted">${esc(result.title)} · lang="${esc(result.htmlLang)}" · ${result.segments.length} texts read ·
  <strong class="high">${result.counts.high} high</strong> · <strong class="medium">${result.counts.medium} medium</strong> · <strong class="low">${result.counts.low} low</strong>
  ${result.screenshot ? ` · <a href="${esc(result.screenshot)}">full-page screenshot</a>` : ""}</p>
  ${result.skipped.length ? `<p class="muted">${result.skipped.map(esc).join(" · ")}</p>` : ""}
  ${result.error ? `<p class="high">Could not check this page: ${esc(result.error)}</p>` : ""}
  ${rows ? `<table><thead><tr><th>Severity</th><th>Type</th><th>Text on the page</th><th>Problem</th><th>Where</th></tr></thead><tbody>${rows}</tbody></table>` : result.error ? "" : "<p>No problems found.</p>"}
  ${clipped.length ? `<details><summary>${clipped.length} text(s) cut off by their box — check the layout</summary><ul>${clipped.map((s) => `<li>${esc(s.text)} <span class="muted">${esc(s.path)}</span></li>`).join("")}</ul></details>` : ""}
  <details><summary>All ${result.segments.length} texts read, top to bottom</summary><ol>${result.segments.map((s) => `<li>${esc(s.text)} <span class="muted">${esc(s.kind)}</span></li>`).join("")}</ol></details>
</section>`;
}

export async function writeReports(dir, run) {
  await writeFile(path.join(dir, "report.json"), JSON.stringify(run, null, 2));
  const total = countBySeverity(run.pages.flatMap((p) => p.issues));
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Translation check — ${esc(run.language)} — ${esc(run.startedAt)}</title>
<style>
  body{font:14px/1.45 system-ui,sans-serif;margin:24px auto;max-width:1400px;padding:0 16px;color:#1f2328}
  h1{font-size:22px;margin:0 0 4px} h2{font-size:17px;margin:28px 0 4px;word-break:break-all}
  table{border-collapse:collapse;width:100%;margin-top:8px} th,td{border-bottom:1px solid #e5e7eb;padding:8px;text-align:left;vertical-align:top}
  th{background:#f6f8fa;position:sticky;top:0} .text{max-width:380px;font-weight:500}
  .muted{color:#6b7280;font-size:12px;font-weight:400} .fix{color:#116329;margin-top:4px}
  .badge{display:inline-block;padding:1px 8px;border-radius:10px;color:#fff;font-size:12px}
  .badge.high{background:#cf222e} .badge.medium{background:#bf8700} .badge.low{background:#0969da}
  strong.high,p.high{color:#cf222e} strong.medium{color:#9a6700} strong.low{color:#0969da}
  .filters{margin:12px 0;display:flex;gap:16px} details{margin-top:10px} li{margin:2px 0}
</style></head><body>
<h1>Translation check — ${esc(run.languageName)}</h1>
<p class="muted">${esc(run.tool)} v${esc(run.version)} · ${esc(run.startedAt)} · ${run.pages.length} page(s) · checks: ${esc(run.checks.join(", "))}${run.model ? ` · model ${esc(run.model)}` : ""}</p>
<p><strong class="high">${total.high} high</strong> · <strong class="medium">${total.medium} medium</strong> · <strong class="low">${total.low} low</strong></p>
<div class="filters">${["high", "medium", "low"].map((s) => `<label><input type="checkbox" checked data-filter="${s}"> ${s}</label>`).join("")}</div>
${run.pages.map(pageHtml).join("\n")}
<script>
document.querySelectorAll('[data-filter]').forEach(box=>box.addEventListener('change',()=>{
  document.querySelectorAll('tr[data-sev="'+box.dataset.filter+'"]').forEach(r=>r.hidden=!box.checked);
}));
</script>
</body></html>`;
  await writeFile(path.join(dir, "report.html"), html);
}
