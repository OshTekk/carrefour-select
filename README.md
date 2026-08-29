# Carrefour Select

English | [Français](README.fr.md)

Carrefour Select is an unofficial Chrome Manifest V3 extension for loading a Carrefour search progressively, selecting the products you want, and copying a local Markdown summary. It is not affiliated with, endorsed by or sponsored by Carrefour.

The project is intentionally small: it uses the normal Carrefour interface, has no runtime dependency, makes no extension-owned network request, and remains inactive until the user explicitly starts it.

## What it does

- Loads successive result batches through Carrefour’s visible **Produits suivants** control.
- Waits for real progress in the counter or product grid before clicking again.
- Stops on completion, a finite timeout/retry limit, a navigation change, or a blocking page state such as a CAPTCHA.
- Keeps one logical product identity when Carrefour renders duplicate DOM representations.
- Ignores review-navigation links such as `?anchor=pdp-customers-reviews` as product cards and as identity differences.
- Adds one keyboard-accessible selection control per unique product in a compact Shadow DOM toolbar.
- Supports **Tout charger**, **Tout charger + sélectionner**, **Tout sélectionner**, **Effacer**, **Inverser** and **Copier**.
- Extracts only information already visible in the loaded card and copies it only after the user presses **Copier**.

## Why it exists

Carrefour can expose only part of a search initially. Carrefour Select replaces repetitive manual clicks with a cautious, sequential interaction with the same public control. It is meant for local analysis of the current page, not for bulk API access or unattended crawling.

## Installation

### From a release archive

1. Download the latest `carrefour-select-v1.0.1.zip` release archive.
2. Unzip it into a local directory.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the unzipped directory containing `manifest.json`.
7. Optionally pin Carrefour Select in the toolbar.

The extension targets only `https://www.carrefour.fr/*`.

### From a source checkout

This repository has no runtime package to install. Load the repository root directly when developing, or run `npm run build` and load `dist/carrefour-select/` for the release-shaped package.

## Usage

1. Open a Carrefour search page, for example `https://www.carrefour.fr/s?q=poulet`.
2. Click the Carrefour Select toolbar icon once. The per-tab badge changes to `ON` and the loader starts.
3. Leave the page open while successive batches are loaded. The toolbar shows the Carrefour counter and the number of unique loaded products.
4. Choose **Tout charger + sélectionner** when every loaded product should be selected automatically, or use the individual selection controls.
5. Refine the selection with **Effacer**, **Inverser** or the controls on the cards.
6. Click **Copier (N)** and paste the Markdown where you need it.
7. Click the Chrome action icon again at any time to stop future loading immediately. Existing selections are kept.

The first action click is the only activation needed for the automatic loader. A second click stops it. The toolbar offers the same loading modes plus selection and copy actions when a product list is present.

When Carrefour’s raw card count and logical product count differ, the toolbar makes the distinction explicit. For example, `229 / 229` results loaded, `220 products uniques` and `9 doublons Carrefour ignorés` means nine repeated DOM placements were collapsed. If validation actually misses cards, the toolbar shows a warning instead; it never invents selections from the Carrefour counter.

## Badge states

| Badge | Meaning |
| --- | --- |
| `OFF` | No automatic loading is active for this tab. |
| `ON` | Sequential loading is active. |
| `OK` | Carrefour reports completion, or the next-products control disappeared after confirmed progress. |
| `ERR` | Loading stopped safely and needs a look at the page console. |

The state is tracked per tab. Visiting Carrefour never starts loading by itself.

## Product identity and deduplication

The extension separates a product’s navigation URL from its logical product identity.

For a Carrefour URL with a reliable numeric product suffix, identity is based on `carrefour-product:<id>`. The known review anchor `anchor=pdp-customers-reviews` is removed for identity, while other query parameters are retained because they may represent an offer, seller or variant. If no reliable numeric ID is available, the canonical product URL is used, followed by a stable DOM identifier and a content fallback.

Detection operates on card containers, primarily `article` elements under Carrefour’s `#data-plp_produits` grid. A title, image, promotion or review link is not a card by itself. Links under `/p/...` are used only to locate an ancestor card. The review link remains available as visible text inside the real card, but can never create a second selection control or export entry.

There are three independent protections:

