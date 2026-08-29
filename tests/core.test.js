"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");
const {
  makeProductPage,
  wait,
  waitForState,
  createTestController
} = require("./fake-dom.cjs");

test("parseProductCounter extrait les deux nombres dans les formats courants", () => {
  const cases = [
    ["Vous consultez 30 des 235 produits", { displayed: 30, total: 235 }],
    ["Vous consultez 60 des 235 produits", { displayed: 60, total: 235 }],
    ["Vous consultez 235 des 235 produits", { displayed: 235, total: 235 }],
    ["Vous consultez 1 des 1 produits", { displayed: 1, total: 1 }],
    ["Texte avant — VOUS   CONSULTEZ 1\u00a0235 des 2\u202f000 PRODUITS — texte après", { displayed: 1235, total: 2000 }]
  ];

  for (const [input, expected] of cases) {
    assert.deepEqual(core.parseProductCounter(input), expected);
  }
});

test("parseProductCounter rejette une entrée qui ne décrit pas la pagination", () => {
  assert.equal(core.parseProductCounter(""), null);
  assert.equal(core.parseProductCounter("Vous consultez des produits"), null);
  assert.equal(core.parseProductCounter("Vous consultez 30 sur 235 produits"), null);
  assert.equal(core.parseProductCounter(null), null);
});

test("readProductCounter choisit le texte de pagination au milieu d’un DOM plus large", () => {
  const page = makeProductPage({ displayed: 30, total: 235, productCount: 30 });
  assert.deepEqual(core.readProductCounter(page.document), { displayed: 30, total: 235 });
});

test("findNextProductsControl privilégie le contrôle interactif correctement nommé", () => {
  const page = makeProductPage();
  assert.equal(core.findNextProductsControl(page.document), page.button);

  page.button.textContent = "  PRODUITS\u00a0\u00a0SUIVANTS  ";
  page.button.removeAttribute("aria-label");
  assert.equal(core.findNextProductsControl(page.document), page.button);

  page.button.textContent = "";
  page.button.setAttribute("aria-label", "Afficher les produits suivants");
  assert.equal(core.findNextProductsControl(page.document), page.button);
});

test("findNextProductsControl ignore les contrôles cachés ou désactivés et évite les faux positifs", () => {
  const page = makeProductPage();
  page.button.disabled = true;

  const hidden = page.document.createElement("button");
  hidden.textContent = "Produits suivants";
  hidden.hidden = true;
  page.pagination.appendChild(hidden);

  const unrelated = page.document.createElement("button");
  unrelated.textContent = "Charger les recommandations";
  page.pagination.appendChild(unrelated);

  const good = page.document.createElement("div");
  good.setAttribute("role", "button");
  good.textContent = "Produits\u202fsuivants";
  page.pagination.appendChild(good);

  assert.equal(core.findNextProductsControl(page.document), good);
});

test("la machine confirme un cycle 30 → 60 puis s’arrête à 60/60", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 15);
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.COMPLETED);

  assert.equal(page.button.clickCount, 1);
  assert.equal(page.productList.children.length, 60);
  assert.equal(finalState.displayed, 60);
  assert.equal(finalState.total, 60);
  assert.equal(page.document._observers.size, 0);
});

test("la machine enchaîne plusieurs lots sans double boucle", async () => {
  const page = makeProductPage({ displayed: 30, total: 120, productCount: 30 });
  const batches = [60, 90, 120];
  page.button.onClick = () => {
    const displayed = batches[page.button.clickCount - 1];
    page.window.setTimeout(() => page.setResults({ displayed, productCount: displayed, showButton: displayed < 120 }), 10);
  };
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.COMPLETED);
  await wait(40);

  assert.equal(page.button.clickCount, 3);
  assert.equal(page.productList.children.length, 120);
  assert.equal(testContext.controller.isRunning(), false);
  assert.equal(page.document._observers.size, 0);
});

test("210 → 235 est le dernier cycle quand le compteur devient complet", async () => {
  const page = makeProductPage({ displayed: 210, total: 235, productCount: 210 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 235, productCount: 235, showButton: true }), 10);
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.COMPLETED);
  await wait(30);

  assert.equal(page.button.clickCount, 1);
  assert.equal(page.productList.children.length, 235);
});

test("la disparition du bouton après une progression est une fin normale", async () => {
  const page = makeProductPage({ displayed: 30, total: 45, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 30, total: 45, productCount: 45, showButton: false, counterText: "Produits chargés" }), 10);
  const testContext = createTestController(page, { core, config: { CONTROL_WAIT_TIMEOUT_MS: 30 } });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.COMPLETED);

  assert.equal(page.button.clickCount, 1);
  assert.match(finalState.reason, /contrôle|chargés|complet/i);
});

