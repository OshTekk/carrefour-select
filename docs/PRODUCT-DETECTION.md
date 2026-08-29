# Product detection and identity

This document records the rules that protect the selection and export pipeline from Carrefour’s nested links and dynamic DOM representations.

## Card detection

The current live page exposes the result grid as `#data-plp_produits`; its product results are primarily `article` elements. That observed container is the first detection source. Semantic/structural fallbacks are used only when the observed grid is unavailable.

`findProductCards()` follows this order:

1. inspect known product-grid containers;
2. collect candidate card containers (`article` and product-card container classes);
3. validate coherent card signals with `isValidProductCard()`;
4. use `/p/...` links only to climb to a valid ancestor card;
5. sort in document order and deduplicate by logical identity.

An anchor, button or other interactive node is never accepted as a card container. A node nested inside an `article` or a known product-card root is rejected as a separate card. This is what prevents the review link below from becoming a product:

```html
<article data-testid="3270190205678">
  <a href="/p/oeufs-frais-3270190205678" class="product-title">
    Œufs frais poules plein air
  </a>
  <a href="/p/oeufs-frais-3270190205678?anchor=pdp-customers-reviews">
    612 avis pour une note moyenne de 4.63 sur 5 (612)
  </a>
</article>
```

The article is the product card. The second anchor is visible card content. It is not a second card and receives no selection control.

## Validation signals

`isValidProductCard()` uses several signals rather than a single class:

- article/container identity or a stable product attribute;
- a main product link;
- a product name;
- price, purchase control or another coherent product signal.

It records rejection reasons for diagnostics. Availability cards and cards without a normal buy button can remain valid when their article/container identity and product URL/name make the product unambiguous. An isolated rating block, review link or promotion link fails the container and/or nested-node checks.

## URL layers

`normalizeNavigationUrl()` resolves relative URLs, removes hashes and trims only an accidental trailing slash. It preserves query parameters.

`canonicalizeCarrefourProductIdentityUrl()` is deliberately narrower. It removes only the known navigation-only pair `anchor=pdp-customers-reviews` for product identity, while retaining other query parameters. This means:

```text
/p/foo-1234567890123
/p/foo-1234567890123?anchor=pdp-customers-reviews
```

share the same identity, while an observed meaningful offer/seller/variant query is not silently discarded.

`extractCarrefourProductIdFromUrl()` accepts only a Carrefour `/p/` pathname ending in a reliable six-to-fourteen-digit suffix. If found, the identity is:

```text
carrefour-product:<numeric-id><meaningful-query-suffix>
```

Otherwise the canonical product URL, stable product identifier, or final content fallback is used. The URL used for export is kept separately from the identity and remains navigation-safe.

## Three deduplication layers

1. **Detection:** nested auxiliary elements are not returned by `findProductCards()`.
2. **Selection:** records and controls are keyed by the same identity, so alternate DOM nodes share state.
3. **Export:** `dedupeProductsForExport()` recomputes URL-first Carrefour identity before Markdown generation.

Names are never used as the primary deduplication key. Two products with the same title but different product URLs remain two products.

## Diagnostics

The diagnostic pipeline reports:

```text
rawProductArticles
validProductCards
uniqueProductIdentities
selectedProducts
exportedProducts
```

With `CarrefourSelectProductTools.setProductDetectionDebug(true)`, it also logs rejected raw articles and only identity groups with more than one card. This is useful for distinguishing a strict validator from an intentional duplicate DOM placement. The setting is off by default and never performs network access.
