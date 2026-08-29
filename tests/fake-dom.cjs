"use strict";

const nodeSetTimeout = setTimeout;
const nodeClearTimeout = clearTimeout;

function normalizeAttributeName(name) {
  return String(name).toLowerCase();
}

class FakeElement {
  constructor(tagName, attributes = {}, text = "") {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.parentElement = null;
    this.ownerDocument = null;
    this.childNodes = [];
    this._attributes = new Map();
    this._text = String(text);
    this.style = { display: "", visibility: "", opacity: "1" };
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.clickCount = 0;
    this.scrollCalls = 0;
    this.onClick = null;
    this._listeners = new Map();
    this.shadowRoot = null;

    for (const [name, value] of Object.entries(attributes)) {
      this.setAttribute(name, value);
    }
  }

  get children() {
    return this.childNodes.filter((child) => child.nodeType === 1);
  }

  get className() {
    return this.getAttribute("class") ?? "";
  }

  set className(value) {
    this.setAttribute("class", value);
  }

  get id() {
    return this.getAttribute("id") ?? "";
  }

  set id(value) {
    this.setAttribute("id", value);
  }

  get textContent() {
    return this._text + this.childNodes.map((child) => child.textContent).join("");
  }

  set textContent(value) {
    this._text = String(value ?? "");
    this.childNodes = [];
    this.ownerDocument?.notifyMutation([{
      type: "characterData",
      target: this,
      addedNodes: [],
      removedNodes: []
    }]);
  }

  get innerText() {
    return this.textContent;
  }

  set innerText(value) {
    this.textContent = value;
  }

  get isConnected() {
    if (!this.ownerDocument) {
      return false;
    }
    let current = this;
    while (current.parentElement) {
      current = current.parentElement;
    }
    return current === this.ownerDocument;
  }

  setAttribute(name, value = "") {
    const normalizedName = normalizeAttributeName(name);
    this._attributes.set(normalizedName, String(value));
    if (normalizedName === "disabled") {
      this.disabled = true;
    }
    if (normalizedName === "hidden") {
      this.hidden = true;
    }
  }

  getAttribute(name) {
    return this._attributes.get(normalizeAttributeName(name)) ?? null;
  }

  hasAttribute(name) {
    return this._attributes.has(normalizeAttributeName(name));
  }

  removeAttribute(name) {
    const normalizedName = normalizeAttributeName(name);
    this._attributes.delete(normalizedName);
    if (normalizedName === "disabled") {
      this.disabled = false;
    }
    if (normalizedName === "hidden") {
      this.hidden = false;
    }
    this.ownerDocument?.notifyMutation();
  }

  appendChild(child) {
    if (child.parentElement) {
      child.parentElement.removeChild(child);
    }
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument ?? (this.nodeType === 9 ? this : null);
    child.assignOwnerDocumentToDescendants(child.ownerDocument);
    this.childNodes.push(child);
    this.ownerDocument?.notifyMutation([{
      type: "childList",
      target: this,
      addedNodes: [child],
      removedNodes: []
    }]);
    return child;
  }

  attachShadow() {
    if (this.shadowRoot) {
      throw new Error("A shadow root already exists.");
    }
    this.shadowRoot = new FakeShadowRoot(this.ownerDocument, this);
    return this.shadowRoot;
  }

  assignOwnerDocumentToDescendants(documentRef) {
    this.ownerDocument = documentRef;
    for (const child of this.childNodes) {
      child.ownerDocument = documentRef;
      child.assignOwnerDocumentToDescendants(documentRef);
    }
  }

  removeChild(child) {
    const index = this.childNodes.indexOf(child);
    if (index < 0) {
      throw new Error("Child is not present.");
    }
    this.childNodes.splice(index, 1);
    child.parentElement = null;
    this.ownerDocument?.notifyMutation([{
      type: "childList",
      target: this,
      addedNodes: [],
      removedNodes: [child]
    }]);
    return child;
  }

