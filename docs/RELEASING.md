# Releasing Carrefour Select

This project uses a source release with a reproducible runtime directory. The stable release line is `1.0.x`; the first public release is `v1.0.0`.

## Preconditions

- Node.js 20 or newer is available.
- The working tree contains no personal data, saved page dump, secret or generated `dist/` output.
- The manifest and `package.json` versions agree.
- The release notes and changelog are updated.

## Local validation

Run:

```sh
npm run ci
```

The commands validate JavaScript syntax, run the built-in test suite, scan for forbidden capabilities and personal paths, build `dist/carrefour-select/`, and verify its exact runtime allowlist.

## Build contents

`npm run build` recreates `dist/carrefour-select/` and copies only:

```text
manifest.json
service-worker.js
core.js
product-tools.js
toolbar.js
content-script.js
icons/icon16.png
icons/icon32.png
icons/icon48.png
icons/icon128.png
```

Documentation, tests, source SVG, scripts and development metadata never enter the Chrome runtime package.

## Tag and archive

For a release from a clean `main` checkout:

```sh
git diff --check
git status --short
git tag -a v1.0.0 -m "Carrefour Select v1.0.0"
npm run build
npm run verify:dist
cd dist/carrefour-select
zip -qr ../../../carrefour-select-v1.0.0.zip .
cd ../..
(cd .. && shasum -a 256 carrefour-select-v1.0.0.zip > carrefour-select-v1.0.0.zip.sha256)
```

The GitHub release workflow performs the equivalent archive and checksum steps on a pushed `v*` tag. The zip has `manifest.json` at its root so it can be unzipped and loaded directly in `chrome://extensions`.

## GitHub settings

Keep the repository public, use `main` as the default branch, enable Issues, disable the wiki unless it is needed, and enable Dependabot and CodeQL through the checked-in configuration. Enable private vulnerability reporting when available. Never put a Chrome Web Store token, GitHub token or signing secret in the repository.

## Store submission

The optional [Chrome Web Store checklist](CHROME-WEB-STORE.md) covers the manual store process. A store upload is intentionally not part of the local build and never happens without an explicit maintainer action.