test("aucune progression finit en ERR après un nombre fini de tentatives", async () => {
  const page = makeProductPage({ displayed: 30, total: 235, productCount: 30 });
  page.button.onClick = () => {};
  const testContext = createTestController(page, { core, config: { PROGRESS_WAIT_TIMEOUT_MS: 35, CONTROL_WAIT_TIMEOUT_MS: 30 } });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.ERROR, 1_000);

  assert.equal(page.button.clickCount, 3);
  assert.match(finalState.reason, /Aucune progression détectée/i);
});

test("un timeout de chargement lent est traité explicitement", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 150);
  const testContext = createTestController(page, {
    core,
    config: { PROGRESS_WAIT_TIMEOUT_MS: 20, MAX_NO_PROGRESS_ATTEMPTS: 1 }
  });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.ERROR, 500);

  assert.equal(page.button.clickCount, 1);
  assert.match(finalState.reason, /Aucune progression détectée/i);
});

test("l’arrêt manuel annule les attentes et empêche tout clic futur", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 100);
  const testContext = createTestController(page, { core, config: { PROGRESS_WAIT_TIMEOUT_MS: 300 } });

  testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.RUNNING);
  const stopped = testContext.controller.stop();
  await wait(160);

  assert.equal(stopped.state, core.STATES.IDLE);
  assert.equal(testContext.controller.getState().state, core.STATES.IDLE);
  assert.equal(page.button.clickCount, 0);
  assert.equal(testContext.notifications.some((status) => status.state === core.STATES.COMPLETED), false);
  assert.equal(page.document._observers.size, 0);
});

test("un résultat vide déjà complet ne déclenche aucun clic", async () => {
  const page = makeProductPage({ displayed: 0, total: 0, productCount: 0, showButton: false });
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.COMPLETED);

  assert.equal(page.button.clickCount, 0);
  assert.equal(finalState.displayed, 0);
  assert.equal(finalState.total, 0);
});

test("un CAPTCHA ou une fenêtre de cookies visible provoque un arrêt propre", async () => {
  const page = makeProductPage();
  const blocker = page.document.createElement("div");
  blocker.setAttribute("role", "dialog");
  blocker.textContent = "Gestion des cookies — Accepter tout — Refuser tout";
  page.document.body.appendChild(blocker);
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  const finalState = await waitForState(testContext.controller, core.STATES.ERROR);

  assert.match(finalState.reason, /cookies/i);
  assert.equal(page.button.clickCount, 0);
});

test("un double démarrage ne crée pas une seconde exécution", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 10);
  const testContext = createTestController(page, { core });

  const first = testContext.controller.start();
  const second = testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.COMPLETED);

  assert.equal(first.runId, second.runId);
  assert.equal(page.button.clickCount, 1);
});

test("les mutations sans rapport ne valident pas prématurément un clic", async () => {
  const page = makeProductPage({ displayed: 30, total: 60, productCount: 30 });
  page.button.onClick = () => {
    page.window.setTimeout(() => {
      const unrelated = page.document.createElement("div");
      unrelated.textContent = "Publicité mise à jour";
      page.main.appendChild(unrelated);
    }, 8);
    page.window.setTimeout(() => page.setResults({ displayed: 60, productCount: 60, showButton: false }), 35);
  };
  const testContext = createTestController(page, { core });

  testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.COMPLETED);

  assert.equal(page.button.clickCount, 1);
  assert.equal(page.productList.children.length, 60);
});

test("un changement de recherche SPA réinitialise le contexte puis reprend", async () => {
  const page = makeProductPage({ displayed: 30, total: 235, productCount: 30, query: "poulet" });
  page.button.onClick = () => {
    if (page.button.clickCount === 1) {
      page.window.setTimeout(() => page.changeContext({ query: "boeuf", displayed: 1, total: 2, productCount: 1, productPrefix: "boeuf", showButton: true }), 10);
      return;
    }
    page.window.setTimeout(() => page.setResults({ displayed: 2, total: 2, productCount: 2, showButton: false }), 10);
  };
  const testContext = createTestController(page, { core, config: { CONTEXT_WAIT_TIMEOUT_MS: 300 } });

  testContext.controller.start();
  await waitForState(testContext.controller, core.STATES.COMPLETED, 1_500);

  assert.equal(page.button.clickCount, 2);
  assert.equal(page.window.location.href, "https://www.carrefour.fr/s?q=boeuf");
  assert.equal(page.productList.children.length, 2);
});
