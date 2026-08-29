(function attachCarrefourSelectToolbar(root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.CarrefourSelectToolbar = api;
  }
})(typeof self !== "undefined" ? self : this, function createCarrefourSelectToolbar() {
  "use strict";

  const PREFIX = "[Carrefour Select]";
  const TOOLBAR_ATTRIBUTE = "data-carrefour-select-toolbar";
  const INITIAL_LOADING_LABEL = "En attente de la liste…";

  const STYLE = `
    :host {
      all: initial;
      position: fixed;
      inset-block-end: 16px;
      inset-inline-end: 16px;
      z-index: 2147483000;
      display: block;
      width: min(336px, calc(100vw - 32px));
      color: #172033;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 14px;
      line-height: 1.35;
      pointer-events: none;
    }
    :host([hidden]) { display: none; }
    .panel {
      box-sizing: border-box;
      width: 100%;
      padding: 14px;
      border: 1px solid rgba(19, 51, 93, .16);
      border-radius: 14px;
      background: rgba(255, 255, 255, .98);
      box-shadow: 0 8px 28px rgba(25, 45, 75, .22);
      pointer-events: auto;
    }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-block-end: 9px; }
    .title { color: #123b70; font-size: 15px; font-weight: 750; letter-spacing: .01em; }
    .subtitle { color: #65738a; font-size: 11px; }
    .stats { display: grid; gap: 3px; margin-block-end: 11px; }
    .stat { margin: 0; color: #39465b; }
    .stat strong { color: #172033; font-weight: 700; }
    .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    button {
      box-sizing: border-box;
      min-height: 34px;
      padding: 7px 9px;
      border: 1px solid #b5c4d8;
      border-radius: 8px;
      background: #ffffff;
      color: #123b70;
      cursor: pointer;
      font: 600 12px/1.15 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      transition: background-color .12s ease, border-color .12s ease, color .12s ease;
    }
    button:hover:not(:disabled) { border-color: #0b57d0; background: #eef5ff; }
    button:active:not(:disabled) { background: #dceaff; }
    button:focus-visible { outline: 3px solid #fbbc04; outline-offset: 2px; }
    button:disabled { cursor: not-allowed; opacity: .46; }
    button.primary { border-color: #0b57d0; background: #0b57d0; color: #ffffff; }
    button.primary:hover:not(:disabled) { border-color: #08469f; background: #08469f; }
    button.stop { border-color: #b3261e; color: #8b1e19; }
    button.stop:hover:not(:disabled) { border-color: #b3261e; background: #fff0ef; }
    .feedback { min-height: 19px; margin: 8px 0 0; color: #3f526d; font-size: 12px; }
    .feedback[data-kind="success"] { color: #137333; }
    .feedback[data-kind="error"] { color: #a61b16; }
    @media (max-width: 480px) {
      :host { inset-block-end: 8px; inset-inline-end: 8px; width: min(336px, calc(100vw - 16px)); }
      .panel { padding: 11px; border-radius: 12px; }
      button { min-height: 32px; }
    }
  `;

  function createElement(documentRef, tagName, text = "") {
    const element = documentRef.createElement(tagName);
    if (text) {
      element.textContent = text;
    }
    return element;
  }

  function setButtonState(button, { label, disabled, hidden, primary, stop }) {
    button.textContent = label;
    button.disabled = Boolean(disabled);
    button.hidden = Boolean(hidden);
    button.className = [primary ? "primary" : "", stop ? "stop" : ""].filter(Boolean).join(" ");
  }

  /** Creates the compact Shadow DOM toolbar and returns its render controls. */
  function createToolbar(options = {}) {
    const documentRef = options.documentRef ?? (typeof document !== "undefined" ? document : null);
    const windowRef = options.windowRef ?? (typeof window !== "undefined" ? window : null);
    const logger = options.logger ?? (typeof console !== "undefined" ? console : null);
    const callbacks = {
      onLoad: options.onLoad,
      onLoadAndSelect: options.onLoadAndSelect,
      onStop: options.onStop,
      onSelectAll: options.onSelectAll,
      onClear: options.onClear,
      onInvert: options.onInvert,
      onCopy: options.onCopy
    };

    if (!documentRef?.body || typeof documentRef.createElement !== "function") {
      throw new Error("Le document Carrefour est indisponible pour la barre d’outils.");
    }

    for (const oldToolbar of Array.from(documentRef.querySelectorAll?.(`[${TOOLBAR_ATTRIBUTE}]`) ?? [])) {
      oldToolbar.remove?.();
    }

    const host = createElement(documentRef, "div");
    host.setAttribute(TOOLBAR_ATTRIBUTE, "true");
    host.hidden = true;
    const root = typeof host.attachShadow === "function" ? host.attachShadow({ mode: "open" }) : host;
    const style = createElement(documentRef, "style");
    style.textContent = STYLE;
    root.appendChild(style);

    const panel = createElement(documentRef, "section");
    panel.className = "panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Carrefour Select");

    const header = createElement(documentRef, "div");
    header.className = "header";
    const title = createElement(documentRef, "strong", "Carrefour Select");
    title.className = "title";
    const subtitle = createElement(documentRef, "span", "Sélection locale");
    subtitle.className = "subtitle";
    header.appendChild(title);
    header.appendChild(subtitle);
    panel.appendChild(header);

    const stats = createElement(documentRef, "div");
    stats.className = "stats";
    const loadingStat = createElement(documentRef, "p");
    loadingStat.className = "stat";
    const loadingValue = createElement(documentRef, "strong", INITIAL_LOADING_LABEL);
    loadingValue.setAttribute("data-field", "loading");
    loadingStat.appendChild(loadingValue);
    const selectionStat = createElement(documentRef, "p");
    selectionStat.className = "stat";
    const selectionValue = createElement(documentRef, "strong", "0 sélectionné");
    selectionValue.setAttribute("data-field", "selection");
    selectionStat.appendChild(selectionValue);
    const uniqueStat = createElement(documentRef, "p");
    uniqueStat.className = "stat";
    const uniqueValue = createElement(documentRef, "strong", "0 produit unique");
    uniqueValue.setAttribute("data-field", "unique");
    uniqueStat.appendChild(uniqueValue);
    const duplicatesStat = createElement(documentRef, "p");
    duplicatesStat.className = "stat";
    const duplicatesValue = createElement(documentRef, "span");
    duplicatesValue.setAttribute("data-field", "duplicates");
    duplicatesStat.appendChild(duplicatesValue);
    duplicatesStat.hidden = true;
    const detectionWarningStat = createElement(documentRef, "p");
    detectionWarningStat.className = "stat";
    const detectionWarningValue = createElement(documentRef, "span");
    detectionWarningValue.setAttribute("data-field", "detection-warning");
    detectionWarningStat.appendChild(detectionWarningValue);
    detectionWarningStat.hidden = true;
    stats.appendChild(loadingStat);
    stats.appendChild(uniqueStat);
    stats.appendChild(duplicatesStat);
    stats.appendChild(detectionWarningStat);
    stats.appendChild(selectionStat);
    panel.appendChild(stats);

    const actions = createElement(documentRef, "div");
    actions.className = "actions";
    const loadButton = createElement(documentRef, "button", "Tout charger");
    loadButton.setAttribute("type", "button");
    loadButton.setAttribute("data-action", "load");
    loadButton.className = "primary";
    const loadAndSelectButton = createElement(documentRef, "button", "Tout charger + sélectionner");
    loadAndSelectButton.setAttribute("type", "button");
    loadAndSelectButton.setAttribute("data-action", "load-and-select");
    const stopButton = createElement(documentRef, "button", "Arrêter le chargement");
    stopButton.setAttribute("type", "button");
    stopButton.setAttribute("data-action", "stop");
    stopButton.className = "stop";
    stopButton.hidden = true;
    const selectAllButton = createElement(documentRef, "button", "Tout sélectionner");
    selectAllButton.setAttribute("type", "button");
    selectAllButton.setAttribute("data-action", "select-all");
    const clearButton = createElement(documentRef, "button", "Effacer");
    clearButton.setAttribute("type", "button");
    clearButton.setAttribute("data-action", "clear");
    const invertButton = createElement(documentRef, "button", "Inverser");
    invertButton.setAttribute("type", "button");
    invertButton.setAttribute("data-action", "invert");
    const copyButton = createElement(documentRef, "button", "Copier (0)");
    copyButton.setAttribute("type", "button");
    copyButton.setAttribute("data-action", "copy");
    copyButton.className = "primary";

    for (const button of [loadButton, loadAndSelectButton, stopButton, selectAllButton, clearButton, invertButton, copyButton]) {
      actions.appendChild(button);
    }
    panel.appendChild(actions);

    const feedback = createElement(documentRef, "p");
    feedback.className = "feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    panel.appendChild(feedback);
    root.appendChild(panel);
    documentRef.body.appendChild(host);

    let feedbackTimer = null;
    let destroyed = false;

    function log(level, ...args) {
      const method = logger?.[level];
      if (typeof method === "function") {
        method.call(logger, PREFIX, ...args);
      }
    }

    function showFeedback(message, kind = "", durationMs = 0) {
      if (destroyed) {
        return;
      }
      feedback.textContent = String(message ?? "");
      if (kind) {
        feedback.setAttribute("data-kind", kind);
      } else {
        feedback.removeAttribute("data-kind");
      }
      if (feedbackTimer !== null) {
        windowRef?.clearTimeout?.(feedbackTimer);
        feedbackTimer = null;
      }
      if (durationMs > 0) {
        feedbackTimer = (windowRef?.setTimeout ?? setTimeout)(() => {
          feedbackTimer = null;
          if (!destroyed) {
            feedback.textContent = "";
            feedback.removeAttribute("data-kind");
          }
        }, durationMs);
        feedbackTimer?.unref?.();
      }
    }

    function invoke(callback, actionName) {
      if (typeof callback !== "function") {
        return;
      }
      try {
        const result = callback();
        if (result && typeof result.then === "function") {
          result.catch((error) => {
            showFeedback(error?.message || "Action impossible.", "error");
            log("error", `L’action ${actionName} a échoué.`, error);
          });
        }
      } catch (error) {
        showFeedback(error?.message || "Action impossible.", "error");
        log("error", `L’action ${actionName} a échoué.`, error);
      }
    }

    function bind(button, callback, actionName) {
      button.addEventListener?.("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        invoke(callback, actionName);
      });
    }

    bind(loadButton, callbacks.onLoad, "Tout charger");
    bind(loadAndSelectButton, callbacks.onLoadAndSelect, "Tout charger + sélectionner");
    bind(stopButton, callbacks.onStop, "Arrêter le chargement");
    bind(selectAllButton, callbacks.onSelectAll, "Tout sélectionner");
    bind(clearButton, callbacks.onClear, "Effacer");
    bind(invertButton, callbacks.onInvert, "Inverser");
    bind(copyButton, callbacks.onCopy, "Copier");

    function update(state = {}) {
      if (destroyed) {
        return;
      }

      const loadedCount = Number.isSafeInteger(state.loadedCount) ? state.loadedCount : 0;
      const selectedCount = Number.isSafeInteger(state.selectedCount) ? state.selectedCount : 0;
      const displayed = Number.isSafeInteger(state.displayed) ? state.displayed : loadedCount;
      const total = Number.isSafeInteger(state.total) ? state.total : null;
      const uniqueCount = Number.isSafeInteger(state.uniqueProductIdentities) ? state.uniqueProductIdentities : loadedCount;
      const validCardCount = Number.isSafeInteger(state.validProductCards) ? state.validProductCards : null;
      const duplicateCount = validCardCount === null ? 0 : Math.max(validCardCount - uniqueCount, 0);
      const missingCount = Number.isSafeInteger(state.missingComparedWithCounter) ? state.missingComparedWithCounter : 0;
      const loaderState = state.loaderState ?? "idle";
      const isRunning = loaderState === "running";
      const hasProducts = loadedCount > 0;
      const shouldShow = Boolean(state.visible ?? (hasProducts || isRunning));

      host.hidden = !shouldShow;
      loadingValue.textContent = total === null
        ? `${displayed} produit${displayed > 1 ? "s" : ""} chargé${displayed > 1 ? "s" : ""}`
        : `${displayed} / ${total} chargés`;
      if (loaderState === "completed" && total !== null && displayed >= total) {
        loadingValue.textContent = `✓ ${displayed} / ${total} produits chargés`;
      }
      if (loaderState === "error") {
        loadingValue.textContent = total === null ? "Chargement arrêté" : `${displayed} / ${total} — chargement arrêté`;
      }

      uniqueValue.textContent = `${uniqueCount} produit${uniqueCount > 1 ? "s" : ""} unique${uniqueCount > 1 ? "s" : ""}`;
      duplicatesStat.hidden = duplicateCount === 0;
      duplicatesValue.textContent = `${duplicateCount} doublon${duplicateCount > 1 ? "s" : ""} Carrefour ignoré${duplicateCount > 1 ? "s" : ""}`;
      detectionWarningStat.hidden = missingCount === 0;
      detectionWarningValue.textContent = `⚠ ${missingCount} produit${missingCount > 1 ? "s" : ""} non détecté${missingCount > 1 ? "s" : ""}`;
      selectionValue.textContent = `${selectedCount} produit${selectedCount > 1 ? "s" : ""} sélectionné${selectedCount > 1 ? "s" : ""}`;
      copyButton.textContent = `Copier (${selectedCount})`;
      copyButton.disabled = selectedCount === 0;
      selectAllButton.disabled = !hasProducts;
      invertButton.disabled = !hasProducts;
      clearButton.disabled = selectedCount === 0;
      setButtonState(loadButton, { label: "Tout charger", disabled: isRunning, hidden: isRunning, primary: true });
      setButtonState(loadAndSelectButton, { label: "Tout charger + sélectionner", disabled: isRunning, hidden: isRunning });
      setButtonState(stopButton, { label: "Arrêter le chargement", disabled: !isRunning, hidden: !isRunning, stop: true });
      copyButton.className = "primary";
      if (state.reason && loaderState === "error") {
        showFeedback(state.reason, "error");
      }
    }

    function destroy() {
      destroyed = true;
      if (feedbackTimer !== null) {
        windowRef?.clearTimeout?.(feedbackTimer);
        feedbackTimer = null;
      }
      host.remove?.();
    }

    return Object.freeze({
      host,
      update,
      showFeedback,
      destroy
    });
  }

  return Object.freeze({
    PREFIX,
    TOOLBAR_ATTRIBUTE,
    createToolbar
  });
});
