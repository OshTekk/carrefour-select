(function initializeCarrefourSelectServiceWorker() {
  "use strict";

  const PREFIX = "[Carrefour Select]";
  const DEFAULT_TITLE = "Carrefour Select — Inactif";
  const VISUALS = Object.freeze({
    idle: Object.freeze({ badge: "OFF", color: "#6b7280", title: "Carrefour Select — Inactif" }),
    stopping: Object.freeze({ badge: "OFF", color: "#6b7280", title: "Carrefour Select — Arrêt en cours" }),
    running: Object.freeze({ badge: "ON", color: "#0b57d0", title: "Carrefour Select — Chargement automatique actif" }),
    completed: Object.freeze({ badge: "OK", color: "#188038", title: "Carrefour Select — Tous les produits sont chargés" }),
    error: Object.freeze({ badge: "ERR", color: "#b3261e", title: "Carrefour Select — Arrêté : intervention nécessaire" })
  });

  const latestSequenceByTab = new Map();
  const pageInstanceByTab = new Map();
  const visualQueueByTab = new Map();

  function log(level, ...args) {
    const method = console[level];
    if (typeof method === "function") {
      method.call(console, PREFIX, ...args);
    }
  }

  function visualForState(state) {
    return VISUALS[state] ?? VISUALS.idle;
  }

  async function applyVisual(tabId, visual) {
    await chrome.action.setBadgeText({ tabId, text: visual.badge });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: visual.color });
    await chrome.action.setTitle({ tabId, title: visual.title });
  }

  function queueVisual(tabId, visual) {
    const previous = visualQueueByTab.get(tabId) ?? Promise.resolve();
    const next = previous
      .catch((error) => {
        log("warn", "Une mise à jour précédente du badge a échoué.", error);
      })
      .then(() => applyVisual(tabId, visual));

    visualQueueByTab.set(tabId, next);
    next.catch((error) => {
      log("error", "Impossible de mettre à jour le badge.", error);
    });
  }

  function updateTabStatus(tabId, status) {
    const pageInstanceId = typeof status.pageInstanceId === "string" ? status.pageInstanceId : null;
    if (pageInstanceId) {
      const previousPageInstanceId = pageInstanceByTab.get(tabId);
      if (previousPageInstanceId && previousPageInstanceId !== pageInstanceId) {
        latestSequenceByTab.set(tabId, -1);
      }
      pageInstanceByTab.set(tabId, pageInstanceId);
    }

    const sequence = Number.isSafeInteger(status.sequence) ? status.sequence : 0;
    const previousSequence = latestSequenceByTab.get(tabId) ?? -1;
    if (sequence < previousSequence) {
      return;
    }
    latestSequenceByTab.set(tabId, sequence);
    queueVisual(tabId, visualForState(status.state));
  }

  async function toggleTab(tabId) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: "carrefour-select-toggle"
      });
      if (!response?.ok) {
        queueVisual(tabId, VISUALS.error);
        log("error", response?.reason ?? "Le content script n’a pas confirmé l’activation.");
      }
    } catch (error) {
      queueVisual(tabId, VISUALS.error);
      log("warn", "Aucun content script Carrefour disponible dans cet onglet.", error);
    }
  }

  chrome.action.onClicked.addListener((tab) => {
    if (!Number.isInteger(tab?.id)) {
      log("warn", "Clic d’action reçu sans identifiant d’onglet.");
      return;
    }
    void toggleTab(tab.id);
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type !== "carrefour-select-status" || !Number.isInteger(sender?.tab?.id) || (sender.frameId ?? 0) !== 0) {
      return;
    }
    updateTabStatus(sender.tab.id, message);
  });

  chrome.runtime.onInstalled.addListener(() => {
    Promise.all([
      chrome.action.setBadgeText({ text: VISUALS.idle.badge }),
      chrome.action.setBadgeBackgroundColor({ color: VISUALS.idle.color }),
      chrome.action.setTitle({ title: DEFAULT_TITLE })
    ]).catch((error) => {
      log("warn", "Impossible de définir l’état visuel par défaut.", error);
    });
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === "loading" || changeInfo.url) {
      latestSequenceByTab.delete(tabId);
      pageInstanceByTab.delete(tabId);
      queueVisual(tabId, VISUALS.idle);
    }
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    latestSequenceByTab.delete(tabId);
    pageInstanceByTab.delete(tabId);
    visualQueueByTab.delete(tabId);
  });
})();
