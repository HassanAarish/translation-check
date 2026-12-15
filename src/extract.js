/**
 * Opens a page in Chromium and reads every text a user can see or hear, from top to bottom:
 * visible text, screen-reader text, placeholders, alt text, aria-labels, tooltips,
 * select options, the page title and meta description.
 */

/** Scrolling stops after this many steps or this long, whichever comes first. */
export const SCROLL_LIMITS = { maxSteps: 60, maxMs: 15_000 };

/**
 * Scrolls down the page so lazy-loaded content appears. The height is read again at every
 * step (lazy sections make the page taller), so on a page that keeps loading more as you
 * scroll (a feed, an endless list) it would never reach the bottom: the limits stop it.
 */
export async function autoScroll(page, limits = SCROLL_LIMITS) {
  await page.evaluate(async ({ maxSteps, maxMs }) => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    const started = Date.now();
    let steps = 0;
    for (let y = 0; y < document.body.scrollHeight && steps < maxSteps && Date.now() - started < maxMs; y += step) {
      window.scrollTo(0, y);
      steps += 1;
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  }, limits);
}

/** Runs inside the browser. Must be self-contained. */
function readPage(ignoreSelectors) {
  const ignore = ignoreSelectors.join(",");
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "CODE", "PRE", "KBD", "SAMP"]);
  const displayCache = new Map();
  const display = (el) => {
    if (!displayCache.has(el)) displayCache.set(el, getComputedStyle(el).display);
    return displayCache.get(el);
  };
  const isIgnored = (el) => (ignore ? !!el.closest(ignore) : false) || !!el.closest("svg");
  const visible = (el) =>
    el.checkVisibility
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : !!el.offsetParent;

  const pathOf = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4 && node !== document.body) {
      let part = node.tagName.toLowerCase();
      if (node.id && !/\d{4,}|^:r/.test(node.id)) {
        parts.unshift(`${part}#${node.id}`);
        break;
      }
      const classes = [...node.classList]
        .filter((c) => /^[a-z][\w-]{1,30}$/i.test(c) && !/\d{3,}|^css-|^sc-|^_/.test(c))
        .slice(0, 2);
      if (classes.length) part += `.${classes.join(".")}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };

  const clipped = (el) => {
    const cs = getComputedStyle(el);
    const hides =
      /hidden|clip/.test(`${cs.overflow} ${cs.overflowX} ${cs.overflowY}`) || cs.textOverflow === "ellipsis";
    return hides && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2);
  };

  const out = [];
  const push = (text, el, kind, extra = {}) => {
    const clean = (text || "").replace(/\s+/g, " ").trim();
    if (!clean || !/\p{L}/u.test(clean)) return;
    const box = el ? el.getBoundingClientRect() : { top: 0, left: 0 };
    out.push({
      text: clean,
      kind,
      path: el ? pathOf(el) : kind,
      y: Math.round(box.top + window.scrollY),
      x: Math.round(box.left + window.scrollX),
      ...extra,
    });
  };

  // Visible text, grouped by the nearest block element so "Click <a>here</a> to start" stays one text.
  const blockOf = (el) => {
    let node = el;
    while (node.parentElement && ["inline", "contents"].includes(display(node)) && node !== document.body) {
      node = node.parentElement;
    }
    return node;
  };
  const groups = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName) || isIgnored(parent)) return NodeFilter.FILTER_REJECT;
      return node.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (parent.tagName === "OPTION" || parent.tagName === "OPTGROUP") {
      push(node.textContent, parent.closest("select") || parent, "option");
      continue;
    }
    if (!visible(parent)) continue;
    const block = blockOf(parent);
    // A link or button inside the block (e.g. one menu item among several).
    const owner = parent.closest("a, button, label, summary, [role=button], [role=menuitem], [role=tab]");
    const group = groups.get(block) ?? { parts: [] };
    const r = parent.getBoundingClientRect();
    group.parts.push({
      text: node.textContent,
      owner: owner && block.contains(owner) && owner !== block ? owner : null,
      shown: r.width > 1 || r.height > 1,
    });
    groups.set(block, group);
  }
  const emit = (parts, el) => {
    const srOnly = !parts.some((p) => p.shown);
    push(parts.map((p) => p.text).join(" "), el, srOnly ? "screen-reader" : "text", { clipped: clipped(el) });
  };
  for (const [block, group] of groups) {
    // Only links/buttons, no loose text (a menu, a button bar): read each one on its own.
    // Loose text around a link ("Read our <a>policy</a> first") stays one sentence.
    if (group.parts.every((p) => p.owner)) {
      const byOwner = new Map();
      for (const part of group.parts) byOwner.set(part.owner, [...(byOwner.get(part.owner) ?? []), part]);
      for (const [owner, parts] of byOwner) emit(parts, owner);
    } else {
      emit(group.parts, block);
    }
  }

  // Attributes people see or hear.
  const ATTRS = [
    ["placeholder", "placeholder"],
    ["alt", "alt"],
    ["aria-label", "aria-label"],
    ["title", "tooltip"],
    ["aria-placeholder", "placeholder"],
  ];
  for (const [attr, kind] of ATTRS) {
    for (const el of document.body.querySelectorAll(`[${attr}]`)) {
      // An <svg>'s own label (an icon's aria-label) is read; the shapes inside it aren't.
      // Areas the user ignored are skipped either way.
      const insideSvg = el.tagName.toLowerCase() !== "svg" && !!el.closest("svg");
      if ((ignore && el.closest(ignore)) || insideSvg) continue;
      push(el.getAttribute(attr), el, kind);
    }
  }
  for (const el of document.body.querySelectorAll(
    "input[type=submit][value], input[type=button][value], input[type=reset][value]",
  )) {
    push(el.value, el, "button");
  }

  // Head.
  push(document.title, null, "page-title");
  const meta = (sel) => document.querySelector(sel)?.getAttribute("content");
  push(meta('meta[name="description"]'), null, "meta-description");
  push(meta('meta[property="og:title"]'), null, "og:title");
  push(meta('meta[property="og:description"]'), null, "og:description");

  return {
    htmlLang: document.documentElement.getAttribute("lang") || "",
    title: document.title,
    finalUrl: location.href,
    segments: out,
  };
}

/** Same text in the same role appears once; we keep how many times and the first position. */
export function dedupeSegments(raw) {
  const head = new Set(["page-title", "meta-description", "og:title", "og:description"]);
  const sorted = [...raw].sort((a, b) => {
    const ha = head.has(a.kind) ? 0 : 1;
    const hb = head.has(b.kind) ? 0 : 1;
    return ha - hb || a.y - b.y || a.x - b.x;
  });
  const byKey = new Map();
  for (const s of sorted) {
    // The title, meta and social descriptions often repeat each other: read the head text once.
    const key = `${head.has(s.kind) ? "head" : s.kind}\u0000${s.text}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      existing.clipped ||= !!s.clipped;
    } else {
      byKey.set(key, { ...s, count: 1, clipped: !!s.clipped });
    }
  }
  return [...byKey.values()].map((s, i) => ({ id: i + 1, ...s }));
}

export async function readUrl(
  context,
  url,
  { timeoutSeconds = 60, extraWaitMs = 1500, waitFor, ignoreSelectors = [], screenshotPath, scrollLimits },
) {
  const page = await context.newPage();
  try {
    const response = await page.goto(url, { waitUntil: "load", timeout: timeoutSeconds * 1000 });
    await page.waitForLoadState("networkidle", { timeout: timeoutSeconds * 1000 }).catch(() => {});
    if (waitFor) await page.waitForSelector(waitFor, { timeout: timeoutSeconds * 1000 });
    await autoScroll(page, scrollLimits);
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(extraWaitMs);
    const result = await page.evaluate(readPage, ignoreSelectors);
    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    }
    return { ...result, status: response?.status() ?? null, segments: dedupeSegments(result.segments) };
  } finally {
    await page.close();
  }
}
