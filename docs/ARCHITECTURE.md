# Architecture

Carrefour Select is a dependency-free MV3 extension with one service worker and one statically declared content-script pipeline. The content scripts run only on `https://www.carrefour.fr/*`.

```text
Chrome action click
        |
        v
service-worker.js  -- per-tab badge/title and toggle message
        |
        v
content-script.js
   |       |        |
   v       v        v
 core.js  product-tools.js  toolbar.js
 loader   cards/identity/   Shadow DOM UI
          selection/export
```

## Service worker

`service-worker.js` listens for `chrome.action.onClicked`, sends a toggle message to the active tab and serializes badge/title updates per tab. A page instance identifier and monotonically increasing status sequence prevent an older content-script instance from overwriting a newer visual state. Tab state is memory-only; a reload resets the badge to `OFF`, which guarantees that a page visit or reload cannot silently resume a load.

No `tabs`, `scripting`, `storage`, `activeTab` or host permission is needed. The action click is handled by the service worker, while the statically declared content scripts are already present on matching Carrefour pages.

## Content script

`content-script.js` creates exactly one toolbar and one selection manager for the current page instance. It forwards the extension action toggle to `core.js`, forwards loader state to the worker and synchronizes the toolbar with selection state. Unexpected errors are logged with the common prefix and are not hidden in empty catches.

## Loader

`core.js` owns a finite state machine:

```text
idle -> running -> completed
             \\-> stopping -> idle
             \\-> error
```

Only one run can own the controller. Every run has a generation/run ID and an `AbortController`. Each wait registers its timeout and mutation observer with that signal. A stop aborts all waits, disconnects temporary observers, clears timers and prevents stale promise continuations from clicking again.

The loader finds a usable interactive control by accessible name and normalized visible text, with known structural scopes as search hints. It scrolls the control into view, clicks once, then waits for an actual counter increase, additional product-card identities, a loading-to-usable transition or disappearance of the control after progress. It uses a finite timeout, a finite no-progress retry count and a generous finite cycle cap.

The loader also watches URL/history signals and page mutations. A changed result context invalidates the old progress snapshot; the current run then re-reads the page. CAPTCHA, cookie-modal and explicit error signals stop the run with `error` instead of attempting to work around the site.

## Product tools

`product-tools.js` is intentionally usable both in the browser and from Node’s built-in test runner. It contains the DOM helpers, card validation, canonical identity, extraction, diagnostics, selection manager and Markdown export. The selection manager uses a `Map` keyed by logical identity and a `WeakMap` for per-node controls, so a rerender can replace a representative card without creating a second logical selection.

The manager observes the document for dynamic cards, debounces reconciliation and removes its observer, timers, listeners and Shadow DOM controls in `destroy()`. It resets selection when the result context changes through a new URL, search query or first-card identity.

## Toolbar and controls

`toolbar.js` creates a compact fixed toolbar in a Shadow DOM. It uses real buttons, visible focus, `aria-live` status and explicit labels. Card selection controls are also isolated in per-card Shadow DOM hosts, which prevents Carrefour’s styles from changing the controls and prevents extension mutations from being mistaken for product mutations.

## Data boundary

The extension reads the current DOM only. It does not use `fetch`, `XMLHttpRequest`, WebSocket, request interception, bundle hooks, remote code or telemetry. Clipboard write is attempted only from the user’s explicit **Copier** action and is never read back.
