import { mkdir } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { chromium } from "playwright";

/**
 * Opens a visible browser so you can sign in by hand, then saves cookies and localStorage
 * to a file. Pass that file to `check --auth` to read pages behind a login.
 */
export async function runLogin(url, savePath) {
  const target = path.resolve(savePath);
  await mkdir(path.dirname(target), { recursive: true });
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  await page.goto(url);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question("\nSign in in the browser window, then press Enter here to save the session… ");
  rl.close();
  await context.storageState({ path: target });
  await browser.close();
  console.log(`Session saved to ${target}`);
  console.log(
    "It contains your login tokens: keep it private. If this folder is a git repository, add " +
      `"${path.relative(process.cwd(), path.dirname(target)) || "."}/" to .gitignore so it's never committed.`,
  );
}
