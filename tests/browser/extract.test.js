/**
 * Reading pages in a real browser. Needs Chromium: `npm run setup` (or
 * `npx playwright install chromium`). Runs with `npm run test:smoke`.
 *
 * Pages are served with Playwright's request routing, so no web server is needed.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readUrl } from "../../src/extract.js";

const BASE = "http://pages.test";
let browser;
let context;

before(async () => {
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
});
after(async () => {
  await browser?.close();
});

/** Serves `html` at `path` for this context, then reads it like a check does. */
async function read(path, html, options = {}) {
  await context.route(`${BASE}${path}`, (route) =>
    route.fulfill({ status: options.status ?? 200, contentType: "text/html; charset=utf-8", body: html }),
  );
  return readUrl(context, `${BASE}${path}`, { timeoutSeconds: 10, extraWaitMs: 0, ...options });
}

const texts = (page, kind) => page.segments.filter((s) => !kind || s.kind === kind).map((s) => s.text);

test("a page that keeps loading more as you scroll doesn't hang the check", async () => {
  // Every scroll near the bottom adds another screen of content, forever.
  const endless = `<!doctype html><html lang="fr"><body>
    <h1>Activité</h1>
    <div id="feed"></div>
    <script>
      const feed = document.getElementById("feed");
      const more = () => {
        for (let i = 0; i < 10; i++) {
          const row = document.createElement("p");
          row.style.height = "200px";
          row.textContent = "Nouvelle activité";
          feed.append(row);
        }
      };
      more();
      addEventListener("scroll", () => {
        if (innerHeight + scrollY > document.body.scrollHeight - 1000) more();
      });
    </script></body></html>`;
  const started = Date.now();
  const page = await read("/feed", endless, { scrollLimits: { maxSteps: 8, maxMs: 3000 } });
  assert.ok(Date.now() - started < 8000, `took ${Date.now() - started} ms`);
  assert.ok(texts(page).includes("Activité"));
});

test("an ordinary page is still scrolled to the bottom, so lazy content is read", async () => {
  const lazy = `<!doctype html><html lang="fr"><body>
    <div style="height: 3000px">Haut de page</div>
    <div id="lazy"></div>
    <script>
      new IntersectionObserver(([entry], observer) => {
        if (entry.isIntersecting) {
          document.getElementById("lazy").textContent = "Chargé en bas de page";
          observer.disconnect();
        }
      }).observe(document.getElementById("lazy"));
    </script></body></html>`;
  const page = await read("/lazy", lazy);
  assert.ok(texts(page).includes("Chargé en bas de page"));
});

test("icon labels are read, except in ignored areas and inside an svg's shapes", async () => {
  const icons = `<!doctype html><html lang="fr"><body>
    <p>Menu</p>
    <svg aria-label="Ouvrir le menu" width="20" height="20"><g aria-label="shape group"><circle r="5" /></g></svg>
    <div data-translation-check="ignore">
      <svg aria-label="Close menu" width="20" height="20"></svg>
      <img alt="Ignored picture" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />
    </div>
    <nav class="cookie-banner"><svg aria-label="Accept cookies" width="20" height="20"></svg></nav>
  </body></html>`;
  const page = await read("/icons", icons, { ignoreSelectors: ["[data-translation-check=ignore]", ".cookie-banner"] });
  const labels = texts(page, "aria-label");
  assert.ok(labels.includes("Ouvrir le menu"), "an svg's own label is read");
  assert.ok(!labels.includes("shape group"), "labels inside the svg aren't");
  assert.ok(!labels.includes("Close menu"), "an svg in an ignored area isn't read");
  assert.ok(!labels.includes("Accept cookies"), "nor one under an ignore selector");
  assert.ok(!texts(page, "alt").includes("Ignored picture"));
});

test("the page's HTTP status is reported", async () => {
  const page = await read("/missing", "<!doctype html><title>Introuvable</title><p>Page introuvable</p>", { status: 404 });
  assert.equal(page.status, 404);
});
