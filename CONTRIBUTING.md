# Contributing

Thanks for helping improve Carrefour Select.

## Workflow

Fork the repository, create a focused `feature/...` or `fix/...` branch, make the smallest coherent change, and open a pull request against `main`.

## Before opening a change

1. Keep the extension dependency-free at runtime.
2. Do not add private Carrefour endpoints, network interception, remote scripts, tracking or CAPTCHA workarounds.
3. Preserve the explicit user activation requirement and the immediate stop path.
4. Add or update tests for behavior changes, especially product detection, identity, selection and export.
5. Do not commit real Carrefour page dumps, personal URLs, cookies, screenshots containing account data or local filesystem paths.

## Local checks

Use Node.js 20 or newer for development:

```sh
npm test
npm run check
npm run audit
npm run build
npm run verify:dist
```

`npm run ci` runs the complete local validation sequence.

## Pull requests

Describe the user-visible behavior, the DOM variants covered, the tests run and any known limitation. Keep changes focused. A pull request must not include generated `dist/` output; the release workflow builds it from the tagged source.

This is an unofficial project and is not affiliated with Carrefour.
