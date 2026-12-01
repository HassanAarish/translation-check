import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * Downloads the Chromium browser Playwright uses to read pages (about 150 MB, once).
 * Runs Playwright's own installer, so the browser always matches the installed Playwright version.
 */
export function runSetup() {
  const require = createRequire(import.meta.url);
  const playwrightCli = path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js");
  console.log("Downloading the Chromium browser used to read pages (about 150 MB, only needed once)…");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [playwrightCli, "install", "chromium"], { stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        console.log("\nReady. Check a page with: translation-check check <url>");
        resolve(0);
      } else {
        reject(new Error(`the browser download failed (exit code ${code}). Try again, or run "npx playwright install chromium".`));
      }
    });
  });
}

/** True when an error means Playwright's browser hasn't been downloaded yet. */
export function isMissingBrowser(error) {
  return /Executable doesn't exist|playwright install/i.test(String(error?.message ?? ""));
}
