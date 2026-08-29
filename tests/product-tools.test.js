"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const tools = require("../product-tools.js");
const {
  createEnvironment,
  wait
} = require("./fake-dom.cjs");

function appendTextElement(documentRef, parent, tagName, text, attributes = {}) {
  const element = documentRef.createElement(tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function createRichCard(page, { id, slug, name, brand = "", quantity = "", price = "", pricePerUnit = "", previousPrice = "", promotion = "", nutriScore = "", labels = [], availability = "" }) {
  const { document: documentRef } = page;
  const card = documentRef.createElement("article");
  card.setAttribute("data-testid", id);
  card.setAttribute("class", "product-list-card-plp-grid-new");

  const titleLink = documentRef.createElement("a");
  titleLink.setAttribute("href", `/p/${slug}-${id}`);
  if (brand) {
    appendTextElement(documentRef, titleLink, "span", brand, { class: "product-brand" });
  }
  appendTextElement(documentRef, titleLink, "p", name, { class: "product-card-title__text" });
  card.appendChild(titleLink);

  if (quantity) {
    appendTextElement(documentRef, card, "div", quantity, { class: "product-meta", "aria-label": quantity });
  }
  if (price) {
    appendTextElement(documentRef, card, "div", price, { "data-testid": "product-price__amount--main" });
  }
  if (previousPrice) {
    appendTextElement(documentRef, card, "del", previousPrice, { class: "old-price" });
  }
  if (pricePerUnit) {
    appendTextElement(documentRef, card, "span", pricePerUnit, { class: "per-unit" });
  }
  if (promotion) {
    appendTextElement(documentRef, card, "span", promotion, { "data-testid": "promotion" });
  }
  if (nutriScore) {
    const image = documentRef.createElement("img");
    image.setAttribute("alt", `Nutri-Score: ${nutriScore}`);
    card.appendChild(image);
  }
  for (const label of labels) {
    appendTextElement(documentRef, card, "span", label, { class: "product-label" });
  }
  if (availability) {
    appendTextElement(documentRef, card, "p", availability, { "data-testid": "freshness-badge" });
  }
  page.productList.appendChild(card);
  return card;
}

function createAlternativeCard(page, { url, name = "Filets de poulet", brand = "", quantity = "" }) {
  const { document: documentRef } = page;
  const card = documentRef.createElement("div");
  card.setAttribute("class", "product-card alternative-product-card");
  const titleLink = documentRef.createElement("a");
  titleLink.setAttribute("href", url);
  if (brand) {
    appendTextElement(documentRef, titleLink, "span", brand, { class: "product-brand" });
  }
  appendTextElement(documentRef, titleLink, "p", name, { class: "product-card-title__text" });
  card.appendChild(titleLink);
  if (quantity) {
    appendTextElement(documentRef, card, "div", quantity, { class: "product-meta", "aria-label": quantity });
  }
  page.productList.appendChild(card);
  return card;
}

function appendReviewLink(page, card, { productUrl, reviewCount = 612, rating = "4.63" }, useCarrefourWrapper = true) {
  const { document: documentRef } = page;
  const parent = useCarrefourWrapper ? documentRef.createElement("div") : card;
  if (useCarrefourWrapper) {
    parent.setAttribute("class", "product-list-card-plp-grid-new__rating");
  }
  const reviewLink = documentRef.createElement("a");
  reviewLink.setAttribute("href", `${productUrl}?anchor=pdp-customers-reviews`);
  reviewLink.textContent = `${reviewCount} avis pour une note moyenne de ${rating} sur 5 (${reviewCount})`;
  parent.appendChild(reviewLink);
  if (useCarrefourWrapper) {
    card.appendChild(parent);
  }
  return reviewLink;
}

function createProductFixture() {
  const page = createEnvironment("https://www.carrefour.fr/s?q=poulet");
  const main = page.document.createElement("main");
  const heading = page.document.createElement("h1");
  heading.textContent = "Affinez votre recherche : poulet";
  const queryInput = page.document.createElement("input");
  queryInput.setAttribute("name", "q");
  queryInput.value = "poulet";
  const section = page.document.createElement("section");
  section.setAttribute("role", "region");
  section.setAttribute("aria-label", "Liste produit :");
  const productList = page.document.createElement("ul");
  productList.setAttribute("id", "data-plp_produits");
  section.appendChild(productList);
  main.appendChild(heading);
  main.appendChild(queryInput);
  main.appendChild(section);
  page.document.body.appendChild(main);
  return { ...page, main, heading, queryInput, productSection: section, productList };
}

test("findProductCards trouve plusieurs cartes et ignore un article sans signal produit", () => {
  const page = createProductFixture();
  const first = createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const second = createRichCard(page, { id: "1000002", slug: "aiguillettes", name: "Aiguillettes" });
  const falseArticle = page.document.createElement("article");
  falseArticle.setAttribute("data-testid", "editorial-card");
  falseArticle.textContent = "Conseil cuisine";
  page.productList.appendChild(falseArticle);

  assert.deepEqual(tools.findProductCards(page.document), [first, second]);
});

test("l’URL canonique prime sur le testid et fusionne deux représentations DOM du même produit", () => {
  const page = createProductFixture();
  const productUrl = "https://www.carrefour.fr/p/filets-de-poulet-5413458017578";
  const cardA = createRichCard(page, {
    id: "5413458017578",
    slug: "filets-de-poulet",
    name: "Filets de poulet"
  });
  const cardB = createAlternativeCard(page, {
    url: productUrl,
    name: "Filets de poulet"
  });

  const expectedIdentity = "carrefour-product:5413458017578";
  assert.equal(tools.getProductIdentity(cardA), expectedIdentity);
  assert.equal(tools.getProductIdentity(cardB), expectedIdentity);
  assert.equal(tools.findProductCards(page.document).length, 1);

  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  assert.equal(manager.getState().loadedCount, 1);
  assert.equal((cardA.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length + cardB.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length), 1);
  manager.selectAllLoaded();
  assert.equal(manager.getState().selectedCount, 1);
  assert.equal(manager.getSelectedProducts().length, 1);
  manager.destroy();
});

test("la fixture réelle œufs avec un lien avis ne crée ni carte ni produit parasite", () => {
  const page = createProductFixture();
  const productUrl = "https://www.carrefour.fr/p/oeufs-frais-poules-plein-air-carrefour-original-3270190205678";
  const productCard = createRichCard(page, {
    id: "3270190205678",
    slug: "oeufs-frais-poules-plein-air-carrefour-original",
    name: "Œufs frais poules plein air CARREFOUR ORIGINAL",
    price: "1,59 €"
  });
  const reviewLink = appendReviewLink(page, productCard, { productUrl });
  const reviewContainer = reviewLink.parentElement;
  const reviewOnlyArticle = page.document.createElement("article");
  reviewOnlyArticle.setAttribute("data-testid", "3270190205678");
  const reviewOnlyLink = page.document.createElement("a");
  reviewOnlyLink.setAttribute("href", `${productUrl}?anchor=pdp-customers-reviews`);
  reviewOnlyLink.textContent = "612 avis pour une note moyenne de 4.63 sur 5 (612)";
  reviewOnlyArticle.appendChild(reviewOnlyLink);
  page.productList.appendChild(reviewOnlyArticle);

  const cards = tools.findProductCards(page.document);
  assert.equal(cards.length, 1);
  assert.equal(cards[0], productCard);
  assert.equal(tools.getProductIdentity(cards[0]), "carrefour-product:3270190205678");
  assert.equal(tools.isValidProductCard(reviewLink), false);
  assert.equal(tools.isValidProductCard(reviewContainer), false);
  assert.equal(tools.isValidProductCard(reviewOnlyArticle), false);
  assert.equal(tools.extractProductData(reviewLink), null);
  assert.equal(tools.extractProductData(reviewContainer), null);
  assert.equal(tools.extractProductData(reviewOnlyArticle), null);
  assert.doesNotMatch(tools.extractProductData(productCard).name, /avis pour une note moyenne/iu);
});

test("une carte avec plusieurs sous-liens produit reste une seule carte", () => {
  const page = createProductFixture();
  const productCard = createRichCard(page, {
    id: "3270190205678",
    slug: "oeufs-frais-poules-plein-air-carrefour-original",
    name: "Œufs frais poules plein air CARREFOUR ORIGINAL",
    price: "1,59 €"
  });
  const productUrl = "https://www.carrefour.fr/p/oeufs-frais-poules-plein-air-carrefour-original-3270190205678";
  const imageLink = page.document.createElement("a");
  imageLink.setAttribute("href", productUrl);
  imageLink.textContent = "Image du produit";
  productCard.appendChild(imageLink);
  appendReviewLink(page, productCard, { productUrl, reviewCount: 612 });
  const promotionLink = page.document.createElement("a");
  promotionLink.setAttribute("href", `${productUrl}?anchor=promotion`);
  promotionLink.textContent = "Voir la promotion";
  const promotionContainer = page.document.createElement("div");
  promotionContainer.setAttribute("class", "product-card promotion-action");
  promotionContainer.appendChild(promotionLink);
  productCard.appendChild(promotionContainer);
  assert.equal(tools.isValidProductCard(promotionContainer), false);

  assert.equal(tools.findProductCards(page.document).length, 1);
  assert.equal(tools.extractProductData(productCard).url, productUrl);
});

test("deux vraies URLs produit différentes donnent deux cartes, même avec le même nom", () => {
  const page = createProductFixture();
  const first = createRichCard(page, { id: "3270190205678", slug: "oeufs-frais", name: "Œufs frais", price: "1,59 €" });
  const second = createRichCard(page, { id: "3270190205685", slug: "oeufs-frais", name: "Œufs frais", price: "2,99 €" });

  assert.deepEqual(tools.findProductCards(page.document), [first, second]);
  assert.equal(tools.getProductIdentity(first), "carrefour-product:3270190205678");
  assert.equal(tools.getProductIdentity(second), "carrefour-product:3270190205685");
});

test("53 cartes dont 23 avec avis donnent 53 cartes, 53 contrôles et 53 exports", () => {
  const page = createProductFixture();
  const reviewLinks = [];
  for (let index = 0; index < 53; index += 1) {
    const id = String(3270190205000 + index);
    const slug = `oeufs-${index}`;
    const productUrl = `https://www.carrefour.fr/p/${slug}-${id}`;
    const card = createRichCard(page, {
      id,
      slug,
      name: `Œufs frais ${index}`,
      price: "1,59 €"
    });
    if (index < 23) {
      reviewLinks.push(appendReviewLink(page, card, { productUrl, reviewCount: 100 + index }));
    }
  }

  assert.equal(tools.findProductCards(page.document).length, 53);
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  manager.selectAllLoaded();

  assert.equal(manager.getState().loadedCount, 53);
  assert.equal(manager.getState().selectedCount, 53);
  assert.equal(page.productList.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 53);
  for (const reviewLink of reviewLinks) {
    assert.equal(reviewLink.parentElement.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 0);
  }

  const products = manager.getSelectedProducts();
  const markdown = tools.exportProducts(products);
  assert.equal(products.length, 53);
  assert.equal(new Set(products.map((product) => product.url)).size, 53);
  assert.match(markdown, /Produits sélectionnés : 53/u);
  assert.equal((markdown.match(/^## /gmu) ?? []).length, 53);
  assert.equal(products.some((product) => /^\d+ avis pour une note moyenne/iu.test(product.name ?? "")), false);
  manager.destroy();
});

test("le diagnostic sépare 229 articles bruts, 229 cartes valides et 219 identités après doublons DOM", () => {
  const page = createProductFixture();
  const realDentifriceExamples = [
    {
      id: "8718951684225",
      slug: "dentifrice-total-active-prevention-blancheur-colgate",
      name: "Dentifrice Total Active Prévention Blancheur COLGATE"
    },
    {
      id: "8718951732148",
      slug: "dentrifrice-max-fresh-colgate",
      name: "Dentrifrice Max Fresh COLGATE"
    },
    {
      id: "8718951653924",
      slug: "dentifrice-triple-action-fraicheur-colgate",
      name: "Dentifrice Triple Action Fraîcheur COLGATE"
    },
    {
      id: "8710522417379",
      slug: "dentifrice-integral-8-nature-elements-charbon-signal",
      name: "Dentifrice Integral 8 Nature Elements Charbon SIGNAL"
    }
  ];
  const uniqueCards = [];
  const duplicateCards = [];

  for (let index = 0; index < 219; index += 1) {
    const example = realDentifriceExamples[index] ?? {
      id: String(3270190300000 + index),
      slug: `dentifrice-${index}`,
      name: `Dentifrice ${index}`
    };
    const card = createRichCard(page, {
      ...example,
      price: "2,79 €"
    });
    uniqueCards.push(card);
    if (index < 23) {
      appendReviewLink(page, card, {
        productUrl: `https://www.carrefour.fr/p/${example.slug}-${example.id}`,
        reviewCount: 100 + index
      });
    }
  }

  for (let index = 0; index < 10; index += 1) {
    const example = realDentifriceExamples[index] ?? {
      id: String(3270190300000 + index),
      slug: `dentifrice-${index}`,
      name: `Dentifrice ${index}`
    };
    const duplicate = createRichCard(page, {
      ...example,
      price: "2,79 €"
    });
    duplicateCards.push(duplicate);
    if (index < realDentifriceExamples.length) {
      duplicate.className = "large-horizontal advertising-placeholder-flagship__item by_17649_already_check";
    }
  }

  assert.equal(tools.getRawProductArticles(page.document).length, 229);
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  manager.selectAllLoaded();
  const selectedProducts = manager.getSelectedProducts();
  const diagnostic = tools.getProductDetectionDiagnostic(page.document, {
    counter: { displayed: 229, total: 229 },
    selectedProducts
  });
  const markdown = tools.exportProducts(selectedProducts);

  assert.equal(diagnostic.rawProductArticles, 229);
  assert.equal(diagnostic.validProductCards, 229);
  assert.equal(diagnostic.detectedProductCards, 219);
  assert.equal(diagnostic.uniqueProductIdentities, 219);
  assert.equal(diagnostic.selectedProducts, 219);
  assert.equal(diagnostic.exportedProducts, 219);
  assert.equal(diagnostic.rejectedCards.length, 0);
  assert.equal(diagnostic.identityCollisions.length, 10);
  assert.equal(manager.getState().selectedCount, 219);
  assert.equal(page.productList.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 219);
  assert.equal(uniqueCards.filter((card) => card.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length === 1).length, 219);
  assert.equal(duplicateCards.filter((card) => card.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length === 0).length, 10);
  assert.match(markdown, /Produits sélectionnés : 219/u);
  assert.equal((markdown.match(/^## /gmu) ?? []).length, 219);

  manager.destroy();
});

test("une fixture de 229 cartes valides avec 9 placements répétés donne 220 produits uniques", () => {
  const page = createProductFixture();
  const cards = [];
  for (let index = 0; index < 220; index += 1) {
    const id = String(3270190400000 + index);
    cards.push(createRichCard(page, {
      id,
      slug: `produit-${index}`,
      name: `Produit synthétique ${index}`,
      price: "2,79 €"
    }));
  }
  for (let index = 0; index < 9; index += 1) {
    const id = String(3270190400000 + index);
    createRichCard(page, {
      id,
      slug: `produit-${index}`,
      name: `Produit synthétique ${index}`,
      price: "2,79 €"
    });
  }

  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  manager.selectAllLoaded();
  const selectedProducts = manager.getSelectedProducts();
  const diagnostic = tools.getProductDetectionDiagnostic(page.document, {
    counter: { displayed: 229, total: 229 },
    selectedProducts
  });

  assert.equal(diagnostic.rawProductArticles, 229);
  assert.equal(diagnostic.validProductCards, 229);
  assert.equal(diagnostic.uniqueProductIdentities, 220);
  assert.equal(diagnostic.duplicateProductCards, 9);
  assert.equal(manager.getState().selectedCount, 220);
  assert.equal(page.productList.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 220);
  assert.equal(tools.exportProducts(selectedProducts).match(/^## /gmu).length, 220);
  manager.destroy();
});

test("le diagnostic liste précisément un article rejeté au lieu de l’ignorer silencieusement", () => {
  const page = createProductFixture();
  const productUrl = "https://www.carrefour.fr/p/oeufs-frais-3270190205678";
  createRichCard(page, {
    id: "3270190205678",
    slug: "oeufs-frais",
    name: "Œufs frais",
    price: "1,59 €"
  });
  const reviewOnlyArticle = page.document.createElement("article");
  reviewOnlyArticle.setAttribute("data-testid", "3270190205678");
  const reviewLink = page.document.createElement("a");
  reviewLink.setAttribute("href", `${productUrl}?anchor=pdp-customers-reviews`);
  reviewLink.textContent = "612 avis pour une note moyenne de 4.63 sur 5 (612)";
  reviewOnlyArticle.appendChild(reviewLink);
  page.productList.appendChild(reviewOnlyArticle);

  const diagnostic = tools.getProductDetectionDiagnostic(page.document, {
    counter: { displayed: 1, total: 1 }
  });
  assert.equal(diagnostic.rawProductArticles, 2);
  assert.equal(diagnostic.validProductCards, 1);
  assert.equal(diagnostic.uniqueProductIdentities, 1);
  assert.equal(diagnostic.rejectedCards.length, 1);
  assert.equal(diagnostic.rejectedCards[0].productUrl, null);
  assert.equal(diagnostic.rejectedCards[0].hasProductLink, false);
  assert.equal(diagnostic.rejectedCards[0].hasProductId, true);
  assert.match(diagnostic.rejectedCards[0].textPreview, /612 avis pour une note moyenne/iu);
  assert.ok(diagnostic.rejectedCards[0].rejectionReasons.includes("missing-main-product-link"));
  assert.ok(diagnostic.rejectedCards[0].rejectionReasons.includes("missing-product-name"));
});

test("les paramètres d’offre significatifs distinguent deux cartes ayant le même identifiant produit", () => {
  const page = createProductFixture();
  const baseUrl = "https://www.carrefour.fr/p/filets-poulet-5413458017578";
  const first = createAlternativeCard(page, { url: baseUrl, name: "Filets de poulet" });
  const second = createAlternativeCard(page, { url: `${baseUrl}?s=4383`, name: "Filets de poulet" });

  assert.equal(tools.getProductIdentity(first), "carrefour-product:5413458017578");
  assert.equal(tools.getProductIdentity(second), "carrefour-product:5413458017578?s=4383");
  assert.equal(tools.findProductCards(page.document).length, 2);
});

test("le mode de diagnostic produit est désactivé par défaut mais activable depuis la console", () => {
  tools.setProductDetectionDebug(false);
  assert.equal(tools.DEBUG_PRODUCT_DETECTION, false);
  assert.equal(tools.isProductDetectionDebugEnabled(), false);
  assert.equal(tools.setProductDetectionDebug(true), true);
  assert.equal(tools.isProductDetectionDebugEnabled(), true);
  tools.setProductDetectionDebug(false);
  assert.equal(tools.isProductDetectionDebugEnabled(), false);
});

test("normalizeProductUrl résout les relatifs, retire le hash, supprime le slash final et conserve les queries", () => {
  const normalized = "https://www.carrefour.fr/p/filets-de-poulet-5413458017578?offer=42&seller=carrefour";
  assert.equal(
    tools.normalizeProductUrl("/p/filets-de-poulet-5413458017578/?offer=42&seller=carrefour#details"),
    normalized
  );
  assert.equal(
    tools.normalizeProductUrl(`${normalized}#another-fragment`),
    normalized
  );
  assert.equal(
    tools.normalizeProductUrl("/p/filets-de-poulet-5413458017578?offer=42&utm_source=listing"),
    "https://www.carrefour.fr/p/filets-de-poulet-5413458017578?offer=42&utm_source=listing"
  );
  assert.equal(
    tools.canonicalizeCarrefourProductIdentityUrl(`${normalized}&anchor=pdp-customers-reviews#reviews`),
    normalized
  );
  assert.equal(tools.extractCarrefourProductIdFromUrl(normalized), "5413458017578");
});

test("dedupeProductsForExport utilise l’URL canonique avant tout autre identifiant", () => {
  const absoluteUrl = "https://www.carrefour.fr/p/filets-de-poulet-5413458017578";
  const products = tools.dedupeProductsForExport([
    { id: "testid:5413458017578", name: "Filets de poulet", url: absoluteUrl },
    { id: `url:${absoluteUrl}?anchor=pdp-customers-reviews`, name: "Filets de poulet", url: "/p/filets-de-poulet-5413458017578/?anchor=pdp-customers-reviews#description" }
  ]);

  assert.equal(products.length, 1);
  assert.equal(products[0].id, "testid:5413458017578");
});

test("des testids différents ne séparent pas deux produits qui ont la même URL", () => {
  const products = tools.dedupeProductsForExport([
    { id: "testid:outer-5413458017578", name: "Filets de poulet", url: "https://www.carrefour.fr/p/filets-de-poulet-5413458017578" },
    { id: "testid:inner-5413458017578", name: "Filets de poulet", url: "/p/filets-de-poulet-5413458017578" }
  ]);

  assert.equal(products.length, 1);
});

test("dedupeProductsForExport déduplique les URLs équivalentes mais conserve les URLs réellement distinctes", () => {
  const products = tools.dedupeProductsForExport([
    { id: "one", name: "Filets de poulet", url: "https://www.carrefour.fr/p/one#top" },
    { id: "two", name: "Filets de poulet", url: "/p/one/" },
    { id: "three", name: "Filets de poulet", url: "https://www.carrefour.fr/p/two" }
  ]);

  assert.equal(products.length, 2);
  assert.equal(products[0].url, "https://www.carrefour.fr/p/one#top");
  assert.equal(products[1].url, "https://www.carrefour.fr/p/two");
});

test("deux noms identiques mais deux URLs différentes restent deux produits", () => {
  const products = tools.dedupeProductsForExport([
    { id: "testid:one", name: "Filets de poulet", url: "https://www.carrefour.fr/p/one" },
    { id: "testid:two", name: "Filets de poulet", url: "https://www.carrefour.fr/p/two" }
  ]);

  assert.equal(products.length, 2);
});

test("sans URL, un même testid reste une seule identité de produit", () => {
  const products = tools.dedupeProductsForExport([
    { id: "testid:5413458017578", name: "Filets de poulet" },
    { id: "testid:5413458017578", name: "Filets de poulet" }
  ]);

  assert.equal(products.length, 1);
});

test("sans URL, deux cartes portant le même testid partagent une seule sélection", () => {
  const page = createProductFixture();
  const first = page.document.createElement("article");
  first.setAttribute("data-testid", "5413458017578");
  first.setAttribute("class", "product-card");
  appendTextElement(page.document, first, "h2", "Filets de poulet");
  const second = page.document.createElement("article");
  second.setAttribute("data-testid", "5413458017578");
  second.setAttribute("class", "product-card");
  appendTextElement(page.document, second, "h2", "Filets de poulet");
  page.productList.appendChild(first);
  page.productList.appendChild(second);

  assert.equal(tools.getProductIdentity(first), "testid:5413458017578");
  assert.equal(tools.getProductIdentity(second), "testid:5413458017578");
  assert.equal(tools.findProductCards(page.document).length, 1);
});

test("l’export ne contient jamais deux lignes URL identiques", () => {
  const url = "https://www.carrefour.fr/p/filets-de-poulet-5413458017578";
  const markdown = tools.exportProducts([
    { id: "testid:5413458017578", name: "Filets de poulet", url },
    { id: `url:${url}`, name: "Filets de poulet", url: `${url}#description` }
  ]);

  assert.match(markdown, /Produits sélectionnés : 1/u);
  assert.equal((markdown.match(/^- URL : https:\/\/www\.carrefour\.fr\/p\/filets-de-poulet-5413458017578$/gmu) ?? []).length, 1);
});

test("les cartes ajoutées dynamiquement sont équipées une seule fois", async () => {
  const page = createProductFixture();
  createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const notifications = [];
  const manager = tools.createSelectionManager({
    documentRef: page.document,
    windowRef: page.window,
    notify: (state) => notifications.push(state)
  });

  const dynamicCard = createRichCard(page, { id: "1000002", slug: "aiguillettes", name: "Aiguillettes" });
  await wait(180);

  assert.equal(tools.findProductCards(page.document).length, 2);
  assert.equal(dynamicCard.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 1);
  page.document.notifyMutation();
  await wait(20);
  assert.equal(dynamicCard.querySelectorAll(`[${tools.SELECTION_ATTRIBUTE}]`).length, 1);
  assert.equal(manager.getState().loadedCount, 2);
  assert.equal(notifications.at(-1).loadedCount, 2);
  manager.destroy();
});

test("l’identité stable survit à un rerender et la sélection reste attachée au produit", () => {
  const page = createProductFixture();
  const original = createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  const originalId = tools.getProductIdentity(original, 0);
  manager.selectAllLoaded();

  page.productList.removeChild(original);
  const rerendered = createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  manager.reconcile();

  assert.equal(tools.getProductIdentity(rerendered, 0), originalId);
  assert.equal(manager.getState().selectedCount, 1);
  const host = rerendered.querySelector(`[${tools.SELECTION_ATTRIBUTE}]`);
  assert.equal(host.shadowRoot.querySelector("button").getAttribute("aria-pressed"), "true");
  manager.destroy();
});

test("deux nœuds représentant le même produit ne créent qu’une sélection exportée", () => {
  const page = createProductFixture();
  createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });

  assert.equal(manager.getState().loadedCount, 1);
  manager.selectAllLoaded();
  assert.equal(manager.getState().selectedCount, 1);
  assert.equal(manager.getSelectedProducts().length, 1);
  manager.destroy();
});

test("la sélection manuelle, Tout sélectionner, Effacer et l’auto-sélection sont cohérents", async () => {
  const page = createProductFixture();
  const first = createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const second = createRichCard(page, { id: "1000002", slug: "aiguillettes", name: "Aiguillettes" });
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  const firstHost = first.querySelector(`[${tools.SELECTION_ATTRIBUTE}]`);
  const firstButton = firstHost.shadowRoot.querySelector("button");

  firstButton.click();
  assert.equal(manager.getState().selectedCount, 1);
  assert.equal(firstButton.getAttribute("aria-pressed"), "true");

  manager.selectAllLoaded();
  assert.equal(manager.getState().selectedCount, 2);
  manager.clear();
  assert.equal(manager.getState().selectedCount, 0);

  manager.setAutoSelect(true);
  const third = createRichCard(page, { id: "1000003", slug: "escalopes", name: "Escalopes" });
  await wait(180);
  assert.equal(manager.getState().selectedCount, 3);
  assert.equal(third.querySelector(`[${tools.SELECTION_ATTRIBUTE}]`).shadowRoot.querySelector("button").getAttribute("aria-pressed"), "true");
  manager.setAutoSelect(false);
  manager.destroy();
});

test("un changement d’URL ou de recherche efface la sélection sans mélanger les produits", () => {
  const page = createProductFixture();
  const card = createRichCard(page, { id: "1000001", slug: "filets-poulet", name: "Filets de poulet" });
  const manager = tools.createSelectionManager({ documentRef: page.document, windowRef: page.window });
  manager.selectAllLoaded();

  page.window.location.href = "https://www.carrefour.fr/s?q=boeuf&bio=true";
  page.queryInput.value = "boeuf";
  page.heading.textContent = "Affinez votre recherche : boeuf";
  page.productList.removeChild(card);
  createRichCard(page, { id: "2000001", slug: "steak-boeuf", name: "Steak de boeuf" });
  manager.reconcile();

  assert.equal(manager.getState().selectedCount, 0);
  assert.equal(manager.getState().loadedCount, 1);
  manager.destroy();
});

test("extractProductData récupère les champs réellement présents sans inventer les champs absents", () => {
  const page = createProductFixture();
  const card = createRichCard(page, {
    id: "1000001",
    slug: "filets-poulet",
    name: "Filets de poulet",
    brand: "Carrefour",
    quantity: "500 g",
    price: "6 ,49 €",
    pricePerUnit: "12,98 € / KG",
    previousPrice: "7,49 €",
    promotion: "-15 %",
    nutriScore: "A",
    labels: ["Bio"],
    availability: "Disponible"
  });
  const data = tools.extractProductData(card);

  assert.equal(data.id, "carrefour-product:1000001");
  assert.equal(data.name, "Filets de poulet");
  assert.equal(data.brand, "Carrefour");
  assert.equal(data.quantity, "500 g");
  assert.equal(data.price, "6,49 €");
  assert.equal(data.pricePerUnit, "12,98 € / KG");
  assert.equal(data.previousPrice, "7,49 €");
  assert.equal(data.promotion, "-15 %");
  assert.equal(data.nutriScore, "A");
  assert.ok(data.labels.includes("Bio"));
  assert.equal(data.availability, "Disponible");
  assert.equal(data.url, "https://www.carrefour.fr/p/filets-poulet-1000001");
  assert.equal("manufacturer" in data, false);
});

test("exportProducts conserve l’ordre DOM, les accents, les euros et omet les champs absents", () => {
  const markdown = tools.exportProducts([
    { id: "a", name: "Émincés de poulet", price: "2,05 €", url: "https://www.carrefour.fr/p/a", visibleText: "Émincés de poulet 2,05 €" },
    { id: "b", name: "Œufs fermiers", quantity: "6 œufs", labels: ["Bio"], url: "https://www.carrefour.fr/p/b", visibleText: "Œufs fermiers" },
    { id: "a", name: "Doublon", url: "https://www.carrefour.fr/p/a" }
  ], { query: "poulet", url: "https://www.carrefour.fr/s?q=poulet" });

  assert.match(markdown, /Recherche : poulet/iu);
  assert.match(markdown, /Produits sélectionnés : 2/iu);
  assert.ok(markdown.indexOf("Émincés de poulet") < markdown.indexOf("Œufs fermiers"));
  assert.match(markdown, /Prix : 2,05 €/u);
  assert.match(markdown, /Contenance : 6 œufs/u);
  assert.doesNotMatch(markdown, /Nutri-Score : null/iu);
  assert.doesNotMatch(markdown, /Promotion : undefined/iu);
});

test("l’export gère 500 produits sans doublons ni troncature silencieuse", () => {
  const products = Array.from({ length: 500 }, (_, index) => ({
    id: `product-${index}`,
    name: `Produit ${index}`,
    url: `https://www.carrefour.fr/p/product-${index}`
  }));
  const markdown = tools.exportProducts(products, { query: "test" });

  assert.match(markdown, /Produits sélectionnés : 500/u);
  assert.match(markdown, /## 500\. Produit 499/u);
  assert.equal((markdown.match(/^## /gmu) ?? []).length, 500);
});

test("copyTextToClipboard privilégie navigator.clipboard puis utilise un fallback temporaire", async () => {
  const page = createProductFixture();
  const writes = [];
  const clipboard = { writeText: async (text) => writes.push(text) };
  const success = await tools.copyTextToClipboard("texte €", { documentRef: page.document, navigatorRef: { clipboard } });
  assert.equal(success.method, "navigator.clipboard");
  assert.deepEqual(writes, ["texte €"]);

  let fallbackText = "";
  page.document.execCommand = (command) => {
    assert.equal(command, "copy");
    fallbackText = page.document.querySelector("textarea")?.value ?? "";
    return true;
  };
  const fallback = await tools.copyTextToClipboard("fallback", { documentRef: page.document, navigatorRef: { clipboard: { writeText: async () => { throw new Error("denied"); } } } });
  assert.equal(fallback.method, "execCommand");
  assert.equal(fallbackText, "fallback");
  assert.equal(page.document.querySelector("textarea"), null);
});

test("copyTextToClipboard renvoie une erreur explicite si les deux mécanismes échouent", async () => {
  const page = createProductFixture();
  await assert.rejects(
    tools.copyTextToClipboard("texte", {
      documentRef: page.document,
      navigatorRef: { clipboard: { writeText: async () => { throw new Error("denied"); } } }
    }),
    (error) => error.code === "CLIPBOARD_ERROR" && /presse-papiers/iu.test(error.message)
  );
});
