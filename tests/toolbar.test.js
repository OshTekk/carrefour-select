"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const toolbarFactory = require("../toolbar.js");
const { createEnvironment, wait } = require("./fake-dom.cjs");

function getActionButton(toolbar, action) {
  return toolbar.host.shadowRoot.querySelector(`[data-action='${action}']`);
}

test("la toolbar utilise un Shadow DOM et expose les actions principales au clavier", () => {
  const page = createEnvironment("https://www.carrefour.fr/s?q=poulet");
  const calls = [];
  const toolbar = toolbarFactory.createToolbar({
    documentRef: page.document,
    windowRef: page.window,
    onLoad: () => calls.push("load"),
    onLoadAndSelect: () => calls.push("load-and-select"),
    onStop: () => calls.push("stop"),
    onSelectAll: () => calls.push("select-all"),
    onClear: () => calls.push("clear"),
    onInvert: () => calls.push("invert"),
    onCopy: () => calls.push("copy")
  });

  assert.ok(toolbar.host.shadowRoot);
  assert.equal(toolbar.host.getAttribute(toolbarFactory.TOOLBAR_ATTRIBUTE), "true");
  for (const action of ["load", "load-and-select", "stop", "select-all", "clear", "invert", "copy"]) {
    getActionButton(toolbar, action).click();
  }
  assert.deepEqual(calls, ["load", "load-and-select", "stop", "select-all", "clear", "invert", "copy"]);
  toolbar.destroy();
});

test("la toolbar reflète le chargement, la sélection et le bouton Copier", () => {
  const page = createEnvironment();
  const toolbar = toolbarFactory.createToolbar({ documentRef: page.document, windowRef: page.window });

  toolbar.update({ visible: true, loadedCount: 30, selectedCount: 3, displayed: 30, total: 235, loaderState: "running" });
  const loading = toolbar.host.shadowRoot.querySelector("[data-field='loading']");
  const selection = toolbar.host.shadowRoot.querySelector("[data-field='selection']");
  const unique = toolbar.host.shadowRoot.querySelector("[data-field='unique']");
  const duplicates = toolbar.host.shadowRoot.querySelector("[data-field='duplicates']");
  const copy = getActionButton(toolbar, "copy");
  const stop = getActionButton(toolbar, "stop");

  assert.equal(toolbar.host.hidden, false);
  assert.equal(loading.textContent, "30 / 235 chargés");
  assert.equal(unique.textContent, "30 produits uniques");
  assert.equal(duplicates.parentElement.hidden, true);
  assert.equal(selection.textContent, "3 produits sélectionnés");
  assert.equal(copy.textContent, "Copier (3)");
  assert.equal(copy.disabled, false);
  assert.equal(stop.hidden, false);

  toolbar.update({ visible: true, loadedCount: 235, selectedCount: 0, displayed: 235, total: 235, loaderState: "completed" });
  assert.equal(loading.textContent, "✓ 235 / 235 produits chargés");
  assert.equal(selection.textContent, "0 produit sélectionné");
  assert.equal(copy.disabled, true);
  assert.equal(stop.hidden, true);
  toolbar.destroy();
});

test("la toolbar distingue les doublons DOM des produits non détectés", () => {
  const page = createEnvironment();
  const toolbar = toolbarFactory.createToolbar({ documentRef: page.document, windowRef: page.window });
  const unique = toolbar.host.shadowRoot.querySelector("[data-field='unique']");
  const duplicatesStat = toolbar.host.shadowRoot.querySelector("[data-field='duplicates']").parentElement;
  const warningStat = toolbar.host.shadowRoot.querySelector("[data-field='detection-warning']").parentElement;

  toolbar.update({
    visible: true,
    loadedCount: 220,
    selectedCount: 220,
    displayed: 229,
    total: 229,
    validProductCards: 229,
    uniqueProductIdentities: 220,
    missingComparedWithCounter: 0,
    loaderState: "completed"
  });
  assert.equal(unique.textContent, "220 produits uniques");
  assert.equal(duplicatesStat.hidden, false);
  assert.equal(duplicatesStat.textContent, "9 doublons Carrefour ignorés");
  assert.equal(warningStat.hidden, true);

  toolbar.update({
    visible: true,
    loadedCount: 219,
    selectedCount: 219,
    displayed: 229,
    total: 229,
    validProductCards: 219,
    uniqueProductIdentities: 219,
    missingComparedWithCounter: 10,
    loaderState: "completed"
  });
  assert.equal(duplicatesStat.hidden, true);
  assert.equal(warningStat.hidden, false);
  assert.equal(warningStat.textContent, "⚠ 10 produits non détectés");
  toolbar.destroy();
});

test("le retour visuel de copie est temporaire et non intrusif", async () => {
  const page = createEnvironment();
  const toolbar = toolbarFactory.createToolbar({ documentRef: page.document, windowRef: page.window });

  toolbar.showFeedback("✓ 2 produits copiés", "success", 15);
  const feedback = toolbar.host.shadowRoot.querySelector(".feedback");
  assert.equal(feedback.textContent, "✓ 2 produits copiés");
  assert.equal(feedback.getAttribute("data-kind"), "success");
  await wait(30);
  assert.equal(feedback.textContent, "");
  toolbar.destroy();
});