  querySelectorAll(selector) {
    return this.ownerDocument?.queryAllFrom(this, selector) ?? [];
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  closest(selector) {
    let current = this;
    while (current && current.nodeType === 1) {
      if (this.ownerDocument?.matchesSelector(current, selector)) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  matches(selector) {
    return Boolean(this.ownerDocument?.matchesSelector(this, selector));
  }

  getClientRects() {
    const ariaHidden = this.getAttribute("aria-hidden")?.toLowerCase() === "true";
    if (this.hidden || ariaHidden || this.style.display === "none" || this.style.visibility === "hidden" || this.style.opacity === "0") {
      return [];
    }
    return [{ width: 100, height: 20 }];
  }

  getBoundingClientRect() {
    return this.getClientRects()[0] ?? { width: 0, height: 0 };
  }

  scrollIntoView() {
    this.scrollCalls += 1;
  }

  focus() {}

  select() {}

  addEventListener(type, listener) {
    const listeners = this._listeners.get(type) ?? [];
    listeners.push(listener);
    this._listeners.set(type, listeners);
  }

  removeEventListener(type, listener) {
    const listeners = this._listeners.get(type) ?? [];
    this._listeners.set(type, listeners.filter((candidate) => candidate !== listener));
  }

  dispatchEvent(event = {}) {
    const dispatchedEvent = event;
    dispatchedEvent.target ??= this;
    dispatchedEvent.currentTarget = this;
    for (const listener of this._listeners.get(dispatchedEvent.type) ?? []) {
      listener.call(this, dispatchedEvent);
    }
    return !dispatchedEvent.defaultPrevented;
  }

  click() {
    this.clickCount += 1;
    this.dispatchEvent({
      type: "click",
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      }
    });
    this.onClick?.(this);
  }

  remove() {
    this.parentElement?.removeChild(this);
  }
}

class FakeShadowRoot extends FakeElement {
  constructor(ownerDocument, host) {
    super("#shadow-root");
    this.nodeType = 11;
    this.ownerDocument = ownerDocument;
    this.host = host;
    this.parentElement = host;
  }
}

class FakeDocument extends FakeElement {
  constructor() {
    super("#document");
    this.nodeType = 9;
    this.ownerDocument = this;
    this.defaultView = null;
    this._observers = new Set();

    this.documentElement = new FakeElement("html");
    this.body = new FakeElement("body");
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.body);
  }

  createElement(tagName) {
    const element = new FakeElement(tagName);
    element.ownerDocument = this;
    return element;
  }

  getElementById(id) {
    return this.querySelector(`[id='${id}']`);
  }

  contains(element) {
    return Boolean(element?.isConnected);
  }

  notifyMutation(records = []) {
    for (const observer of this._observers) {
      observer.callback(records, observer);
    }
  }

  allDescendants(root) {
    const result = [];
    const visit = (node) => {
      for (const child of node.childNodes ?? []) {
        result.push(child);
        visit(child);
      }
    };
    visit(root);
    return result;
  }

  queryAllFrom(root, selector) {
    return this.allDescendants(root).filter((node) => node.nodeType === 1 && this.matchesSelector(node, selector));
  }

  matchesSelector(element, selector) {
    return String(selector)
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .some((part) => this.matchesDescendantSelector(element, part));
  }

  matchesDescendantSelector(element, selector) {
    const normalizedSelector = selector.replace(/\s*>\s*/gu, " ");
    const parts = [];
    let part = "";
    let bracketDepth = 0;
    for (const character of normalizedSelector) {
      if (character === "[") {
        bracketDepth += 1;
      } else if (character === "]") {
        bracketDepth = Math.max(0, bracketDepth - 1);
      }
      if (/\s/u.test(character) && bracketDepth === 0) {
        if (part) {
          parts.push(part);
          part = "";
        }
      } else {
        part += character;
      }
    }
    if (part) {
      parts.push(part);
    }
    const last = parts.pop();
    if (!this.matchesSimpleSelector(element, last)) {
      return false;
    }

    let ancestor = element.parentElement;
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      while (ancestor && !this.matchesSimpleSelector(ancestor, parts[index])) {
        ancestor = ancestor.parentElement;
      }
      if (!ancestor) {
        return false;
      }
      ancestor = ancestor.parentElement;
    }
    return true;
  }

