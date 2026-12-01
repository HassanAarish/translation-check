# Contributing

Thanks for helping improve translation-check. Bug reports, false-positive reports, new languages and fixes are all welcome.

## Reporting a problem

Use the forms, which ask for everything needed:

- [**Bug report**](https://github.com/HassanAarish/translation-check/issues/new?template=bug_report.yml): the tool crashes, misreads a page, or behaves unexpectedly.
- [**False positive or missed problem**](https://github.com/HassanAarish/translation-check/issues/new?template=false_positive.yml): correct text was flagged, or a real translation problem wasn't. Include the exact text on the page, the language (`--lang`), and which check reported it (`rules`, `languagetool` or `ai`).
- [**Feature request**](https://github.com/HassanAarish/translation-check/issues/new?template=feature_request.yml).

Remove private URLs and tokens from anything you paste. Never attach files from the `auth/` folder: they contain login tokens. Security problems go through [SECURITY.md](SECURITY.md), not public issues.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

```bash
git clone https://github.com/HassanAarish/translation-check.git
cd translation-check
npm install
npm run setup        # Chromium for Playwright
npm test             # unit tests, no browser needed
npm run check -- https://example.com/fr/pricing   # try it on a real page
```

Optional, to run every check locally:

```bash
docker compose up -d     # LanguageTool on http://localhost:8010
ollama pull qwen3:8b     # AI review
```

Requires Node.js 22.4 or newer (the repository has an `.nvmrc`, so `nvm use` picks a suitable version). The project uses plain JavaScript (ES modules) and has only one runtime dependency, Playwright. Please keep it that way. Use Node's built-ins (`fetch`, `node:test`, `util.parseArgs`) rather than adding packages.

## Where things live

| File | What it does |
|---|---|
| `src/cli.js` | Command-line options and help |
| `src/check.js` | Runs the checks for each URL |
| `src/extract.js` | Opens the page and reads the texts (runs in the browser) |
| `src/checks/rules.js` | Rule-based checks |
| `src/checks/languagetool.js` | Spelling and grammar |
| `src/checks/llm.js` | AI review through Ollama |
| `src/report.js` | Terminal, JSON and HTML reports |
| `src/login.js` | The `login` command: saves a signed-in session |
| `src/setup.js` | The `setup` command: downloads the browser |
| `src/version.js` | Name and version, read from `package.json` |
| `src/wordlists.js` | Word lists used to detect the language of a text |
| `translator.config.json` | Generic defaults. Keep project-specific names out of it. |

## Guidelines

- **False positives matter more than misses.** A report full of noise gets ignored. Before adding a rule or a word, check that it can't fire on correct text in the target language. A word that is valid in both languages (`date`, `total`, `notice`, `minutes`) must not go in `UI_WORDS`. If needed, add it to `sameInBoth` instead.
- **Add a test** in `tests/` for every rule change or bug fix. Cover both what should be flagged and what must not be.
- **Keep it generic.** No product, company or client names in the code or the default config. Those belong in a user's own `--config` file.
- **Keep it local and free.** No paid APIs. Never send page content to a third-party service.
- Match the existing style: small functions, clear names, and comments that explain *why*.

### Adding a language

1. Add `STOPWORDS` and `UI_WORDS` for the language in `src/wordlists.js`. Use only words that are **not** valid in the other languages you compare against.
2. Add it to `LANGUAGES` (and any regional variants to `VARIANTS`) in `src/config.js`.
3. If the language has its own number, currency or punctuation conventions, add them to `runRules` in `src/checks/rules.js`.
4. Add tests, then try it on a real page in that language.

## Pull requests

1. Fork the repository and create a branch from `main` (`fix/…`, `feat/…`, `docs/…`).
2. Make your change, with tests.
3. Run `npm test`, and run the tool on at least one real page.
4. Add a line under **[Unreleased]** in `CHANGELOG.md`. Don't add a version number: it is filled in when a release is made.
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, e.g. `fix(rules): ignore times in 24-hour format`.
6. Open the pull request and fill in the template: what changed and how you tested it.

CI runs `npm test` on Node 22 and 24 for every pull request, and it must pass before merging.

## Releasing (maintainers)

The version lives only in `package.json`. The CLI (`--version`), the reports and the changelog all read it from there.

```bash
npm version patch   # or minor / major
git push --follow-tags
```

`npm version` bumps `package.json`. Then `scripts/changelog.mjs` moves the **[Unreleased]** notes under the new version with today's date and updates the links, and npm commits and tags `vX.Y.Z`.

Then, on GitHub, create a release for the `vX.Y.Z` tag, paste in that version's changelog notes, and click **Publish release**. That starts the [Publish to npm](.github/workflows/publish.yml) workflow. It checks that the tag matches `package.json`, runs the tests, and publishes `@aarishjafri/translation-check` to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers) with provenance, so no npm token is needed. Follow it in the **Actions** tab. If it fails, nothing is published; fix the problem and use **Re-run jobs**.

Dependency updates arrive as Dependabot pull requests every Monday. Merge them once CI is green. After a Playwright update, run `npm run setup` again locally to get the matching browser.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE) of this project.
