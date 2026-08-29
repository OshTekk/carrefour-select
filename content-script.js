(function initializeCarrefourSelectContentScript() {
  "use strict";

  const core = globalThis.CarrefourSelectCore;
  const productTools = globalThis.CarrefourSelectProductTools;
  const toolbarFactory = globalThis.CarrefourSelectToolbar;
  const prefix = "[Carrefour Select]";

  if (!core || !productTools || !toolbarFactory) {
    console.error(prefix, "Un module de l’extension n’a pas été chargé.");
    return;
  }

  const pageCrypto = typeof crypto !== "undefined" ? crypto : null;
  const pageInstanceId = typeof pageCrypto?.randomUUID === "function"
    ? pageCrypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let controller = null;
  let selectionManager = null;
  let toolbar = null;
  let latestLoaderState = {
    state: core.STATES.IDLE,
    displayed: null,
    total: null,
    reason: "Prêt. Cliquez sur l’icône pour démarrer."
  };
  let latestSelectionState = {
    loadedCount: 0,
    selectedCount: 0,
    autoSelect: false
  };
  let latestProductDiagnostic = null;
  let loadingWasActive = false;
  let lastConsistencyWarningKey = "";
  let lastDetectionWarningKey = "";

  function sendStatus(status) {
    const message = {
      type: "carrefour-select-status",
      pageInstanceId,
      ...status
    };

    try {
      const pending = chrome.runtime.sendMessage(message);
      pending?.catch((error) => {
        console.warn(prefix, "Le service worker n’est plus joignable.", error);
      });
    } catch (error) {
      console.warn(prefix, "Impossible d’envoyer l’état au service worker.", error);
    }
  }

  function updateToolbar() {
    const diagnostic = latestProductDiagnostic;
    toolbar?.update({
      visible: latestSelectionState.loadedCount > 0 || latestLoaderState.state === core.STATES.RUNNING || latestLoaderState.state === core.STATES.ERROR || latestLoaderState.state === core.STATES.COMPLETED,
      loadedCount: latestSelectionState.loadedCount,
      selectedCount: latestSelectionState.selectedCount,
      displayed: latestLoaderState.displayed,
      total: latestLoaderState.total,
      loaderState: latestLoaderState.state,
      reason: latestLoaderState.reason,
      rawProductArticles: diagnostic?.rawProductArticles,
      validProductCards: diagnostic?.validProductCards,
      uniqueProductIdentities: diagnostic?.uniqueProductIdentities,
      duplicateProductCards: diagnostic?.duplicateProductCards,
      missingComparedWithCounter: diagnostic?.missingComparedWithCounter
    });
  }

  function runProductDetectionDiagnostic() {
    if (typeof productTools.getProductDetectionDiagnostic !== "function") {
      return null;
    }

    try {
      const selectedProducts = selectionManager?.getSelectedProducts?.() ?? [];
      const diagnostic = productTools.getProductDetectionDiagnostic(document, {
        counter: {
          displayed: latestLoaderState.displayed,
          total: latestLoaderState.total
        },
        selectedProducts
      });
      const expectedCount = diagnostic.carrefourCounterTotal ?? diagnostic.carrefourCounterDisplayed;
      const summary = {
        "Carrefour counter total": diagnostic.carrefourCounterTotal,
        "Raw product articles": diagnostic.rawProductArticles,
        "Valid product cards": diagnostic.validProductCards,
        "Unique identities": diagnostic.uniqueProductIdentities,
        "Selected products": diagnostic.selectedProducts,
        "Exported products": diagnostic.exportedProducts
      };

      if (productTools.isProductDetectionDebugEnabled?.()) {
        console.info("[Carrefour Select][diagnostic]", summary);
        if (diagnostic.rejectedCards.length > 0) {
          console.warn(prefix, "Rejected real product cards:", diagnostic.rejectedCards);
        }
        if (diagnostic.identityCollisions.length > 0) {
          console.warn(prefix, "Identity collisions:", diagnostic.identityCollisions);
        }
      }

      if (Number.isSafeInteger(expectedCount) && diagnostic.uniqueProductIdentities !== expectedCount) {
        const mismatchKey = `${expectedCount}:${diagnostic.validProductCards}:${diagnostic.uniqueProductIdentities}`;
        if (mismatchKey !== lastDetectionWarningKey) {
          lastDetectionWarningKey = mismatchKey;
          const duplicateCards = diagnostic.duplicateProductCards ?? Math.max(diagnostic.validProductCards - diagnostic.uniqueProductIdentities, 0);
          const missingCards = diagnostic.missingComparedWithCounter ?? Math.max(expectedCount - diagnostic.validProductCards, 0);
          if (diagnostic.uniqueProductIdentities < expectedCount && missingCards === 0 && duplicateCards > 0) {
            console.warn(prefix, `Carrefour reports ${expectedCount} products; ${duplicateCards} duplicate DOM cards were collapsed into ${diagnostic.uniqueProductIdentities} unique selectable products.`);
          } else if (diagnostic.uniqueProductIdentities < expectedCount) {
            const difference = expectedCount - diagnostic.uniqueProductIdentities;
            console.warn(prefix, `Detection mismatch: Carrefour reports ${expectedCount} products but only ${diagnostic.uniqueProductIdentities} unique selectable products were detected (${difference} missing).`);
          } else {
            const difference = diagnostic.uniqueProductIdentities - expectedCount;
            console.warn(prefix, `Detection mismatch: Carrefour reports ${expectedCount} products but ${diagnostic.uniqueProductIdentities} unique selectable products were detected (${difference} extra candidates).`);
          }
        }
      } else {
        lastDetectionWarningKey = "";
      }

      latestProductDiagnostic = diagnostic;
      return diagnostic;
    } catch (error) {
      console.error(prefix, "Le diagnostic de détection a échoué.", error);
      return null;
    }
  }

  function onSelectionState(state) {
    latestSelectionState = state;
    if (latestProductDiagnostic && latestProductDiagnostic.uniqueProductIdentities !== state.loadedCount) {
      latestProductDiagnostic = null;
    }
    const displayed = latestLoaderState.displayed;
    if (Number.isSafeInteger(displayed) && state.loadedCount > displayed) {
      const warningKey = `${displayed}:${state.loadedCount}`;
      if (warningKey !== lastConsistencyWarningKey) {
        lastConsistencyWarningKey = warningKey;
        console.warn(prefix, `Warning: ${state.loadedCount} product candidates found while Carrefour reports ${displayed} products.`);
      }
    } else {
      lastConsistencyWarningKey = "";
    }
    updateToolbar();
  }

  function onLoaderState(status) {
    latestLoaderState = status;
    if (status.state === core.STATES.RUNNING) {
      loadingWasActive = true;
    }
    if (loadingWasActive && [core.STATES.IDLE, core.STATES.COMPLETED, core.STATES.ERROR].includes(status.state)) {
      if ([core.STATES.COMPLETED, core.STATES.ERROR].includes(status.state)) {
        // Reconcile once before disabling auto-select so a late-rendered final card is included.
        selectionManager?.reconcile();
      }
      selectionManager?.setAutoSelect(false);
      loadingWasActive = false;
    }
    if (status.state === core.STATES.COMPLETED) {
      runProductDetectionDiagnostic();
    }
    updateToolbar();
    sendStatus(status);
  }

  function startLoading() {
    selectionManager?.setAutoSelect(false);
    return controller?.start();
  }

  function startLoadingAndSelecting() {
    selectionManager?.setAutoSelect(true);
    return controller?.start();
  }

  function stopLoading() {
    return controller?.stop();
  }

  async function copySelection() {
    try {
      const result = await selectionManager.copySelected();
      toolbar.showFeedback(`✓ ${result.count} produit${result.count > 1 ? "s" : ""} copié${result.count > 1 ? "s" : ""}`, "success", 2_800);
      return result;
    } catch (error) {
      toolbar.showFeedback(error?.message || "Impossible de copier la sélection.", "error");
      return null;
    }
  }

  toolbar = toolbarFactory.createToolbar({
    documentRef: document,
    windowRef: window,
    logger: console,
    onLoad: startLoading,
    onLoadAndSelect: startLoadingAndSelecting,
    onStop: stopLoading,
    onSelectAll: () => {
      const state = selectionManager?.selectAllLoaded();
      runProductDetectionDiagnostic();
      return state;
    },
    onClear: () => selectionManager?.clear(),
    onInvert: () => selectionManager?.invert(),
    onCopy: copySelection
  });

  selectionManager = productTools.createSelectionManager({
    documentRef: document,
    windowRef: window,
    logger: console,
    notify: onSelectionState
  });

  controller = core.createLoaderController({
    documentRef: document,
    windowRef: window,
    notify: onLoaderState,
    logger: console
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== "carrefour-select-toggle") {
      return;
    }

    try {
      const state = controller.toggle();
      sendResponse({ ok: true, state: state.state, runId: state.runId });
    } catch (error) {
      console.error(prefix, "Erreur inattendue lors du changement d’état.", error);
      sendResponse({ ok: false, reason: core.errorMessage(error) });
    }
  });

  controller.initialize();
})();
