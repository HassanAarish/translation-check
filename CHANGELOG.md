# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[Unreleased]: https://github.com/HassanAarish/translation-check/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/HassanAarish/translation-check/releases/tag/v0.1.0
