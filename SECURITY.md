# Security Policy

## Supported versions

Security fixes are released for the latest published version only.

| Version         | Supported |
| :-------------- | :-------- |
| Latest `0.x`    | Yes       |
| Older versions  | No        |

## Reporting a vulnerability

**Please do not report security problems in a public issue.**

Report them privately through GitHub instead:

1. Go to the [Security tab](https://github.com/HassanAarish/translation-check/security) of the repository.
2. Click **Report a vulnerability**.
3. Describe the problem, the affected version, and how to reproduce it.

You should hear back within 7 days. Once the problem is confirmed, a fix will be released as soon as possible, and you'll be credited in the changelog unless you'd rather not be.

## Using translation-check safely

- **Saved sessions are secrets.** Files written by `translation-check login` (by default in `auth/`) contain your cookies and login tokens. Don't commit them, share them, or attach them to issues. If you run the tool inside a git repository, add `auth/` to `.gitignore`.
- **Reports can contain private data.** `report.html`, `report.json` and the screenshots show everything on the checked pages, including what a signed-in account can see. Treat them like the pages themselves, and add `reports/` to `.gitignore`.
- **Use a test account** for pages behind a login. The tool loads pages as that account, and the comparison may change the account's language setting (see the README).
- **Only check sites you trust or own.** The tool opens pages in a real browser and runs their JavaScript, like visiting them yourself. It accepts invalid HTTPS certificates so that local development sites work.
- **Page text stays on your machine.** It's sent only to the LanguageTool and Ollama addresses in your config, which default to `localhost`. If you point those at another server, the text of every checked page goes there.
