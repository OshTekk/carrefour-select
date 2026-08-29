# Changelog

All notable changes to Carrefour Select are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-08-29

### Added

- Sequential loading of Carrefour search result batches through the public “Produits suivants” control.
- Explicit start/stop control from the Chrome action, with per-tab badge state.
- Compact, keyboard-accessible Shadow DOM toolbar for loading, selecting, clearing, inverting and copying.
- Incremental selection controls that survive dynamic rendering, rerenders and SPA navigation.
- Product extraction from the visible Carrefour card without opening product pages or calling private APIs.
- Canonical Carrefour product identity, including review-link filtering and defense-in-depth export deduplication.
- Diagnostic counters for raw articles, valid cards, unique identities, selections and exports.
- SPA/history-context handling, immediate manual stop and finite timeout/retry protection.
- Regression coverage for dynamic DOM, review links, duplicated placements, offers and large local fixtures.
- Local-only MV3 package with no extension permissions, telemetry, remote scripts or runtime dependencies.
