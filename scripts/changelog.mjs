#!/usr/bin/env node
/**
 * Runs during `npm version <patch|minor|major>` (the "version" script in package.json).
 * Moves the "Unreleased" notes in CHANGELOG.md under a heading for the new version
 * from package.json, dated today, and updates the comparison links at the bottom.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Pure function so it can be tested. Returns the changelog unchanged if the version is already there. */
export function releaseChangelog(text, { version, date, repoUrl }) {
  if (text.includes(`## [${version}]`)) return text;
  if (!/^## \[Unreleased\][ \t]*$/m.test(text)) {
    throw new Error('CHANGELOG.md has no "## [Unreleased]" heading.');
  }
  let out = text.replace(/^## \[Unreleased\][ \t]*$/m, `## [Unreleased]\n\n## [${version}] - ${date}`);

  const unreleasedLink = /^\[Unreleased\]: .*\/compare\/(v[^.\s][^\s]*?)\.\.\.HEAD[ \t]*$/m;
  const previous = out.match(unreleasedLink)?.[1];
  const versionLink = previous
    ? `[${version}]: ${repoUrl}/compare/${previous}...v${version}`
    : `[${version}]: ${repoUrl}/releases/tag/v${version}`;
  const newUnreleased = `[Unreleased]: ${repoUrl}/compare/v${version}...HEAD`;

  if (previous) {
    out = out.replace(unreleasedLink, `${newUnreleased}\n${versionLink}`);
  } else if (/^\[Unreleased\]: .*$/m.test(out)) {
    out = out.replace(/^\[Unreleased\]: .*$/m, `${newUnreleased}\n${versionLink}`);
  } else {
    out = `${out.trimEnd()}\n\n${newUnreleased}\n${versionLink}\n`;
  }
  return out;
}

export function repoUrlOf(pkg) {
  const url = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (!url) throw new Error("package.json has no repository URL.");
  return url.replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const file = path.join(root, "CHANGELOG.md");
  const before = readFileSync(file, "utf8");
  const after = releaseChangelog(before, {
    version: pkg.version,
    date: new Date().toISOString().slice(0, 10),
    repoUrl: repoUrlOf(pkg),
  });
  if (after !== before) {
    writeFileSync(file, after);
    console.log(`CHANGELOG.md: added ${pkg.version}`);
  } else {
    console.log(`CHANGELOG.md already has ${pkg.version}`);
  }
}
