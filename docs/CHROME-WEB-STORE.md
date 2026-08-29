# Chrome Web Store checklist

This project is prepared first as a local unpacked extension and GitHub release. A future Chrome Web Store submission remains a manual maintainer task.

## Listing information

- **Name:** Carrefour Select
- **Short description:** Load, select and export unique Carrefour search products locally, with no telemetry.
- **Single purpose:** Help a user inspect the products already rendered in a Carrefour search page.
- **Affiliation:** Unofficial and independent; not affiliated with, endorsed by or sponsored by Carrefour.

Suggested long description:

> Carrefour Select loads successive Carrefour search-result batches through the site’s visible control, lets the user select unique product cards, and copies a Markdown summary from the current page. It waits for real DOM/counter progress, handles duplicate card placements and review links, and stops safely on errors or challenges. It does not call private APIs, modify network requests or collect data.

## Permission justification

The manifest declares no `permissions` and no `host_permissions`. A static content script is declared for `https://www.carrefour.fr/*`, and the service worker uses the action click and message channel already provided by the extension platform. The extension does not request `tabs`, `scripting`, `activeTab`, `storage`, clipboard permissions, cookies, history or webRequest access.

## Package

1. Run `npm run ci`.
2. Build the release archive from `dist/carrefour-select/` so `manifest.json` is at the zip root.
3. Inspect the archive contents and SHA-256 checksum.
4. Do not upload the source repository, tests, screenshots containing personal data or development files as the runtime package.

## Listing text

Describe the product accurately as an unofficial Carrefour helper that loads visible search batches, lets the user select cards and copies a local Markdown export. State clearly that it is not affiliated with Carrefour.

## Privacy disclosure

The extension has no analytics, account integration, remote code or extension-owned network endpoint. It reads the current Carrefour DOM and writes to the clipboard only after the user clicks **Copier**. Keep the store privacy answers aligned with [PRIVACY.md](../PRIVACY.md) and the actual manifest.

## Manual review

Before submission, test the packaged archive in a clean Chrome profile on:

- a normal search;
- an empty result;
- a result containing review links;
- a slow or partial load;
- a blocked page/CAPTCHA;
- manual stop and SPA navigation.

Never claim that the extension bypasses a site limitation. It uses the public interface one sequential click at a time and stops when human intervention is required.
