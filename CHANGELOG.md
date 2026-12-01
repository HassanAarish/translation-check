# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.2] - 2026-12-01

### Fixed

- In `report.html`, the "high" severity badges showed no text: the text was red on a red background. They now read "high" in white, like the other badges.

## [0.1.1] - 2026-12-01

First release on npm, as [`@aarishjafri/translation-check`](https://www.npmjs.com/package/@aarishjafri/translation-check). The name `translation-check` was already taken on npm. The command is still `translation-check`.

### Added

- `setup` command (`translation-check setup`) that downloads the browser used to read pages, matching the installed Playwright version.
- A clear message saying to run `setup` when the browser isn't installed yet, instead of Playwright's error.
- Install instructions for npm (`npm install -g`, `npx`, or as a dev dependency), and a CI example.
- An end-to-end smoke test in a real browser (`npm run test:smoke`), run in CI with the unit tests on Node 22 and 24.
- Releases are published to npm automatically from GitHub Actions with provenance, using npm trusted publishing.
- Dependabot, issue forms (bug, false positive or missed problem, feature request), a pull request template, `CODE_OF_CONDUCT.md`, `SECURITY.md` and `.nvmrc`.

### Fixed

- Reports are saved in `reports/` in the folder the command is run from. Before, they went inside the package's install folder, which after `npm install` is inside `node_modules`, or fails with a permission error for a global install.
- A run that fails before the browser starts no longer leaves an empty report folder.
- After `login`, the message no longer claims `auth/` is git-ignored. That's only true in this repository, so it now says to add the folder to `.gitignore`.
- `package-lock.json` had a stale version (`1.0.0`).

### Changed

- Help text, README and error messages use the `translation-check <command>` form, which works after installing from npm. In a clone, `npm run check -- …` still works.
- README links use full GitHub addresses, so they also work on the npm page.

## [0.1.0] - 2026-11-13

First public release.

### Added

- `check` command: opens one or more URLs in Chromium (Playwright) and reads every text from top to bottom. That includes visible text, screen-reader text, placeholders, alt text, `aria-label`, tooltips, select options, the page title and meta descriptions.
- Rule-based checks, always on:
  - text left in the source language (English ↔ French)
  - texts identical to the source-language page, with the source URL guessed from `?lang=` or a `/fr/` / `/fr-ca/` path prefix
  - unfilled placeholders (`{count}`, `%s`)
  - `undefined`, `NaN`, `null`, `[object Object]`, `Invalid Date`
  - raw code values (`USER_BLOCKED`, `past_due`)
  - English number, money and time formats on French pages
  - missing space before a colon in French
  - glossary terms to avoid
  - `<html lang>` not matching the expected language
- Spelling and grammar through a self-hosted LanguageTool server, with `docker-compose.yml` included.
- AI review through a local Ollama model (default `qwen3:8b`). It uses structured JSON output, drops suggestions identical to the original, and drops findings already reported by the rules.
- Detection of text cut off by its container.
- Reports: a coloured terminal summary, `report.json`, and a self-contained `report.html` with severity filters, suggested fixes, element paths, full-page screenshots and every text read.
- `login` command: saves a signed-in browser session, so pages behind a login can be checked with `--auth`.
- Locale support with `--lang fr-CA`, `en-GB`, and so on. Glossaries can be set per language or per locale.
- Project config files (`--config`) whose lists are added to the generic defaults, plus `examples/fr-CA.config.json` (OQLF terms) and `examples/project.config.json`.
- Options for several URLs or a URL file, phone width, waiting for an element, a headed browser, and CI exit codes (`--fail-on`).
- Unit tests (`npm test`) for the rules, segment merging, LanguageTool offset mapping, URL guessing and config merging.

[Unreleased]: https://github.com/HassanAarish/translation-check/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/HassanAarish/translation-check/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/HassanAarish/translation-check/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/HassanAarish/translation-check/releases/tag/v0.1.0
