# translation-check

[![npm version](https://img.shields.io/npm/v/@aarishjafri/translation-check.svg)](https://www.npmjs.com/package/@aarishjafri/translation-check)
[![CI](https://github.com/HassanAarish/translation-check/actions/workflows/ci.yml/badge.svg)](https://github.com/HassanAarish/translation-check/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://github.com/HassanAarish/translation-check/blob/main/LICENSE)
[![Node.js 22.4+](https://img.shields.io/badge/node-%3E%3D22.4-brightgreen.svg)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/HassanAarish/translation-check/blob/main/CONTRIBUTING.md)

Give it a URL and the language the page should be in. It opens the page in a real browser, reads every text from top to bottom, and writes a report of translation problems. It reads visible text, tooltips, placeholders, alt text, screen-reader text, dropdown options and the page title.

It works on any website or web app, whatever framework or i18n library it uses, because it reads the rendered page.

Everything runs on your machine and is free: no paid API, and no page content leaves your computer.

## Contents

- [What it checks](#what-it-checks)
- [Install](#install)
- [Usage](#usage)
- [Options](#options)
- [Settings for your project](#settings-for-your-project)
- [Choosing a model](#choosing-a-model)
- [Languages](#languages)
- [Limits](#limits)
- [Contributing](#contributing)
- [License](#license)

## What it checks

| Check | Finds | Needs |
|---|---|---|
| **Rules** (always on, instant) | Text left in the source language · texts identical to the source-language page · unfilled placeholders like `{count}` · `undefined`, `NaN`, `[object Object]` · raw codes like `USER_BLOCKED` or `past_due` · English number, money and time formats on French pages (`1,234.50`, `$12`, `€12`, `2:30 PM`) · missing space before `:` in French · glossary terms to avoid · wrong `<html lang>` | nothing |
| **LanguageTool** | Spelling, grammar and agreement | a local LanguageTool server ([see below](#optional-spelling-grammar-and-ai-review)) |
| **AI review** | Wrong meaning, unnatural or machine-like phrasing, wrong regional variant (France vs Canadian French…), inconsistent terms, anything the rules missed | [Ollama](https://ollama.com) with a model, e.g. `ollama pull qwen3:8b` |
| **Layout** | Texts cut off by their box (translations are often longer) | nothing |

If LanguageTool or Ollama isn't running, those checks are skipped with a note and the rest still runs.

## Install

Needs [Node.js](https://nodejs.org) 22.4 or newer.

```bash
npm install -g @aarishjafri/translation-check
translation-check setup       # downloads the Chromium browser used to read pages (once, about 150 MB)
```

Or run it without installing, with `npx`:

```bash
npx @aarishjafri/translation-check setup
npx @aarishjafri/translation-check check https://example.com/fr/pricing
```

You can also add it to a project as a dev dependency (`npm install -D @aarishjafri/translation-check`) and run it with `npx translation-check …`, for example in CI.

### Optional: spelling, grammar and AI review

```bash
# Spelling and grammar: LanguageTool on http://localhost:8010 (first start downloads ~300 MB)
docker run -d --name translation-check-languagetool -p 8010:8010 erikvl87/languagetool

# AI review: install Ollama from https://ollama.com, then download a model
ollama pull qwen3:8b
```

## Usage

```bash
# A French page. The English version is found automatically (/fr/pricing -> /pricing) and compared.
translation-check check https://example.com/fr/pricing

# A regional variant: rules, spelling and the AI review follow it
translation-check check https://example.com/fr-ca/pricing --lang fr-CA

# Several pages, or a file with one URL per line (# for comments)
translation-check check https://example.com/fr https://example.com/fr/about
translation-check check --file urls.txt

# Faster: no AI review
translation-check check https://example.com/fr/pricing --no-llm

# Phone layout
translation-check check https://example.com/fr/pricing --width 390

# Your project's settings (names, glossary…)
translation-check check https://example.com/fr --config my-project.config.json
```

At the end it prints where the report is, e.g. `reports/2026-11-13T09-00-00Z/report.html`, in the folder you ran the command from (a second run in the same second gets `…Z-2`). Open it in a browser. It has:
- every issue per page, in page order, filterable by severity, with a suggested fix
- where each text is on the page (element path)
- a full-page screenshot
- the list of every text that was read, so you can see nothing was missed

`report.json` has the same data for scripts.

### Pages behind a login

Save a session once. A browser window opens: sign in, then press Enter in the terminal.

```bash
translation-check login http://localhost:5173/login --save auth/my-app.json
translation-check check "http://localhost:5173/dashboard?lang=fr" --auth auth/my-app.json
```

> **Keep `auth/` private.** The saved file holds your login tokens. If you run the tool inside a git repository, add `auth/` (and `reports/`, whose screenshots may show private data) to your `.gitignore`.

**How the language is chosen.** The browser is set to the page's locale (`Accept-Language`, `navigator.language`). If your app picks its language from a URL parameter, a path prefix or a saved setting, use that in the URL you pass.

**Comparison.** When the URL has `?lang=fr` or a `/fr/` prefix, the tool also opens the source-language version (`?lang=en`, or the path without the prefix) and flags texts that are identical on both. If your app saves the language to the signed-in account when it sees `?lang=`, the comparison may switch the test account's language. Use a test account, or `--no-compare`.

If the report says the page redirected to a login screen, the session expired: run `login` again.

### In CI

```bash
npx translation-check setup
npx translation-check check --file urls.txt --no-llm --fail-on high
```

The exit code is `0` when there's nothing at or above `--fail-on`, `1` when there is, and `2` when a page couldn't be read or the command was wrong, so a pipeline step fails on real problems.

## Options

```
Commands
  setup                   Download the browser used to read pages (once)
  check <url…>            Check one or more pages
  login <url>             Save a signed-in session (--save <file>, default auth/session.json)

Check options
-l, --lang <code>       Language the page should be in: fr, fr-CA, en, en-GB… (default: fr)
    --source-lang <c>   Language it was translated from (default: en, or fr when --lang is en)
    --source <url>      The same page in the source language, for comparison
    --no-compare        Do not load the source-language page
-a, --auth <file>       Saved session from the login command
-f, --file <file>       Text file with one URL per line
    --no-llm            Skip the AI review
    --no-languagetool   Skip spelling and grammar
-m, --model <name>      Ollama model (default: qwen3:8b)
    --wait-for <css>    Wait for an element before reading (slow pages)
    --width <px>        Browser width in pixels, a whole number (390 = phone)
    --no-screenshots    Do not save screenshots
    --headed            Show the browser while it works
-o, --out <dir>         Report folder (default: reports, in the current folder)
-c, --config <file>     Your settings, merged over the defaults
    --fail-on <level>   Exit code 1 when issues of this level or worse exist (high|medium|low|never)
```

Exit codes: `0` = OK, `1` = issues at or above `--fail-on` (default `high`), `2` = a page could not be read or the command was wrong.

## Settings for your project

The tool comes with generic defaults ([`translator.config.json`](https://github.com/HassanAarish/translation-check/blob/main/translator.config.json)). For your project, create your own file and pass it with `--config`. Its lists are **added** to the defaults; other values replace them.

```json
{
  "allowlist": ["Acme Cloud", "Acme Cloud Pro", "Starter", "Business"],
  "sameInBoth": ["portfolio", "contact"],
  "ignoreSelectors": [".user-generated", "#chat-widget"],
  "glossary": {
    "fr": [{ "avoid": "souscription", "use": "abonnement", "note": "Product terminology" }]
  },
  "ollama": { "model": "mistral-small" }
}
```

- **`allowlist`**: names that are never translated (product, plans, partners).
- **`sameInBoth`**: words spelled the same in both languages (`Total`, `Description`, `Message`…), so the comparison doesn't flag them.
- **`ignoreSelectors`**: parts of the page to skip, e.g. data typed by users. You can also add `data-translation-check="ignore"` to an element in your app.
- **`glossary`**: terms to avoid and the term to use instead, per language (`"fr"`) or per locale (`"fr-CA"`). The AI review is told these too.
- **`ollama`**: `host`, `model`, `batchSize`, `numCtx`, `timeoutMinutes`, and `explainIn` (the language problems are written in).
- **`languagetool`**: `url`, a `language` map (e.g. `{ "fr-CA": "fr" }`) and `disabledRules`.
- **`browser`**: `width`, `height`, `timeoutSeconds`, `extraWaitMs`.

Ready-made examples to copy:
- [`examples/fr-CA.config.json`](https://github.com/HassanAarish/translation-check/blob/main/examples/fr-CA.config.json): Canadian French terms recommended by the OQLF (`courriel`, `infolettre`, `fin de semaine`…).
- [`examples/project.config.json`](https://github.com/HassanAarish/translation-check/blob/main/examples/project.config.json): a typical project file.

## Choosing a model

The AI review runs on the CPU if there is no GPU. On a 28-core CPU without a GPU, `qwen3:8b` takes about a minute for a typical page.

| Model | Size | French quality | Speed on CPU |
|---|---|---|---|
| `qwen3:8b` (default) | 5 GB | good for obvious errors; can over-report style | fast |
| `qwen3:14b` | 9 GB | noticeably better | ~2× slower |
| `mistral-small` (24B) | 14 GB | very good | ~3–4× slower |

Pick one with `--model` or in your config. With a GPU, all of them are much faster.

**The AI review can be wrong.** Its findings are labelled "AI review — verify" in the report. Rule and LanguageTool findings are reliable. Treat AI findings as suggestions for a person to confirm.

## Languages

The rules that spot leftover text and wrong number formats know **English and French** in both directions: `--lang fr` checks for English left on French pages, and `--lang en` checks for French left on English pages. For any other language, use `--lang de` (for example) together with `--source-lang en`. You still get placeholder and raw-value checks, the comparison with the source page, LanguageTool and the AI review.

Adding a language means adding its word lists to [`src/wordlists.js`](https://github.com/HassanAarish/translation-check/blob/main/src/wordlists.js). Contributions welcome.

## Limits

- It reads the page as it is after loading. It does not open modals, click-to-load menus, tabs or error states. Check those through their own URL if they have one.
- Text inside images and canvas charts is not read.
- Data typed by users is on the page too, and may be flagged if it is in another language. Hide it with `ignoreSelectors` or `data-translation-check="ignore"`.

## Contributing

Bug reports, **false-positive reports** and new languages are welcome.

- 🐛 [Report a bug](https://github.com/HassanAarish/translation-check/issues/new?template=bug_report.yml)
- 🎯 [Report a false positive or a missed problem](https://github.com/HassanAarish/translation-check/issues/new?template=false_positive.yml)
- 💡 [Suggest a feature](https://github.com/HassanAarish/translation-check/issues/new?template=feature_request.yml)
- 🔧 To work on the code, read the [contributing guide](https://github.com/HassanAarish/translation-check/blob/main/CONTRIBUTING.md). In short:

  ```bash
  git clone https://github.com/HassanAarish/translation-check.git
  cd translation-check
  npm install
  npm run setup       # the browser
  npm test            # unit tests (no browser needed)
  npm run check -- https://example.com/fr/pricing
  ```

- 🔒 Security problem? Report it privately: see [SECURITY.md](https://github.com/HassanAarish/translation-check/blob/main/SECURITY.md).

Everyone taking part is expected to follow the [Code of Conduct](https://github.com/HassanAarish/translation-check/blob/main/CODE_OF_CONDUCT.md). Changes are listed in the [changelog](https://github.com/HassanAarish/translation-check/blob/main/CHANGELOG.md).

## License

[MIT](https://github.com/HassanAarish/translation-check/blob/main/LICENSE) © 2026 [Aarish Jafri](https://aarishjafri-dev.vercel.app/)