  matchesSimpleSelector(element, selector) {
    if (!selector || selector === "*") {
      return true;
    }

    const tagMatch = selector.match(/^[a-z][a-z0-9-]*/iu);
    if (tagMatch && element.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) {
      return false;
    }

    const idMatch = selector.match(/#([a-z0-9_-]+)/iu);
    if (idMatch && element.getAttribute("id") !== idMatch[1]) {
      return false;
    }

    const classMatches = [...selector.matchAll(/\.([a-z0-9_-]+)/giu)];
    const classes = (element.getAttribute("class") ?? "").split(/\s+/u).filter(Boolean);
    if (classMatches.some((match) => !classes.includes(match[1]))) {
      return false;
    }

    const attributeMatches = [...selector.matchAll(/\[([^\]]+)\]/gu)];
    for (const [, condition] of attributeMatches) {
      const nameMatch = condition.match(/^\s*([a-z0-9_-]+)/iu);
      if (!nameMatch) {
        return false;
      }
      const name = nameMatch[1].toLowerCase();
      const actual = element.getAttribute(name);
      if (actual === null) {
        return false;
      }
      const caseInsensitive = /\s+i\s*$/iu.test(condition);
      const comparableCondition = condition.replace(/\s+i\s*$/iu, "");
      const operatorMatch = comparableCondition.match(/([*^$~|]?=)\s*["']?([^"']*?)["']?\s*$/u);
      if (operatorMatch) {
        const operator = operatorMatch[1];
        const expected = operatorMatch[2].trim();
        const actualNormalized = caseInsensitive ? actual.toLowerCase() : actual;
        const expectedComparable = caseInsensitive ? expected.toLowerCase() : expected;
        const matches = operator === "="
          ? actualNormalized === expectedComparable
          : operator === "*="
            ? actualNormalized.includes(expectedComparable)
            : operator === "^="
              ? actualNormalized.startsWith(expectedComparable)
              : operator === "$="
                ? actualNormalized.endsWith(expectedComparable)
                : false;
        if (!matches) {
          return false;
        }
      }
    }

    return true;
  }
}

class FakeMutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.documentRef = null;
  }

  observe(target) {
    this.documentRef = target.ownerDocument ?? target;
    this.documentRef._observers.add(this);
  }

  disconnect() {
    this.documentRef?._observers.delete(this);
    this.documentRef = null;
  }
}

function createEnvironment(url = "https://www.carrefour.fr/s?q=poulet") {
  const documentRef = new FakeDocument();
  const windowRef = {
    document: documentRef,
    location: { href: url },
    MutationObserver: FakeMutationObserver,
    setTimeout: nodeSetTimeout,
    clearTimeout: nodeClearTimeout,
    getComputedStyle: (element) => ({
      display: element.style.display,
      visibility: element.style.visibility,
      opacity: element.style.opacity
    })
  };
  documentRef.defaultView = windowRef;
  return { document: documentRef, window: windowRef };
}

