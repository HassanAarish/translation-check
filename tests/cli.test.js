import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isMissingBrowser } from "../src/setup.js";
import { NAME, PACKAGE, VERSION } from "../src/version.js";

const run = promisify(execFile);
const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js");

test("the short name drops the npm scope", () => {
  assert.equal(PACKAGE, "@aarishjafri/translation-check");
  assert.equal(NAME, "translation-check");
  assert.match(VERSION, /^\d+\.\d+\.\d+/);
});

test("a missing Playwright browser is recognised", () => {
  assert.ok(isMissingBrowser(new Error("browserType.launch: Executable doesn't exist at /x/chrome")));
  assert.ok(isMissingBrowser(new Error("Please run the following command: npx playwright install")));
  assert.ok(!isMissingBrowser(new Error("net::ERR_NAME_NOT_RESOLVED")));
  assert.ok(!isMissingBrowser(undefined));
});

test("--version and --help work from any folder", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "tc-"));
  try {
    const version = await run(process.execPath, [CLI, "--version"], { cwd });
    assert.equal(version.stdout.trim(), VERSION);
    const help = await run(process.execPath, [CLI, "--help"], { cwd });
    assert.match(help.stdout, /translation-check setup/);
    assert.match(help.stdout, /default: reports, in the current folder/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("an unknown command exits with code 2", async () => {
  await assert.rejects(run(process.execPath, [CLI, "nope"]), (error) => {
    assert.equal(error.code, 2);
    assert.match(error.stderr, /Unknown command "nope"/);
    return true;
  });
});

test("bad --width and non-web URLs are usage errors (exit code 2)", async () => {
  const cases = [
    [["check", "https://example.com/fr", "--width", "390px"], /--width must be a positive whole number/],
    [["check", "javascript:alert(1)"], /Not a valid URL: javascript:alert\(1\)/],
    [["check", "https://example.com/fr", "--source", "file:///etc/passwd"], /Not a valid URL: file:/],
  ];
  for (const [args, message] of cases) {
    await assert.rejects(run(process.execPath, [CLI, ...args]), (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, message);
      return true;
    });
  }
});
