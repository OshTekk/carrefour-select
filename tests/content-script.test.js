"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const core = require("../core.js");
const productTools = require("../product-tools.js");
const toolbarFactory = require("../toolbar.js");
const { makeProductPage, wait } = require("./fake-dom.cjs");

function makeMessageEvent() {
  const listeners = [];
  return {
    addListener(listener) {
      listeners.push(listener);
    },
    dispatch(...args) {
      return listeners.map((listener) => listener(...args));
    }
  };
}

function dispatchToggle(onMessage) {
  let response;
  onMessage.dispatch(
    { type: "carrefour-select-toggle" },
    {},
    (value) => {
      response = value;
    }
  );
  return response;
}

function installContentScript(page) {
  const statuses = [];
  const warnings = [];
  const onMessage = makeMessageEvent();
  const chrome = {
    runtime: {
      onMessage,
      sendMessage(message) {
        statuses.push(message);
        return Promise.resolve();
      }
    }
  };
  const context = vm.createContext({
    CarrefourSelectCore: core,
    CarrefourSelectProductTools: productTools,
    CarrefourSelectToolbar: toolbarFactory,
    chrome,
    console: { log() {}, warn(...args) { warnings.push(args.join(" ")); }, error() {} },
    crypto: { randomUUID: () => "test-page-instance" },
    document: page.document,
    window: page.window,
    AbortController,
    Date,
    Math,
    Object,
    Promise,
    String,
    Number,
    setTimeout,
    clearTimeout
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "content-script.js"), "utf8");
  vm.runInContext(source, context, { filename: "content-script.js" });
  return { onMessage, statuses, warnings };
}

async function waitForStatus(statuses, state, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const matching = statuses.find((status) => status.state === state);
    if (matching) {
      return matching;
    }
    await wait(5);
  }
  throw new Error(`Status ${state} was not emitted: ${JSON.stringify(statuses.map(({ state: currentState, reason, displayed, total }) => ({ state: currentState, reason, displayed, total })))}.`);
}

test("le content script publie OFF puis relaie un cycle jusqu’à OK", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 10);
  const integration = installContentScript(page);
  const response = dispatchToggle(integration.onMessage);

  assert.equal(integration.statuses[0].state, "idle");
  assert.equal(response.ok, true);
  const completed = await waitForStatus(integration.statuses, "completed");
  assert.equal(completed.displayed, 60);
  assert.equal(page.button.clickCount, 1);
});

test("le second message de toggle arrête immédiatement la boucle", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 100);
  const integration = installContentScript(page);
  const firstResponse = dispatchToggle(integration.onMessage);
  const secondResponse = dispatchToggle(integration.onMessage);
  await wait(150);

  assert.equal(firstResponse.state, "running");
  assert.equal(secondResponse.state, "idle");
  assert.equal(page.button.clickCount, 0);
  assert.equal(integration.statuses.at(-1).state, "idle");
});

test("Tout charger + sélectionner relie la toolbar au chargeur et aux nouvelles cartes", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 10);
  const integration = installContentScript(page);

  const toolbarHost = page.document.querySelector("[data-carrefour-select-toolbar]");
  toolbarHost.shadowRoot.querySelector("[data-action='load-and-select']").click();
  await waitForStatus(integration.statuses, "completed");

  const selection = toolbarHost.shadowRoot.querySelector("[data-field='selection']");
  const loading = toolbarHost.shadowRoot.querySelector("[data-field='loading']");
  const unique = toolbarHost.shadowRoot.querySelector("[data-field='unique']");
  assert.equal(loading.textContent, "✓ 60 / 60 produits chargés");
  assert.equal(unique.textContent, "60 produits uniques");
  assert.equal(selection.textContent, "60 produits sélectionnés");
  assert.equal(page.document.querySelectorAll("[data-carrefour-select-selection]").length, 60);
});

test("Copier depuis la toolbar transmet uniquement les cartes sélectionnées", async () => {
  const page = makeProductPage({ displayed: 3, total: 3, productCount: 3, showButton: false });
  let copiedText = "";
  page.window.navigator = {
    clipboard: {
      writeText: async (text) => {
        copiedText = text;
      }
    }
  };
  const integration = installContentScript(page);
  const hosts = page.document.querySelectorAll("[data-carrefour-select-selection]");
  hosts[0].shadowRoot.querySelector("button").click();
  hosts[2].shadowRoot.querySelector("button").click();

  const toolbarHost = page.document.querySelector("[data-carrefour-select-toolbar]");
  toolbarHost.shadowRoot.querySelector("[data-action='copy']").click();
  await wait(20);

  assert.match(copiedText, /Produits sélectionnés : 2/iu);
  assert.match(copiedText, /## 1\. Produit 0/iu);
  assert.match(copiedText, /## 2\. Produit 2/iu);
  assert.doesNotMatch(copiedText, /## 2\. Produit 1/iu);
  assert.ok(integration.statuses.some((status) => status.state === "idle"));
});

test("journalise une divergence entre les cartes détectées et le compteur Carrefour", async () => {
  const page = makeProductPage({ displayed: 53, total: 53, productCount: 53, showButton: false });
  const integration = installContentScript(page);
  dispatchToggle(integration.onMessage);
  await waitForStatus(integration.statuses, "completed");

  page.setResults({ displayed: 53, total: 53, productCount: 76, showButton: false });
  await wait(180);

  assert.ok(integration.warnings.some((message) => /76 product candidates found while Carrefour reports 53 products/iu.test(message)));
});

test("signale explicitement quand le compteur Carrefour dépasse les identités sélectionnables", async () => {
  const page = makeProductPage({ displayed: 229, total: 229, productCount: 219, showButton: false, query: "dentifrice" });
  const integration = installContentScript(page);
  const toolbarHost = page.document.querySelector("[data-carrefour-select-toolbar]");
  toolbarHost.shadowRoot.querySelector("[data-action='load-and-select']").click();
  await waitForStatus(integration.statuses, "completed");

  assert.equal(toolbarHost.shadowRoot.querySelector("[data-field='selection']").textContent, "219 produits sélectionnés");
  assert.equal(toolbarHost.shadowRoot.querySelector("[data-field='detection-warning']").parentElement.hidden, false);
  assert.ok(integration.warnings.some((message) => /Carrefour reports 229 products but only 219 unique selectable products were detected \(10 missing\)/iu.test(message)));
});
