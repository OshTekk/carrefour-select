(function attachCarrefourProductTools(root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.CarrefourSelectProductTools = api;
  }
})(typeof self !== "undefined" ? self : this, function createCarrefourProductTools() {
  "use strict";

  const PREFIX = "[Carrefour Select]";
  const DEFAULT_CARREFOUR_URL = "https://www.carrefour.fr/";
  const SELECTION_ATTRIBUTE = "data-carrefour-select-selection";
  const DEBUG_PRODUCT_DETECTION = false;
  let productDetectionDebugEnabled = DEBUG_PRODUCT_DETECTION;
  const PRODUCT_HREF_PATTERN = /\/p(?:\/|$)/iu;
  const PRODUCT_CONTAINER_SELECTORS = Object.freeze([
    "#data-plp_produits",
    "[data-plp_produits]",
    "[role='region'][aria-label*='liste produit' i]",
    "[class*='product-list-grid' i]"
  ]);
  const CARD_SELECTORS = Object.freeze([
    "article[data-testid]",
    "article[class*='product-list-card' i]",
    "article[class*='product-card' i]",
    "[class*='product-list-card' i]",
    "[class*='product-card' i]"
  ]);
  const CARD_NAME_SELECTORS = Object.freeze([
    "[itemprop='name']",
    "[data-testid*='title' i]",
    "[data-testid*='name' i]",
    "[class*='product-card-title' i]",
    "[class*='product-title' i]",
    "h1",
    "h2",
    "h3",
    "h4"
  ]);
  const CARD_BRAND_SELECTORS = Object.freeze([
    "[itemprop='brand']",
    "[data-testid*='brand' i]",
    "[class*='product-brand' i]",
    "[class*='brand' i]",
    "a[href] span[class*='bold' i]"
  ]);
  const PRICE_SELECTORS = Object.freeze([
    "[itemprop='price']",
    "[data-testid='product-price__amount--main']",
    "[class*='product-price__amount--main' i]",
    "[data-testid*='price' i]",
    "[class*='price__amount' i]"
  ]);
  const PRICE_PER_UNIT_SELECTORS = Object.freeze([
    "[itemprop='priceSpecification']",
    "[data-testid*='per-unit' i]",
    "[class*='per-unit' i]",
    "[class*='unit-price' i]",
    "[class*='price-per' i]"
  ]);
  const QUANTITY_SELECTORS = Object.freeze([
    "[itemprop='size']",
    "[data-testid*='quantity' i]",
    "[data-testid*='size' i]",
    "[class*='quantity' i]",
    "[class*='weight' i]",
    "[class*='format' i]",
    "[aria-label]",
    "[title]",
    "[class*='meta' i] [aria-label]",
    "[class*='meta' i] [title]"
  ]);
  const PROMOTION_SELECTORS = Object.freeze([
    "[data-testid*='promotion' i]",
    "[data-testid*='promo' i]",
    "[class*='sticker-promo__text' i]",
    "[class*='promotion' i] [class*='text' i]",
    "[class*='promo' i] [class*='text' i]"
  ]);
  const PREVIOUS_PRICE_SELECTORS = Object.freeze([
    "[data-testid*='old-price' i]",
    "[data-testid*='previous-price' i]",
    "[class*='old-price' i]",
    "[class*='previous-price' i]",
    "[class*='crossed' i]"
  ]);
  const NUTRISCORE_SELECTORS = Object.freeze([
    "[aria-label*='nutri' i]",
    "[alt*='nutri' i]",
    "[data-testid*='nutri' i]",
    "[class*='nutri' i]"
  ]);
  const AVAILABILITY_SELECTORS = Object.freeze([
    "[data-testid*='availability' i]",
    "[data-testid*='freshness' i]",
    "[data-testid*='stock' i]",
    "[class*='availability' i]",
    "[class*='freshness' i]",
    "[class*='stock' i]"
  ]);
  const UNIT_PATTERN = /\b\d+(?:[.,]\d+)?\s?(?:kg|g|mg|l|cl|ml|dl|unite(?:s)?|piece(?:s)?|tranche(?:s)?)\b/iu;
  const PROMOTION_PATTERN = /%|promo|remise|reduction|mardi\s+pass|vu\s+en\s+catalogue|offre|lot/iu;
  const LABEL_PATTERN = /\bbio\b|label\s+rouge|origine\s+(?:france|francaise)|volaille\s+francaise|igp|aop|aoc|commerce\s+equitable/iu;
  const AVAILABILITY_PATTERN = /\b(?:frais|disponible|indisponible|en\s+stock|rupture|livraison|retrait)\b(?:[^.!?]{0,60})/iu;

  function setProductDetectionDebug(enabled) {
    productDetectionDebugEnabled = Boolean(enabled);
    return productDetectionDebugEnabled;
  }

  function isProductDetectionDebugEnabled() {
    return productDetectionDebugEnabled;
  }

  function normalizeText(value) {
    return String(value ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/gu, "")
      .replace(/[\u200B-\u200D\uFEFF]/gu, "")
      .replace(/\s+/gu, " ")
      .trim()
      .toLocaleLowerCase("fr-FR");
  }

  function cleanText(value) {
    return String(value ?? "")
      .replace(/[\u00A0\u202F]/gu, " ")
      .replace(/[\u200B-\u200D\uFEFF]/gu, "")
      .replace(/\s+/gu, " ")
      .trim();
  }

  function getAttribute(element, name) {
    return typeof element?.getAttribute === "function" ? element.getAttribute(name) : null;
  }

  function getElementText(element) {
    if (!element) {
      return "";
    }

    const innerText = typeof element.innerText === "string" ? element.innerText : "";
    return innerText || String(element.textContent ?? "");
  }

  function queryAll(root, selector) {
    if (!root || typeof root.querySelectorAll !== "function") {
      return [];
    }
    return Array.from(root.querySelectorAll(selector));
  }

  function queryOne(root, selector) {
    if (!root || typeof root.querySelector !== "function") {
      return null;
    }
    return root.querySelector(selector);
  }

  function isVisibleElement(element) {
    if (!element || element.nodeType !== 1) {
      return false;
    }

    if (element.hidden === true || getAttribute(element, "hidden") !== null || normalizeText(getAttribute(element, "aria-hidden")) === "true") {
      return false;
    }

    const view = element.ownerDocument?.defaultView;
    if (view && typeof view.getComputedStyle === "function") {
      const style = view.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") {
        return false;
      }
    }

    return typeof element.getClientRects !== "function" || element.getClientRects().length > 0;
  }

  function isConnected(element) {
    return element?.isConnected !== false;
  }

  function addUnique(target, value) {
    if (value && !target.includes(value)) {
      target.push(value);
    }
  }

  function addUniqueAll(target, values) {
    for (const value of values) {
      addUnique(target, value);
    }
  }

  function resolveUrlBase(baseUrl = DEFAULT_CARREFOUR_URL) {
    try {
      return `${new URL(String(baseUrl || DEFAULT_CARREFOUR_URL), DEFAULT_CARREFOUR_URL).origin}/`;
    } catch {
      return DEFAULT_CARREFOUR_URL;
    }
  }

  /** Normalizes a navigation URL without discarding meaningful query parameters. */
  function normalizeNavigationUrl(rawUrl, baseUrl = DEFAULT_CARREFOUR_URL) {
    const value = cleanText(rawUrl);
    if (!value || value.startsWith("#")) {
      return null;
    }

    try {
      const url = new URL(value, resolveUrlBase(baseUrl));
      url.hash = "";
      if (url.pathname.length > 1) {
        url.pathname = url.pathname.replace(/\/+$/u, "");
      }
      return url.href;
    } catch {
      return null;
    }
  }

  /**
   * Backward-compatible product URL normalizer. Product identity uses the
   * stricter canonicalizeCarrefourProductIdentityUrl() below.
   */
  function normalizeProductUrl(rawUrl, baseUrl = DEFAULT_CARREFOUR_URL) {
    return normalizeNavigationUrl(rawUrl, baseUrl);
  }

  function isCarrefourHostname(hostname) {
    return /(?:^|\.)carrefour\.fr$/iu.test(String(hostname ?? ""));
  }

  function isProductHref(href, baseUrl = DEFAULT_CARREFOUR_URL) {
    const normalized = normalizeNavigationUrl(href, baseUrl);
    if (!normalized) {
      return false;
    }

    try {
      const url = new URL(normalized);
      return isCarrefourHostname(url.hostname) && PRODUCT_HREF_PATTERN.test(url.pathname);
    } catch {
      return false;
    }
  }

  function isReviewNavigationLink(rawUrl, baseUrl = DEFAULT_CARREFOUR_URL) {
    const normalized = normalizeNavigationUrl(rawUrl, baseUrl);
    if (!normalized || !isProductHref(normalized, baseUrl)) {
      return false;
    }

    try {
      const url = new URL(normalized);
      return [...url.searchParams.entries()].some(([key, value]) => (
        normalizeText(key) === "anchor" && normalizeText(value) === "pdp-customers-reviews"
      ));
    } catch {
      return false;
    }
  }

  /**
   * Removes only the known Carrefour review-navigation anchor from product
   * identity. Offer, seller and variant parameters remain untouched.
   */
  function canonicalizeCarrefourProductIdentityUrl(rawUrl, baseUrl = DEFAULT_CARREFOUR_URL) {
    const normalized = normalizeNavigationUrl(rawUrl, baseUrl);
    if (!normalized || !isProductHref(normalized, baseUrl)) {
      return null;
    }

    try {
      const url = new URL(normalized);
      const keptParameters = [...url.searchParams.entries()].filter(([key, value]) => (
        !(normalizeText(key) === "anchor" && normalizeText(value) === "pdp-customers-reviews")
      ));
      url.search = "";
      for (const [key, value] of keptParameters) {
        url.searchParams.append(key, value);
      }
      return normalizeNavigationUrl(url.href, baseUrl);
    } catch {
      return null;
    }
  }

  function extractCarrefourProductIdFromUrl(rawUrl, baseUrl = DEFAULT_CARREFOUR_URL) {
    const canonicalUrl = canonicalizeCarrefourProductIdentityUrl(rawUrl, baseUrl);
    if (!canonicalUrl) {
      return null;
    }

    try {
      const pathname = new URL(canonicalUrl).pathname;
      return /^\/p\/[^/]+-(\d{6,14})$/u.exec(pathname)?.[1] ?? null;
    } catch {
      return null;
    }
  }

  function getBaseUrl(element) {
    return resolveUrlBase(element?.ownerDocument?.defaultView?.location?.href ?? DEFAULT_CARREFOUR_URL);
  }

  function findProductLink(card) {
    const baseUrl = getBaseUrl(card);
    const candidates = [];
    if (card?.tagName?.toLowerCase() === "a") {
      candidates.push(card);
    }
    candidates.push(...queryAll(card, "a[href]"));
    return candidates.find((link) => {
      const href = getAttribute(link, "href");
      return isProductHref(href, baseUrl) && !isReviewNavigationLink(href, baseUrl);
    }) ?? null;
  }

  function hasRootProductClass(element) {
    const className = typeof element?.className === "string" ? element.className : "";
    return className.split(/\s+/u).some((token) => /^(?:product-list-card|product-card)(?:-[a-z0-9]+)*$/iu.test(token));
  }

  function hasPurchaseControl(element) {
    return queryAll(element, "button").some((button) => {
      const accessibleName = `${getAttribute(button, "aria-label") ?? ""} ${getElementText(button)}`;
      return /acheter|ajouter.+panier|ajouter.+produit|panier/iu.test(accessibleName);
    });
  }

  function hasProductCardAncestor(element) {
    let ancestor = element?.parentElement ?? null;
    while (ancestor) {
      if (ancestor.tagName?.toLowerCase() === "article" || hasRootProductClass(ancestor) || getStableProductIdentifier(ancestor)) {
        return true;
      }
      ancestor = ancestor.parentElement ?? null;
    }
    return false;
  }

  /**
   * Computes the same structural signals used by isValidProductCard().
   * Keeping the explanation next to the predicate makes the diagnostic useful
   * without introducing a second, subtly different validation algorithm.
   */
  function getProductCardSignals(element) {
    if (!element || element.nodeType !== 1) {
      return {
        valid: false,
        tagName: "",
        isArticle: false,
        hasRootProductClass: false,
        stableIdentifier: null,
        productUrl: null,
        hasMainProductLink: false,
        productName: "",
        price: "",
        hasPurchaseControl: false,
        hasProductCardAncestor: false,
        rejectionReasons: ["not-an-element"]
      };
    }

    const tagName = element.tagName?.toLowerCase();
    const isArticle = tagName === "article";
    const hasProductClass = hasRootProductClass(element);
    const stableIdentifier = getStableProductIdentifier(element);
    const hasStableIdentifier = Boolean(stableIdentifier);
    const productUrl = getProductUrl(element);
    const hasMainProductLink = Boolean(findProductLink(element));
    const productName = extractProductName(element);
    const price = extractPrice(element);
    const hasProductName = Boolean(productName);
    const hasPurchase = hasPurchaseControl(element);
    const hasContainerSignal = isArticle || hasProductClass || hasStableIdentifier;
    const hasAncestor = !isArticle && hasProductCardAncestor(element);
    const rejectionReasons = [];

    if (tagName === "a" || tagName === "button") {
      rejectionReasons.push("interactive-element-is-not-a-card-container");
    }

    if (!hasContainerSignal) {
      rejectionReasons.push("missing-card-container-signal");
    }

    if (hasAncestor) {
      rejectionReasons.push("nested-inside-product-card");
    }

    let valid = false;
    if (isArticle) {
      valid = (hasMainProductLink && hasProductName)
        || (hasStableIdentifier && (hasProductName || Boolean(price) || hasPurchase || hasMainProductLink))
        || (hasProductName && (Boolean(price) || hasPurchase));
    } else if (hasContainerSignal && !hasAncestor && tagName !== "a" && tagName !== "button") {
      valid = hasStableIdentifier || (hasProductClass && hasMainProductLink && hasProductName);
    }

    if (!valid) {
      if (!hasMainProductLink) {
        rejectionReasons.push("missing-main-product-link");
      }
      if (!hasProductName) {
        rejectionReasons.push("missing-product-name");
      }
      if (!price) {
        rejectionReasons.push("missing-price");
      }
      if (!hasPurchase) {
        rejectionReasons.push("missing-buy-control");
      }
      if (!hasStableIdentifier) {
        rejectionReasons.push("missing-stable-product-id");
      }
      if (!isArticle && !hasProductClass) {
        rejectionReasons.push("missing-root-product-class");
      }
      if (isArticle) {
        rejectionReasons.push("missing-coherent-product-signals");
      }
    }

    return {
      valid,
      tagName,
      isArticle,
      hasRootProductClass: hasProductClass,
      stableIdentifier,
      productUrl,
      hasMainProductLink,
      productName,
      price,
      hasPurchaseControl: hasPurchase,
      hasProductCardAncestor: hasAncestor,
      rejectionReasons: [...new Set(rejectionReasons)]
    };
  }

  /**
   * Validates a card container using several coherent signals. In particular,
   * BEM descendants such as the rating block are not card containers even
   * when their class name contains "product-list-card".
   */
  function isValidProductCard(element) {
    return getProductCardSignals(element).valid;
  }

  function isLikelyProductCard(card) {
    return isValidProductCard(card);
  }

  function cardFromProductLink(link) {
    let ancestor = link?.parentElement ?? null;
    while (ancestor) {
      if (isValidProductCard(ancestor)) {
        return ancestor;
      }
      ancestor = ancestor.parentElement ?? null;
    }
    return null;
  }

  function collectCardsFromRoot(root) {
    const cards = [];
    if (!root) {
      return cards;
    }

    if (root.nodeType === 1 && isLikelyProductCard(root)) {
      cards.push(root);
    }

    for (const selector of CARD_SELECTORS) {
      addUniqueAll(cards, queryAll(root, selector).filter(isLikelyProductCard));
    }

    const productLinks = [];
    if (root.nodeType === 1 && root.tagName?.toLowerCase() === "a" && isProductHref(getAttribute(root, "href"), getBaseUrl(root))) {
      productLinks.push(root);
    }
    addUniqueAll(productLinks, queryAll(root, "a[href]").filter((link) => isProductHref(getAttribute(link, "href"), getBaseUrl(link))));
    for (const link of productLinks) {
      const card = cardFromProductLink(link);
      if (isLikelyProductCard(card)) {
        addUnique(cards, card);
      }
    }

    return cards;
  }

  function compareDocumentOrder(left, right) {
    if (left === right) {
      return 0;
    }

    if (typeof left.compareDocumentPosition === "function") {
      const position = left.compareDocumentPosition(right);
      if (position & 4) {
        return -1;
      }
      if (position & 2) {
        return 1;
      }
    }

    return 0;
  }

  /** Finds unique visible product-card containers in page/DOM order. */
  function findProductCards(documentRef) {
    if (!documentRef) {
      return [];
    }

    const cards = [];
    const containers = [];
    for (const selector of PRODUCT_CONTAINER_SELECTORS) {
      addUniqueAll(containers, queryAll(documentRef, selector));
    }

    for (const container of containers) {
      addUniqueAll(cards, collectCardsFromRoot(container));
    }

    if (!cards.length) {
      addUniqueAll(cards, collectCardsFromRoot(documentRef));
    }

    const visibleCards = cards
      .filter((card) => isVisibleElement(card) && isConnected(card))
      .sort(compareDocumentOrder);

    return dedupeCardsByIdentity(visibleCards);
  }

  function valueFromAttribute(element) {
    if (!element) {
      return "";
    }

    for (const attribute of ["content", "aria-label", "title", "alt", "value"]) {
      const value = cleanText(getAttribute(element, attribute));
      if (value) {
        return value;
      }
    }

    return cleanText(getElementText(element));
  }

  function firstUsefulValue(card, selectors, predicate = () => true) {
    for (const selector of selectors) {
      for (const element of queryAll(card, selector)) {
        if (!isVisibleElement(element)) {
          continue;
        }
        const value = valueFromAttribute(element);
        if (value && predicate(value, element)) {
          return value;
        }
      }
    }
    return "";
  }

  function extractProductName(card) {
    const namedValue = firstUsefulValue(card, CARD_NAME_SELECTORS);
    if (namedValue) {
      return namedValue;
    }

    const link = findProductLink(card);
    return cleanText(getElementText(link));
  }

  function extractBrand(card) {
    return firstUsefulValue(card, CARD_BRAND_SELECTORS, (value, element) => {
      const normalized = normalizeText(value);
      const name = normalizeText(extractProductName(card));
      return normalized && normalized !== name && value.length <= 80 && !/acheter|avis|prix/iu.test(normalized) && element !== findProductLink(card);
    });
  }

  function normalizePrice(value) {
    return cleanText(value).replace(/\s+,/gu, ",");
  }

  function extractPrice(card) {
    return normalizePrice(firstUsefulValue(card, PRICE_SELECTORS, (value) => /\d/gu.test(value)));
  }

  function extractPricePerUnit(card) {
    return normalizePrice(firstUsefulValue(card, PRICE_PER_UNIT_SELECTORS, (value) => /\d/gu.test(value) && /€|kg|litre|l\b|unite/iu.test(value)));
  }

  function extractQuantity(card, visibleText) {
    const explicit = firstUsefulValue(card, QUANTITY_SELECTORS, (value) => UNIT_PATTERN.test(value));
    if (explicit) {
      return explicit.match(UNIT_PATTERN)?.[0] ?? explicit;
    }

    return visibleText.match(UNIT_PATTERN)?.[0] ?? "";
  }

  function removePromotionPrefix(value) {
    return cleanText(value)
      .replace(/^ouvrir\s+description\s+de\s+la\s+promotion\s*/iu, "")
      .replace(/^promotion\s*[:\-]?\s*/iu, "");
  }

  function extractPromotion(card, visibleText) {
    const explicit = firstUsefulValue(card, PROMOTION_SELECTORS, (value) => PROMOTION_PATTERN.test(value));
    if (explicit) {
      return removePromotionPrefix(explicit);
    }

    const match = visibleText.match(/(?:-\s?\d+\s?%[^.]*|\d+\s?%\s?(?:de\s+remise|remise)[^.]*|mardi\s+pass[^.]*|vu\s+en\s+catalogue)/iu);
    return cleanText(match?.[0] ?? "");
  }

  function extractPreviousPrice(card) {
    return normalizePrice(firstUsefulValue(card, PREVIOUS_PRICE_SELECTORS, (value) => /\d/gu.test(value)));
  }

  function extractNutriScore(card) {
    const source = firstUsefulValue(card, NUTRISCORE_SELECTORS, (value) => /nutri|[a-e]/iu.test(value));
    const match = source.match(/nutri(?:\s|-)?score\s*:?\s*([a-e])\b/iu);
    if (match) {
      return match[1].toUpperCase();
    }

    return source.match(/\b([a-e])\b/iu)?.[1]?.toUpperCase() ?? "";
  }

  function extractAvailability(card, visibleText) {
    const explicit = firstUsefulValue(card, AVAILABILITY_SELECTORS, (value) => !/acheter|prix/iu.test(value));
    if (explicit) {
      return explicit;
    }

    return cleanText(visibleText.match(AVAILABILITY_PATTERN)?.[0] ?? "");
  }

  function isUsefulLabel(value, promotion, availability) {
    const normalized = normalizeText(value);
    if (!normalized || value.length > 90) {
      return false;
    }
    if (/ouvrir\s+description|nutri|acheter|avis|prix|\d+\s?€|\d+\s?(?:kg|g|ml|l)\b/iu.test(normalized)) {
      return false;
    }
    if (normalizeText(value) === normalizeText(promotion) || normalizeText(value) === normalizeText(availability)) {
      return false;
    }
    return LABEL_PATTERN.test(value) || PROMOTION_PATTERN.test(value) || /catalogue|mardi\s+pass|sponsorise|nouveaute/iu.test(value);
  }

  function extractLabels(card, visibleText, promotion, availability) {
    const labels = [];
    const selectors = [
      "[data-testid*='label' i]",
      "[data-testid*='badge' i]",
      "[class*='sticker' i]",
      "[class*='badge' i]",
      "[class*='tag' i]",
      "[class*='label' i]",
      "[class*='highlightlabel' i]"
    ];

    for (const selector of selectors) {
      for (const element of queryAll(card, selector)) {
        if (!isVisibleElement(element)) {
          continue;
        }
        const value = cleanText(getElementText(element) || getAttribute(element, "aria-label") || getAttribute(element, "title"));
        if (isUsefulLabel(value, promotion, availability)) {
          addUnique(labels, value);
        }
      }
    }

    const textualMatches = visibleText.match(/\b(?:bio|label\s+rouge|origine\s+(?:france|francaise)|volaille\s+francaise|igp|aop|aoc|commerce\s+equitable)\b[^.]*?/giu) ?? [];
    for (const value of textualMatches) {
      if (isUsefulLabel(value, promotion, availability)) {
        addUnique(labels, cleanText(value));
      }
    }

    return labels;
  }

  function getStableProductTestId(card) {
    const testId = cleanText(getAttribute(card, "data-testid"));
    const looksLikeProductTestId = /(?:^|[-_:])product(?:[-_:](?:card|item|tile|\d+)|$)/iu.test(testId);
    if (testId && (/^\d{6,14}$/u.test(testId) || looksLikeProductTestId)) {
      return normalizeText(testId);
    }
    return null;
  }

  function getStableProductIdentifier(card) {
    const explicitAttributes = [
      "data-product-id",
      "data-productid",
      "data-sku",
      "data-ean",
      "data-gtin",
      "data-catalog-id"
    ];
    for (const attribute of explicitAttributes) {
      const value = cleanText(getAttribute(card, attribute));
      if (value) {
        return `${attribute}:${normalizeText(value)}`;
      }
    }

    const testId = getStableProductTestId(card);
    if (testId) {
      return `testid:${testId}`;
    }

    return null;
  }

  function createFallbackIdentity(card, index) {
    const visibleText = cleanText(getElementText(card));
    const fallbackFields = [
      extractProductName(card),
      extractBrand(card),
      extractQuantity(card, visibleText),
      extractPrice(card),
      extractPreviousPrice(card),
      extractPricePerUnit(card),
      extractPromotion(card, visibleText)
    ].map(normalizeText).filter(Boolean);

    if (fallbackFields.length > 0) {
      return `content:${fallbackFields.join("|")}`;
    }

    const fallbackText = normalizeText(visibleText);
    return fallbackText ? `text:${fallbackText}` : `position:${index}`;
  }

  function getProductIdentity(card, index = 0) {
    const productUrl = getProductUrl(card);
    const canonicalUrl = canonicalizeCarrefourProductIdentityUrl(productUrl);
    if (canonicalUrl) {
      const productId = extractCarrefourProductIdFromUrl(canonicalUrl);
      if (productId) {
        return `carrefour-product:${productId}${getProductIdentityQuerySuffix(canonicalUrl)}`;
      }
      return `url:${canonicalUrl}`;
    }

    const stableIdentifier = getStableProductIdentifier(card);
    if (stableIdentifier) {
      return stableIdentifier;
    }

    return createFallbackIdentity(card, index);
  }

  /** Keeps one representative DOM container for each logical product identity. */
  function dedupeCardsByIdentity(cards) {
    const cardsByIdentity = new Map();
    for (const [index, card] of cards.entries()) {
      const identity = getProductIdentity(card, index);
      if (!cardsByIdentity.has(identity)) {
        cardsByIdentity.set(identity, card);
      }
    }

    return [...cardsByIdentity.values()].sort(compareDocumentOrder);
  }

  function getProductUrl(card) {
    const link = findProductLink(card);
    const baseUrl = getBaseUrl(card);
    const normalized = normalizeNavigationUrl(getAttribute(link, "href"), baseUrl);
    return normalized && isProductHref(normalized, baseUrl) ? normalized : null;
  }

  /**
   * Keeps meaningful product URL parameters in an identity. Only the known
   * review-navigation anchor is removed earlier; offer/seller/variant query
   * parameters must not be collapsed into the base product by accident.
   */
  function getProductIdentityQuerySuffix(canonicalUrl) {
    try {
      return new URL(canonicalUrl).search;
    } catch {
      return "";
    }
  }

  /** Returns the diagnostic fields for one raw article/card candidate. */
  function getProductCardDiagnostic(element, index = 0) {
    const signals = getProductCardSignals(element);
    const testId = cleanText(getAttribute(element, "data-testid"));
    const hasProductId = Boolean(
      signals.stableIdentifier || extractCarrefourProductIdFromUrl(signals.productUrl)
    );

    return {
      index,
      valid: signals.valid,
      testId: testId || null,
      productUrl: signals.productUrl,
      textPreview: cleanText(getElementText(element)).slice(0, 240),
      hasProductLink: signals.hasMainProductLink,
      hasPrice: Boolean(signals.price),
      hasBuyControl: signals.hasPurchaseControl,
      hasProductId,
      tagName: signals.tagName,
      className: typeof element?.className === "string" ? element.className : "",
      productName: signals.productName,
      stableIdentifier: signals.stableIdentifier,
      rejectionReasons: signals.rejectionReasons
    };
  }

  /** Extracts only data already present in one visible result card. */
  function extractProductData(card, index = 0) {
    if (!isValidProductCard(card)) {
      return null;
    }

    const visibleText = cleanText(getElementText(card));
    const promotion = extractPromotion(card, visibleText);
    const availability = extractAvailability(card, visibleText);
    const labels = extractLabels(card, visibleText, promotion, availability);
    const data = {
      id: getProductIdentity(card, index)
    };

    const fields = {
      name: extractProductName(card),
      brand: extractBrand(card),
      price: extractPrice(card),
      previousPrice: extractPreviousPrice(card),
      pricePerUnit: extractPricePerUnit(card),
      quantity: extractQuantity(card, visibleText),
      promotion,
      nutriScore: extractNutriScore(card),
      labels,
      availability,
      url: getProductUrl(card),
      visibleText
    };

    for (const [key, value] of Object.entries(fields)) {
      if (Array.isArray(value) ? value.length > 0 : Boolean(value)) {
        data[key] = value;
      }
    }

    return data;
  }

  function getSearchQuery(documentRef, windowRef) {
    const input = queryOne(documentRef, "input[name='q'], input[type='search']");
    const inputValue = cleanText(input?.value ?? "");
    if (inputValue) {
      return inputValue;
    }

    try {
      return cleanText(new URL(windowRef?.location?.href ?? "", "https://www.carrefour.fr/").searchParams.get("q"));
    } catch {
      return "";
    }
  }

  function getPageContext(documentRef, windowRef) {
    return {
      url: String(windowRef?.location?.href ?? documentRef?.location?.href ?? ""),
      query: getSearchQuery(documentRef, windowRef)
    };
  }

  function getProductExportUrl(product) {
    const normalizedUrl = normalizeNavigationUrl(product?.url);
    if (normalizedUrl && isProductHref(normalizedUrl)) {
      return normalizedUrl;
    }

    const id = cleanText(product?.id);
    const urlFromId = /^url:(.+)$/iu.exec(id)?.[1];
    const normalizedIdUrl = normalizeNavigationUrl(urlFromId);
    return normalizedIdUrl && isProductHref(normalizedIdUrl) ? normalizedIdUrl : null;
  }

  function getProductExportIdentity(product, index) {
    const productUrl = getProductExportUrl(product);
    if (productUrl) {
      const canonicalUrl = canonicalizeCarrefourProductIdentityUrl(productUrl);
      const productId = extractCarrefourProductIdFromUrl(canonicalUrl);
      return productId
        ? `carrefour-product:${productId}${getProductIdentityQuerySuffix(canonicalUrl)}`
        : `url:${canonicalUrl}`;
    }

    const id = cleanText(product?.id);
    if (id) {
      return `id:${normalizeText(id)}`;
    }

    const fallbackFields = [
      product?.name,
      product?.brand,
      product?.quantity,
      product?.price,
      product?.previousPrice,
      product?.pricePerUnit,
      product?.promotion,
      product?.nutriScore,
      Array.isArray(product?.labels) ? product.labels.join(",") : product?.labels
    ].map(normalizeText).filter(Boolean);

    return fallbackFields.length > 0
      ? `content:${fallbackFields.join("|")}`
      : `position:${index}`;
  }

  /** Final export guard: URLs/Carrefour product IDs take precedence over card IDs. */
  function dedupeProductsForExport(products) {
    const seen = new Set();
    const result = [];
    for (const [index, product] of (products ?? []).entries()) {
      if (!product) {
        continue;
      }
      const identity = getProductExportIdentity(product, index);
      if (seen.has(identity)) {
        continue;
      }
      seen.add(identity);
      result.push(product);
    }
    return result;
  }

  function findProductGrid(documentRef) {
    for (const selector of [
      "#data-plp_produits",
      "[data-plp_produits]",
      "[role='region'][aria-label*='liste produit' i]",
      "[class*='product-list-grid' i]"
    ]) {
      const grid = queryOne(documentRef, selector);
      if (grid) {
        return grid;
      }
    }
    return null;
  }

  function isOutermostArticle(article, scope) {
    let ancestor = article?.parentElement ?? null;
    while (ancestor && ancestor !== scope) {
      if (ancestor.tagName?.toLowerCase() === "article") {
        return false;
      }
      ancestor = ancestor.parentElement ?? null;
    }
    return true;
  }

  /**
   * Counts the raw Carrefour article candidates before card validation or
   * identity de-duplication. The explicit PLP grid is intentional: broad
   * article counts elsewhere on the page include unrelated UI components.
   */
  function getRawProductArticles(documentRef) {
    const grid = findProductGrid(documentRef);
    const scope = grid ?? documentRef;
    return queryAll(scope, "article").filter((article) => isOutermostArticle(article, scope));
  }

  function createIdentityGroups(cards) {
    const groups = new Map();
    for (const [index, card] of cards.entries()) {
      const identity = getProductIdentity(card, index);
      const group = groups.get(identity) ?? [];
      group.push({ card, index });
      groups.set(identity, group);
    }
    return groups;
  }

  /**
   * Produces a complete raw → valid → unique → selected → exported report.
   * The function is side-effect free; content-script.js decides when to log it.
   */
  function getProductDetectionDiagnostic(documentRef, options = {}) {
    const rawArticles = getRawProductArticles(documentRef);
    const validCards = rawArticles.filter(isValidProductCard);
    const identityGroups = createIdentityGroups(validCards);
    const detectedCards = findProductCards(documentRef);
    const selectedProducts = Array.isArray(options.selectedProducts) ? options.selectedProducts : null;
    const exportedProducts = selectedProducts ? dedupeProductsForExport(selectedProducts) : null;
    const counter = options.counter && typeof options.counter === "object" ? options.counter : {};
    const counterDisplayed = Number.isSafeInteger(counter.displayed) ? counter.displayed : null;
    const counterTotal = Number.isSafeInteger(counter.total) ? counter.total : null;
    const expectedCount = counterTotal ?? counterDisplayed;
    const uniqueProductIdentities = identityGroups.size;

    const rejectedCards = rawArticles
      .map((card, index) => getProductCardDiagnostic(card, index + 1))
      .filter((diagnostic) => !diagnostic.valid);

    const identityCollisions = [...identityGroups.entries()]
      .filter(([, entries]) => entries.length > 1)
      .map(([identity, entries]) => ({
        identity,
        cards: entries.map(({ card, index }) => getProductCardDiagnostic(card, index + 1))
      }));

    return {
      debugEnabled: isProductDetectionDebugEnabled(),
      hasProductGrid: Boolean(findProductGrid(documentRef)),
      carrefourCounterDisplayed: counterDisplayed,
      carrefourCounterTotal: counterTotal,
      rawProductArticles: rawArticles.length,
      validProductCards: validCards.length,
      detectedProductCards: detectedCards.length,
      uniqueProductIdentities,
      selectedProducts: selectedProducts?.length ?? null,
      exportedProducts: exportedProducts?.length ?? null,
      duplicateProductCards: Math.max(validCards.length - uniqueProductIdentities, 0),
      missingComparedWithCounter: Number.isSafeInteger(expectedCount) && expectedCount > validCards.length
        ? expectedCount - validCards.length
        : 0,
      extraComparedWithCounter: Number.isSafeInteger(expectedCount) && uniqueProductIdentities > expectedCount
        ? uniqueProductIdentities - expectedCount
        : 0,
      rejectedCards,
      identityCollisions
    };
  }

  function markdownField(lines, label, value) {
    const cleaned = Array.isArray(value)
      ? value.map(cleanText).filter(Boolean).join(", ")
      : cleanText(value);
    if (cleaned) {
      lines.push(`- ${label} : ${cleaned}`);
    }
  }

  /** Builds a deterministic Markdown export in page order, with absent fields omitted. */
  function exportProducts(products, context = {}) {
    const orderedProducts = dedupeProductsForExport(products);
    const lines = [
      "# Produits Carrefour sélectionnés",
      "",
      "Les données ci-dessous proviennent des cartes produit visibles sur Carrefour.",
      "Certaines informations peuvent être absentes si elles ne sont pas affichées sur la page.",
      ""
    ];

    markdownField(lines, "Recherche", context.query);
    markdownField(lines, "URL de recherche", context.url);
    lines.push(`Produits sélectionnés : ${orderedProducts.length}`, "");

    orderedProducts.forEach((product, index) => {
      lines.push(`## ${index + 1}. ${cleanText(product.name) || "Produit Carrefour"}`, "");
      markdownField(lines, "Identifiant", product.id);
      markdownField(lines, "Marque", product.brand);
      markdownField(lines, "Contenance", product.quantity);
      markdownField(lines, "Prix", product.price);
      markdownField(lines, "Ancien prix", product.previousPrice);
      markdownField(lines, "Prix à l’unité", product.pricePerUnit);
      markdownField(lines, "Promotion", product.promotion);
      markdownField(lines, "Nutri-Score", product.nutriScore);
      markdownField(lines, "Labels", product.labels);
      markdownField(lines, "Disponibilité", product.availability);
      markdownField(lines, "URL", product.url);
      markdownField(lines, "Texte visible complémentaire", product.visibleText);
      lines.push("");
    });

    return lines.join("\n").trimEnd() + "\n";
  }

  function createClipboardError(message, cause) {
    const error = new Error(message);
    error.code = "CLIPBOARD_ERROR";
    if (cause) {
      error.cause = cause;
    }
    return error;
  }

  function fallbackCopyWithExecCommand(documentRef, text) {
    if (!documentRef?.body || typeof documentRef.createElement !== "function" || typeof documentRef.execCommand !== "function") {
      return false;
    }

    const textarea = documentRef.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.insetBlockStart = "0";
    textarea.style.insetInlineStart = "-10000px";
    textarea.style.width = "1px";
    textarea.style.height = "1px";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    documentRef.body.appendChild(textarea);

    try {
      textarea.focus?.();
      textarea.select?.();
      return Boolean(documentRef.execCommand("copy"));
    } finally {
      textarea.remove?.();
      if (textarea.parentElement) {
        textarea.parentElement.removeChild(textarea);
      }
    }
  }

  /** Copies only after the caller's user gesture, with a temporary safe fallback. */
  async function copyTextToClipboard(text, options = {}) {
    const navigatorRef = options.navigatorRef ?? (typeof navigator !== "undefined" ? navigator : null);
    const documentRef = options.documentRef ?? (typeof document !== "undefined" ? document : null);
    let clipboardError = null;

    if (typeof navigatorRef?.clipboard?.writeText === "function") {
      try {
        await navigatorRef.clipboard.writeText(text);
        return { method: "navigator.clipboard", text };
      } catch (error) {
        clipboardError = error;
      }
    }

    try {
      if (fallbackCopyWithExecCommand(documentRef, text)) {
        return { method: "execCommand", text };
      }
    } catch (error) {
      throw createClipboardError("Impossible d’écrire dans le presse-papiers.", error);
    }

    throw createClipboardError("Impossible d’écrire dans le presse-papiers. Vérifiez l’autorisation du navigateur puis réessayez.", clipboardError);
  }

  function getHeading(documentRef) {
    const heading = queryOne(documentRef, "h1, h2");
    return normalizeText(getElementText(heading));
  }

  function getContextKey(documentRef, windowRef, cards) {
    const firstCard = cards[0];
    return [
      String(windowRef?.location?.href ?? documentRef?.location?.href ?? ""),
      getSearchQuery(documentRef, windowRef),
      getHeading(documentRef),
      firstCard ? getProductIdentity(firstCard, 0) : ""
    ].join("\u001f");
  }

  function createSelectionManager(options = {}) {
    const documentRef = options.documentRef ?? (typeof document !== "undefined" ? document : null);
    const windowRef = options.windowRef ?? (typeof window !== "undefined" ? window : null);
    const logger = options.logger ?? (typeof console !== "undefined" ? console : null);
    const notify = typeof options.notify === "function" ? options.notify : () => {};
    const config = {
      MUTATION_DEBOUNCE_MS: 120,
      CONTEXT_CHECK_INTERVAL_MS: 1_000,
      ...options.config
    };
    const records = new Map();
    const cardIds = new WeakMap();
    const controls = new WeakMap();
    const controlHosts = new Set();
    const ownControlNodes = new WeakSet();
    let currentCards = [];
    let currentIds = new Set();
    let contextKey = "";
    let autoSelect = false;
    let observer = null;
    let reconcileTimer = null;
    let contextTimer = null;
    let destroyed = false;
    let lastNotificationKey = "";

    function log(level, ...args) {
      const method = logger?.[level];
      if (typeof method === "function") {
        method.call(logger, PREFIX, ...args);
      }
    }

    function schedule(callback, delay) {
      const timerId = typeof windowRef?.setTimeout === "function"
        ? windowRef.setTimeout(callback, delay)
        : setTimeout(callback, delay);
      // Node's test timers should not keep the process alive; browsers ignore unref().
      timerId?.unref?.();
      return timerId;
    }

    function cancel(timerId) {
      if (timerId === null || timerId === undefined) {
        return;
      }
      if (typeof windowRef?.clearTimeout === "function") {
        windowRef.clearTimeout(timerId);
      } else {
        clearTimeout(timerId);
      }
    }

    function getCurrentCards() {
      return currentCards.filter((card) => isConnected(card) && isVisibleElement(card));
    }

    function selectedCount() {
      let count = 0;
      for (const id of currentIds) {
        if (records.get(id)?.selected) {
          count += 1;
        }
      }
      return count;
    }

    function updateControl(record) {
      const control = controls.get(record.card);
      if (!control) {
        return;
      }

      const label = extractProductName(record.card) || "ce produit";
      control.button.setAttribute("aria-pressed", String(record.selected));
      control.button.setAttribute("aria-label", `${record.selected ? "Désélectionner" : "Sélectionner"} ${label}`);
      control.button.setAttribute("data-selected", String(record.selected));
      control.mark.textContent = record.selected ? "✓" : "";
    }

    function notifyState(force = false) {
      const cards = getCurrentCards();
      const state = Object.freeze({
        contextKey,
        loadedCount: currentIds.size,
        selectedCount: selectedCount(),
        autoSelect,
        cards
      });
      const notificationKey = `${state.contextKey}\u001f${state.loadedCount}\u001f${state.selectedCount}\u001f${state.autoSelect}`;
      if (!force && notificationKey === lastNotificationKey) {
        return state;
      }
      lastNotificationKey = notificationKey;
      try {
        notify(state);
      } catch (error) {
        log("error", "Impossible de mettre à jour la barre de sélection.", error);
      }
      return state;
    }

    function selectionStyle() {
      return `
        :host { all: initial; position: absolute; inset-block-start: 8px; inset-inline-start: 8px; z-index: 20; display: block; width: 32px; height: 32px; font-family: Arial, sans-serif; }
        button { all: initial; box-sizing: border-box; display: grid; place-items: center; width: 32px; height: 32px; border: 2px solid #ffffff; border-radius: 999px; background: rgba(20, 64, 120, 0.94); color: #ffffff; cursor: pointer; font: 700 18px/1 Arial, sans-serif; box-shadow: 0 1px 5px rgba(0,0,0,.28); }
        button:hover { background: #0b57d0; }
        button[data-selected="true"] { background: #188038; }
        button:focus-visible { outline: 3px solid #fbbc04; outline-offset: 2px; }
      `;
    }

    function createCardControl(card, id) {
      const host = documentRef.createElement("span");
      host.setAttribute(SELECTION_ATTRIBUTE, "true");
      host.setAttribute("aria-hidden", "false");
      host.style.position = "absolute";
      host.style.insetBlockStart = "8px";
      host.style.insetInlineStart = "8px";
      host.style.zIndex = "20";
      host.style.width = "32px";
      host.style.height = "32px";

      const root = typeof host.attachShadow === "function" ? host.attachShadow({ mode: "open" }) : host;
      const style = documentRef.createElement("style");
      style.textContent = selectionStyle();
      root.appendChild(style);

      const button = documentRef.createElement("button");
      button.setAttribute("type", "button");
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("data-selected", "false");
      button.setAttribute("aria-label", "Sélectionner ce produit");
      const mark = documentRef.createElement("span");
      mark.setAttribute("aria-hidden", "true");
      button.appendChild(mark);
      root.appendChild(button);

      const control = { host, button, mark, id };
      ownControlNodes.add(host);
      ownControlNodes.add(root);
      ownControlNodes.add(style);
      ownControlNodes.add(button);
      ownControlNodes.add(mark);
      button.addEventListener?.("pointerdown", (event) => {
        event.stopPropagation();
      });
      button.addEventListener?.("mousedown", (event) => {
        event.stopPropagation();
      });
      button.addEventListener?.("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleId(id);
      });

      card.appendChild(host);
      controls.set(card, control);
      controlHosts.add(host);
      return control;
    }

    function ensureCardControl(card, id) {
      const existing = controls.get(card);
      if (existing?.id === id) {
        return existing;
      }

      if (existing) {
        controlHosts.delete(existing.host);
        existing.host.remove?.();
      }
      return createCardControl(card, id);
    }

    function registerCard(card, index) {
      const id = getProductIdentity(card, index);
      const previousId = cardIds.get(card);
      cardIds.set(card, id);
      let record = records.get(id);
      if (!record && previousId && previousId !== id) {
        const previousRecord = records.get(previousId);
        if (previousRecord) {
          records.delete(previousId);
          record = { id, card, selected: previousRecord.selected };
          records.set(id, record);
        }
      }
      if (!record) {
        record = { id, card, selected: autoSelect };
        records.set(id, record);
      } else {
        record.card = card;
      }
      ensureCardControl(card, id);
      updateControl(record);
      return id;
    }

    function clearSelectionRecords() {
      for (const record of records.values()) {
        record.selected = false;
        updateControl(record);
      }
      records.clear();
    }

    function reconcile() {
      if (destroyed) {
        return notifyState(true);
      }

      const cards = findProductCards(documentRef);
      const nextContextKey = getContextKey(documentRef, windowRef, cards);
      const contextChanged = Boolean(contextKey && contextKey !== nextContextKey);
      if (contextChanged) {
        clearSelectionRecords();
        log("info", "La recherche Carrefour a changé ; sélection réinitialisée.");
      }

      contextKey = nextContextKey;
      currentCards = cards;
      currentIds = new Set();
      cards.forEach((card, index) => {
        currentIds.add(registerCard(card, index));
      });
      for (const record of records.values()) {
        if (!currentIds.has(record.id)) {
          continue;
        }
        updateControl(record);
      }
      return notifyState(contextChanged || !lastNotificationKey);
    }

    function collectCardsFromNode(node) {
      if (!node || node.nodeType !== 1) {
        return [];
      }
      return collectCardsFromRoot(node).filter((card) => isVisibleElement(card));
    }

    function isOwnControlNode(node) {
      if (ownControlNodes.has(node)) {
        return true;
      }
      const parent = node?.parentElement ?? node?.parentNode;
      return ownControlNodes.has(parent) || (typeof node?.closest === "function" && Boolean(node.closest(`[${SELECTION_ATTRIBUTE}]`))) || (typeof parent?.closest === "function" && Boolean(parent.closest(`[${SELECTION_ATTRIBUTE}]`)));
    }

    function isWithinProductScope(node) {
      if (!node || node.nodeType !== 1) {
        return Boolean(node?.parentElement && isWithinProductScope(node.parentElement));
      }
      return PRODUCT_CONTAINER_SELECTORS.some((selector) => {
        try {
          return node.matches?.(selector) || Boolean(node.closest?.(selector));
        } catch {
          return false;
        }
      });
    }

    function isProductContainerNode(node) {
      if (!node || node.nodeType !== 1) {
        return false;
      }
      return PRODUCT_CONTAINER_SELECTORS.some((selector) => {
        try {
          return node.matches?.(selector) || Boolean(node.querySelector?.(selector));
        } catch {
          return false;
        }
      });
    }

    function scheduleReconcile() {
      if (destroyed || reconcileTimer !== null) {
        return;
      }
      reconcileTimer = schedule(() => {
        reconcileTimer = null;
        reconcile();
      }, config.MUTATION_DEBOUNCE_MS);
    }

    function processAddedNodes(nodes) {
      const addedCards = [];
      for (const node of nodes) {
        addUniqueAll(addedCards, collectCardsFromNode(node));
      }
      if (!addedCards.length) {
        return false;
      }

      const knownCards = new Set(currentCards);
      for (const card of addedCards) {
        knownCards.add(card);
      }
      currentCards = dedupeCardsByIdentity([...knownCards].filter(isConnected));
      currentIds = new Set();
      currentCards.forEach((card, index) => {
        currentIds.add(registerCard(card, index));
      });

      const nextContextKey = getContextKey(documentRef, windowRef, currentCards);
      if (contextKey && contextKey !== nextContextKey) {
        scheduleReconcile();
        return true;
      }
      contextKey = nextContextKey;
      notifyState();
      return true;
    }

    function onMutations(mutations) {
      if (destroyed) {
        return;
      }

      const addedNodes = [];
      let needsReconcile = false;
      for (const mutation of mutations) {
        if (isOwnControlNode(mutation.target)) {
          continue;
        }
        if (mutation.type === "childList") {
          if (mutation.removedNodes.length > 0 && isWithinProductScope(mutation.target)) {
            needsReconcile = true;
          }
          for (const node of mutation.addedNodes) {
            if (isProductContainerNode(node)) {
              needsReconcile = true;
            }
            addedNodes.push(node);
          }
        } else if (mutation.type === "characterData" || mutation.type === "attributes") {
          const targetCard = mutation.target.nodeType === 1 ? mutation.target.closest?.("article, [class*='product-list-card' i], [class*='product-card' i]") : mutation.target.parentElement?.closest?.("article, [class*='product-list-card' i], [class*='product-card' i]");
          if (targetCard && !isOwnControlNode(targetCard)) {
            const id = cardIds.get(targetCard) ?? getProductIdentity(targetCard, 0);
            const record = records.get(id);
            if (record) {
              record.card = targetCard;
              updateControl(record);
            } else {
              // A card can receive its data-testid/link only after its first render.
              scheduleReconcile();
            }
          } else {
            needsReconcile = true;
          }
        }
      }

      if (needsReconcile) {
        scheduleReconcile();
      } else {
        processAddedNodes(addedNodes);
      }
    }

    function checkContext() {
      if (destroyed) {
        return;
      }
      const cards = getCurrentCards();
      const nextContextKey = getContextKey(documentRef, windowRef, cards);
      if (nextContextKey !== contextKey || cards.length !== currentCards.length) {
        reconcile();
      }
      contextTimer = schedule(checkContext, config.CONTEXT_CHECK_INTERVAL_MS);
    }

    function installObserver() {
      const MutationObserverConstructor = windowRef?.MutationObserver ?? documentRef?.defaultView?.MutationObserver;
      const target = documentRef?.documentElement ?? documentRef?.body;
      if (typeof MutationObserverConstructor !== "function" || !target) {
        log("warn", "MutationObserver indisponible pour les cartes ; la sélection reste utilisable sur les cartes initiales.");
        return;
      }

      observer = new MutationObserverConstructor(onMutations);
      observer.observe(target, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true
      });
    }

    function onNavigationSignal() {
      scheduleReconcile();
    }

    function setAutoSelect(value) {
      autoSelect = Boolean(value);
      if (autoSelect) {
        reconcile();
        for (const id of currentIds) {
          const record = records.get(id);
          if (record) {
            record.selected = true;
            updateControl(record);
          }
        }
      }
      return notifyState(true);
    }

    function selectAllLoaded() {
      reconcile();
      for (const id of currentIds) {
        const record = records.get(id);
        if (record) {
          record.selected = true;
          updateControl(record);
        }
      }
      return notifyState(true);
    }

    function clear() {
      autoSelect = false;
      for (const record of records.values()) {
        record.selected = false;
        updateControl(record);
      }
      return notifyState(true);
    }

    function invert() {
      for (const id of currentIds) {
        const record = records.get(id);
        if (record) {
          record.selected = !record.selected;
          updateControl(record);
        }
      }
      autoSelect = false;
      return notifyState(true);
    }

    function toggleId(id) {
      const record = records.get(id);
      if (!record) {
        return notifyState();
      }
      record.selected = !record.selected;
      autoSelect = false;
      updateControl(record);
      return notifyState(true);
    }

    function getState() {
      return Object.freeze({
        contextKey,
        loadedCount: currentIds.size,
        selectedCount: selectedCount(),
        autoSelect,
        cards: getCurrentCards()
      });
    }

    function getSelectedProducts() {
      reconcile();
      const products = [];
      const seen = new Set();
      currentCards.forEach((card, index) => {
        const id = cardIds.get(card) ?? getProductIdentity(card, index);
        const record = records.get(id);
        if (!record?.selected || seen.has(id)) {
          return;
        }
        seen.add(id);
        const data = extractProductData(card, index);
        if (data) {
          products.push(data);
        }
      });
      return products;
    }

    async function copySelected() {
      const products = getSelectedProducts();
      if (!products.length) {
        throw createClipboardError("Aucun produit n’est sélectionné.");
      }
      const text = exportProducts(products, getPageContext(documentRef, windowRef));
      const result = await copyTextToClipboard(text, {
        documentRef,
        navigatorRef: windowRef?.navigator
      });
      return { ...result, count: products.length, products };
    }

    function destroy() {
      destroyed = true;
      observer?.disconnect();
      observer = null;
      if (reconcileTimer !== null) {
        cancel(reconcileTimer);
        reconcileTimer = null;
      }
      if (contextTimer !== null) {
        cancel(contextTimer);
        contextTimer = null;
      }
      windowRef?.removeEventListener?.("popstate", onNavigationSignal);
      windowRef?.removeEventListener?.("hashchange", onNavigationSignal);
      for (const host of controlHosts) {
        host.remove?.();
      }
      controlHosts.clear();
    }

    for (const oldHost of queryAll(documentRef, `[${SELECTION_ATTRIBUTE}]`)) {
      oldHost.remove?.();
    }
    windowRef?.addEventListener?.("popstate", onNavigationSignal);
    windowRef?.addEventListener?.("hashchange", onNavigationSignal);
    reconcile();
    contextTimer = schedule(checkContext, config.CONTEXT_CHECK_INTERVAL_MS);
    installObserver();

    return Object.freeze({
      reconcile,
      getState,
      setAutoSelect,
      selectAllLoaded,
      clear,
      invert,
      toggleId,
      getSelectedProducts,
      copySelected,
      destroy
    });
  }

  return Object.freeze({
    PREFIX,
    DEBUG_PRODUCT_DETECTION,
    SELECTION_ATTRIBUTE,
    setProductDetectionDebug,
    isProductDetectionDebugEnabled,
    normalizeText,
    cleanText,
    normalizeNavigationUrl,
    normalizeProductUrl,
    canonicalizeCarrefourProductIdentityUrl,
    extractCarrefourProductIdFromUrl,
    findProductCards,
    isValidProductCard,
    getProductCardDiagnostic,
    getRawProductArticles,
    getProductDetectionDiagnostic,
    getProductIdentity,
    getStableProductTestId,
    extractProductData,
    getProductUrl,
    getPageContext,
    dedupeProductsForExport,
    exportProducts,
    copyTextToClipboard,
    createSelectionManager
  });
});