1. card detection rejects nested auxiliary nodes;
2. the selection manager keeps one record and one control per logical identity;
3. the Markdown export applies a final identity-first deduplication pass.

Therefore two DOM representations of the same product, such as a primary link and its review anchor, cannot turn into two exported products. Products with the same name but different URLs remain distinct.

## Data and clipboard behavior

The export is built from the visible card only. Depending on what Carrefour renders, it can contain the product name, brand, quantity, current and previous price, unit price, promotion, Nutri-Score, labels, availability, URL and complementary visible text. Missing values are omitted rather than guessed.

The extension tries `navigator.clipboard.writeText()` after the user’s **Copier** click and falls back to a temporary local `execCommand("copy")` textarea if Chrome refuses the first method. It never reads the clipboard and never sends the copied text anywhere.

## Architecture

The extension consists of five small runtime modules:

- `service-worker.js`: receives the Chrome action click and maintains the per-tab badge/title.
- `content-script.js`: wires the loader, product tools and toolbar together.
- `core.js`: finite-state sequential loader with abortable waits, mutation observers, progress checks and safety limits.
- `product-tools.js`: product-card detection, URL/identity canonicalization, extraction, selection manager, diagnostics and export.
- `toolbar.js`: compact Shadow DOM UI with keyboard focus, labels and live status updates.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PRODUCT-DETECTION.md](docs/PRODUCT-DETECTION.md) and [docs/DEBUGGING.md](docs/DEBUGGING.md) for implementation details.

## How it works

The loader takes one visible Carrefour control at a time. It scrolls to **Produits suivants**, clicks once, watches DOM mutations and checks the counter/product identities for progress, then waits for a short stabilization period before the next cycle. It has abortable waits, finite timeouts, finite retry/cycle limits and an immediate stop path. It never manufactures products from the counter.

## Security

Carrefour Select has no analytics, telemetry, account integration, remote code or extension-owned network endpoint. It does not request broad permissions, modify requests, change the user agent, bypass a CAPTCHA or hook Carrefour’s JavaScript bundles. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## Development and tests

Requirements: Node.js 20 or newer. The shipped extension itself has no npm runtime dependency.

```sh
npm test
npm run check
npm run audit
npm run build
npm run verify:dist
```

Or run the complete sequence:

```sh
npm run ci
```

The test suite uses Node’s built-in test runner and local DOM fixtures. It covers counter parsing, semantic control detection, loader state transitions, real review-link regressions, duplicate DOM representations, canonical identities, selection reconciliation, export deduplication, metadata, icon integrity and release allowlists. No test fixture contains a saved Carrefour page, account data or network response.

`DEBUG_PRODUCT_DETECTION` is `false` by default. During a local investigation, enable the runtime diagnostic from the Carrefour page console:

```js
CarrefourSelectProductTools.setProductDetectionDebug(true)
```

Then run **Tout sélectionner** or complete a load cycle. The console reports raw articles, valid cards, unique identities, selected products, exported products, rejected real articles and identity collisions. Disable it again with `false`. The diagnostic never performs network access.

## Limitations

- Carrefour may change its markup, labels, loading behavior or anti-automation policy. The extension uses semantic and structural fallbacks, but a site redesign may require an update.
- The extension does not solve CAPTCHA, cookie-consent blocks or server errors; it stops and asks for human intervention.
- Only products rendered in the current Carrefour result page can be extracted. Data hidden behind a product page or not present in the card is not fetched.
- Meaningful offer/seller/variant query parameters remain part of identity. This is deliberate; two commercial offers should not be silently merged.
- The extension is not affiliated with Carrefour and should be used in accordance with the site’s terms and the user’s account permissions.

## Project files

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution rules, [RELEASING.md](docs/RELEASING.md) for the signed-off release process and [CHROME-WEB-STORE.md](docs/CHROME-WEB-STORE.md) for future store packaging notes.

## Contributing

Bug reports and focused pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; in particular, changes must preserve the local-only boundary, minimal manifest and regression tests.

## Privacy policy

See [PRIVACY.md](PRIVACY.md) for the exact data boundary.

## License

MIT. See [LICENSE](LICENSE).

## Trademark and affiliation

Carrefour Select is an independent, unofficial project and is not affiliated with, endorsed by, or sponsored by Carrefour. Carrefour and related trademarks belong to their respective owners. The MIT license covers this project’s code, not third-party trademarks.