function makeProductPage(options = {}) {
  const {
    displayed = 30,
    total = 235,
    productCount = displayed,
    query = "poulet",
    showButton = true,
    buttonText = "Produits suivants"
  } = options;
  const environment = createEnvironment(`https://www.carrefour.fr/s?q=${query}`);
  const { document: documentRef } = environment;
  const main = documentRef.createElement("main");
  const heading = documentRef.createElement("h1");
  heading.textContent = `Affinez votre recherche : “${query}” (${total})`;
  const queryInput = documentRef.createElement("input");
  queryInput.setAttribute("name", "q");
  queryInput.value = query;
  const productSection = documentRef.createElement("section");
  productSection.setAttribute("role", "region");
  productSection.setAttribute("aria-label", "Liste produit : ");
  const productList = documentRef.createElement("ul");
  productList.setAttribute("id", "data-plp_produits");
  productSection.appendChild(productList);
  const pagination = documentRef.createElement("div");
  pagination.setAttribute("id", "data-voir-plus");
  const counter = documentRef.createElement("p");
  counter.setAttribute("class", "pagination__txt");
  const button = documentRef.createElement("button");
  button.setAttribute("type", "button");
  button.textContent = buttonText;

  main.appendChild(heading);
  main.appendChild(queryInput);
  main.appendChild(productSection);
  main.appendChild(pagination);
  pagination.appendChild(counter);
  documentRef.body.appendChild(main);

  const page = {
    ...environment,
    main,
    heading,
    queryInput,
    productSection,
    productList,
    pagination,
    counter,
    button,
    current: { displayed, total, productCount, query },
    setResults(result = {}) {
      const next = {
        ...page.current,
        ...result
      };
      page.current = next;
      counter.textContent = next.counterText ?? `Vous consultez ${next.displayed} des ${next.total} produits`;
      while (productList.children.length > next.productCount) {
        productList.removeChild(productList.children.at(-1));
      }
      while (productList.children.length < next.productCount) {
        const index = productList.children.length;
        const item = documentRef.createElement("li");
        const article = documentRef.createElement("article");
        article.setAttribute("data-testid", `${next.productPrefix ?? next.query}-product-${index}`);
        const link = documentRef.createElement("a");
        link.setAttribute("href", `/p/${next.productPrefix ?? next.query}-product-${index}`);
        link.textContent = `Produit ${index}`;
        article.appendChild(link);
        item.appendChild(article);
        productList.appendChild(item);
      }
      button.disabled = Boolean(next.buttonDisabled);
      if (next.showButton === false) {
        if (button.parentElement === pagination) {
          pagination.removeChild(button);
        }
      } else if (button.parentElement !== pagination) {
        pagination.appendChild(button);
      }
      documentRef.notifyMutation();
    },
    changeContext(next = {}) {
      const nextQuery = next.query ?? "boeuf";
      page.window.location.href = `https://www.carrefour.fr/s?q=${nextQuery}`;
      queryInput.value = nextQuery;
      heading.textContent = `Affinez votre recherche : “${nextQuery}” (${next.total ?? 2})`;
      page.setResults({
        displayed: next.displayed ?? 1,
        total: next.total ?? 2,
        productCount: next.productCount ?? 1,
        productPrefix: next.productPrefix ?? nextQuery,
        query: nextQuery,
        showButton: next.showButton ?? true,
        counterText: next.counterText
      });
    }
  };

  page.setResults({ displayed, total, productCount, query, showButton });
  return page;
}

function wait(milliseconds) {
  return new Promise((resolve) => nodeSetTimeout(resolve, milliseconds));
}

async function waitForState(controller, expectedState, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = controller.getState();
    if (state.state === expectedState) {
      return state;
    }
    await wait(5);
  }
  throw new Error(`Timed out waiting for state ${expectedState}; got ${controller.getState().state}.`);
}

function fastConfig(overrides = {}) {
  return {
    INITIAL_WAIT_TIMEOUT_MS: 300,
    CONTROL_WAIT_TIMEOUT_MS: 120,
    PROGRESS_WAIT_TIMEOUT_MS: 120,
    CONTEXT_WAIT_TIMEOUT_MS: 300,
    MUTATION_DEBOUNCE_MS: 1,
    PROGRESS_CHECK_INTERVAL_MS: 5,
    STABILIZATION_MS: 8,
    SCROLL_SETTLE_MS: 1,
    BETWEEN_CYCLES_DELAY_MS: 1,
    MAX_NO_PROGRESS_ATTEMPTS: 3,
    MAX_CYCLES: 20,
    ...overrides
  };
}

function createTestController(page, options = {}) {
  const notifications = [];
  const logs = [];
  const logger = {
    info: (...args) => logs.push({ level: "info", args }),
    warn: (...args) => logs.push({ level: "warn", args }),
    error: (...args) => logs.push({ level: "error", args })
  };
  const controller = options.core.createLoaderController({
    documentRef: page.document,
    windowRef: page.window,
    notify: (status) => notifications.push(status),
    logger,
    config: fastConfig(options.config)
  });
  controller.initialize();
  return { controller, notifications, logs };
}

module.exports = {
  FakeElement,
  FakeDocument,
  FakeMutationObserver,
  createEnvironment,
  makeProductPage,
  wait,
  waitForState,
  fastConfig,
  createTestController
};
