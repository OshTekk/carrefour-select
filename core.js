(function attachCarrefourSelectCore(root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.CarrefourSelectCore = api;
  }
})(typeof self !== "undefined" ? self : this, function createCarrefourSelectCore() {
  "use strict";

  const PREFIX = "[Carrefour Select]";
  const NEXT_PRODUCTS_LABEL = "produits suivants";

  const STATES = Object.freeze({
    IDLE: "idle",
    RUNNING: "running",
    STOPPING: "stopping",
    COMPLETED: "completed",
    ERROR: "error"
  });

  const DEFAULT_CONFIG = Object.freeze({
    INITIAL_WAIT_TIMEOUT_MS: 20_000,
    CONTROL_WAIT_TIMEOUT_MS: 15_000,
    PROGRESS_WAIT_TIMEOUT_MS: 30_000,
    CONTEXT_WAIT_TIMEOUT_MS: 20_000,
    MUTATION_DEBOUNCE_MS: 100,
    PROGRESS_CHECK_INTERVAL_MS: 450,
    STABILIZATION_MS: 700,
    SCROLL_SETTLE_MS: 150,
    BETWEEN_CYCLES_DELAY_MS: 1_000,
    MAX_NO_PROGRESS_ATTEMPTS: 3,
    MAX_CYCLES: 1_000
  });

  const PRODUCT_CONTAINER_SELECTORS = Object.freeze([
    "[data-plp_produits]",
    "[role='region'][aria-label*='liste produit' i]",
    "#products [class*='product-list-grid']",
    "[class*='product-list-grid']"
  ]);

  const CONTROL_SCOPES = Object.freeze([
    "[id='data-voir-plus']",
    "[role='region'][aria-label*='liste produit' i]",
    ".pagination__bottom",
    ".pagination"
  ]);

  const CONTROL_TAGS = Object.freeze([
    "button",
    "a",
    "[role='button']",
    "[role='link']"
  ]);

  const COUNTER_SELECTORS = Object.freeze([
    "[id='data-voir-plus'] p",
    "[id='data-voir-plus'] span",
    ".pagination__txt",
    "p",
    "span",
    "output",
    "div"
  ]);

  const BLOCKING_SELECTORS = Object.freeze([
    "[role='alert']",
    "[role='dialog']",
    "main",
    "[role='main']",
    "h1",
    "h2",
    "iframe"
  ]);

  const BLOCKING_PATTERNS = Object.freeze([
    Object.freeze({
      expression: /captcha|controle anti[- ]robot|je ne suis pas un robot|verifiez que vous etes humain/u,
      reason: "Un CAPTCHA ou un contrôle anti-robot est visible."
    }),
    Object.freeze({
      expression: /gestion des cookies|accepter tout.*refuser tout|parametrer.*cookies/u,
      reason: "La fenêtre de consentement des cookies bloque la page."
    }),
    Object.freeze({
      expression: /une erreur est survenue|un probleme est survenu|service temporairement indisponible|acces refuse|reessayez plus tard/u,
      reason: "Carrefour affiche une erreur bloquante."
    })
  ]);

  function normalizeText(value) {
    return String(value ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/gu, "")
      .replace(/[\u200B-\u200D\uFEFF]/gu, "")
      .replace(/\s+/gu, " ")
      .trim()
      .toLocaleLowerCase("fr-FR");
  }

  function getAttribute(element, name) {
    return typeof element?.getAttribute === "function" ? element.getAttribute(name) : null;
  }

  function hasAttribute(element, name) {
    return typeof element?.hasAttribute === "function" && element.hasAttribute(name);
  }

  function getElementText(element) {
    if (!element) {
      return "";
    }

    return String(element.textContent ?? element.innerText ?? "");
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

    if (element.hidden === true || hasAttribute(element, "hidden") || normalizeText(getAttribute(element, "aria-hidden")) === "true") {
      return false;
    }

    const view = element.ownerDocument?.defaultView;
    if (view && typeof view.getComputedStyle === "function") {
      const style = view.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") {
        return false;
      }
    }

    if (typeof element.getClientRects === "function" && element.getClientRects().length === 0) {
      return false;
    }

    return true;
  }

  function isDisabledControl(element) {
    if (!element) {
      return true;
    }

    if (element.disabled === true || hasAttribute(element, "disabled")) {
      return true;
    }

    if (normalizeText(getAttribute(element, "aria-disabled")) === "true") {
      return true;
    }

    if (normalizeText(getAttribute(element, "aria-busy")) === "true" || normalizeText(getAttribute(element, "data-loading")) === "true" || normalizeText(getAttribute(element, "data-pending")) === "true") {
      return true;
    }

    if (typeof element.closest === "function" && element.closest("[inert], [aria-busy='true'], [data-loading='true'], [data-pending='true']")) {
      return true;
    }

    return false;
  }

  function isUsableControl(element) {
    return isVisibleElement(element) && !isDisabledControl(element);
  }

  function getAccessibleName(element) {
    if (!element) {
      return "";
    }

    const directLabel = getAttribute(element, "aria-label");
    if (directLabel) {
      return normalizeText(directLabel);
    }

    const labelledBy = getAttribute(element, "aria-labelledby");
    if (labelledBy && element.ownerDocument) {
      const labels = labelledBy
        .split(/\s+/u)
        .map((id) => element.ownerDocument.getElementById?.(id))
        .filter(Boolean)
        .map(getElementText)
        .join(" ");
      if (labels) {
        return normalizeText(labels);
      }
    }

    const text = getElementText(element);
    if (text) {
      return normalizeText(text);
    }

    return normalizeText(getAttribute(element, "title"));
  }

  function isNextProductsControl(element) {
    if (!element || !isUsableControl(element)) {
      return false;
    }

    const accessibleName = getAccessibleName(element);
    const visibleText = normalizeText(getElementText(element));
    return accessibleName.includes(NEXT_PRODUCTS_LABEL) || visibleText.includes(NEXT_PRODUCTS_LABEL);
  }

  function addUniqueElements(target, elements) {
    for (const element of elements) {
      if (!target.includes(element)) {
        target.push(element);
      }
    }
  }

  function controlScore(element) {
    const tagName = normalizeText(element.tagName);
    const role = normalizeText(getAttribute(element, "role"));
    const accessibleName = getAccessibleName(element);
    const visibleText = normalizeText(getElementText(element));
    let score = 0;

    if (tagName === "button") {
      score += 50;
    } else if (role === "button") {
      score += 40;
    } else if (tagName === "a" || role === "link") {
      score += 30;
    }

    if (accessibleName === NEXT_PRODUCTS_LABEL || accessibleName.endsWith(` ${NEXT_PRODUCTS_LABEL}`)) {
      score += 30;
    }

    if (visibleText === NEXT_PRODUCTS_LABEL) {
      score += 25;
    }

    if (typeof element.closest === "function") {
      if (element.closest("[id='data-voir-plus']")) {
        score += 150;
      }
      if (element.closest(".pagination__bottom, .pagination")) {
        score += 75;
      }
      if (element.closest("[role='region'][aria-label*='liste produit' i]")) {
        score += 25;
      }
    }

    return score;
  }

  /**
   * Finds the load-more control using accessible semantics first and current
   * Carrefour anchors only as ranking hints. The text check remains mandatory.
   */
  function findNextProductsControl(documentRef) {
    const candidates = [];

    for (const scope of CONTROL_SCOPES) {
      for (const tag of CONTROL_TAGS) {
        addUniqueElements(candidates, queryAll(documentRef, `${scope} ${tag}`));
      }
    }

    for (const tag of CONTROL_TAGS) {
      addUniqueElements(candidates, queryAll(documentRef, tag));
    }

    return candidates
      .filter(isNextProductsControl)
      .map((element, index) => ({ element, score: controlScore(element), index }))
      .sort((left, right) => right.score - left.score || left.index - right.index)
      .at(0)?.element ?? null;
  }

  function parseLocalizedInteger(value) {
    const digits = String(value ?? "").replace(/[^0-9]/gu, "");
    if (!digits || digits.length > 15) {
      return null;
    }

    const number = Number(digits);
    return Number.isSafeInteger(number) && number >= 0 ? number : null;
  }

  /** Extracts the displayed and total product counts from Carrefour text. */
  function parseProductCounter(text) {
    const normalized = normalizeText(text);
    const match = normalized.match(/\bvous\s+consultez\s+([0-9][0-9\s.,]*)\s+des\s+([0-9][0-9\s.,]*)\s+produits\b/u);
    if (!match) {
      return null;
    }

    const displayed = parseLocalizedInteger(match[1]);
    const total = parseLocalizedInteger(match[2]);
    if (displayed === null || total === null) {
      return null;
    }

    return { displayed, total };
  }

  function counterScore(element) {
    const id = normalizeText(getAttribute(element, "id"));
    const className = normalizeText(typeof element.className === "string" ? element.className : "");
    const tagName = normalizeText(element.tagName);
    const textLength = getElementText(element).length;
    let score = -textLength;

    if (id === "data-voir-plus") {
      score += 100;
    }
    if (className.includes("pagination__txt")) {
      score += 75;
    }
    if (tagName === "p") {
      score += 25;
    }

    return score;
  }

  function readProductCounter(documentRef) {
    const candidates = [];
    for (const selector of COUNTER_SELECTORS) {
      addUniqueElements(candidates, queryAll(documentRef, selector));
    }

    return candidates
      .filter((element) => isVisibleElement(element) && parseProductCounter(getElementText(element)))
      .map((element, index) => ({
        value: parseProductCounter(getElementText(element)),
        score: counterScore(element),
        index
      }))
      .sort((left, right) => right.score - left.score || left.index - right.index)
      .at(0)?.value ?? null;
  }

  function isLikelyProductCard(element) {
    if (!element) {
      return false;
    }

    if (getAttribute(element, "data-testid")) {
      return true;
    }

    const hasProductLink = queryAll(element, "a").some((link) => getAttribute(link, "href")?.includes("/p/"));
    if (hasProductLink) {
      return true;
    }

    const className = normalizeText(typeof element.className === "string" ? element.className : "");
    return className.includes("product-list-card");
  }

  function findProductContainer(documentRef) {
    for (const selector of PRODUCT_CONTAINER_SELECTORS) {
      const candidate = queryOne(documentRef, selector);
      if (candidate) {
        return candidate;
      }
    }

    const productCard = queryAll(documentRef, "article").find(isLikelyProductCard);
    if (!productCard) {
      return null;
    }

    if (typeof productCard.closest === "function") {
      return productCard.closest("ul, ol, [role='list']") ?? productCard.parentElement ?? productCard;
    }

    return productCard.parentElement ?? productCard;
  }

  function productIdentity(element, index) {
    const testId = getAttribute(element, "data-testid");
    if (testId) {
      return `testid:${testId}`;
    }

    const productLink = queryAll(element, "a").find((link) => getAttribute(link, "href")?.includes("/p/"));
    const href = productLink ? getAttribute(productLink, "href") : null;
    if (href) {
      return `href:${href}`;
    }

    return `position:${index}`;
  }

  function getProductSnapshot(container) {
    if (!container) {
      return { count: 0, keys: [], elements: [] };
    }

    const cards = container.tagName?.toLowerCase() === "article"
      ? [container]
      : queryAll(container, "article");
    const keys = cards.map(productIdentity);

    return {
      count: cards.length,
      keys,
      elements: cards
    };
  }

  function getInputValue(documentRef) {
    const input = queryOne(documentRef, "input[name='q'], input[type='search']");
    return normalizeText(input?.value ?? getElementText(input));
  }

  function getHeadingValue(documentRef) {
    const headings = queryAll(documentRef, "h1, h2");
    const heading = headings.find((candidate) => normalizeText(getElementText(candidate)).includes("affinez votre recherche")) ?? headings[0];
    return normalizeText(getElementText(heading));
  }

  function getResultContextFingerprint(documentRef, product, url) {
    return [
      String(url ?? ""),
      getHeadingValue(documentRef),
      getInputValue(documentRef),
      product.keys[0] ?? ""
    ].join("\u001f");
  }

  function detectBlockingNotice(documentRef) {
    const candidates = [];
    for (const selector of BLOCKING_SELECTORS) {
      addUniqueElements(candidates, queryAll(documentRef, selector));
    }

    for (const element of candidates) {
      if (!isVisibleElement(element)) {
        continue;
      }

      const source = `${getElementText(element)} ${getAttribute(element, "title") ?? ""} ${getAttribute(element, "src") ?? ""}`;
      const normalized = normalizeText(source);
      const pattern = BLOCKING_PATTERNS.find((candidate) => candidate.expression.test(normalized));
      if (pattern) {
        return pattern.reason;
      }
    }

    return null;
  }

  function readPageSnapshot(documentRef, url = "") {
    const productContainer = findProductContainer(documentRef);
    const product = getProductSnapshot(productContainer);
    const counter = readProductCounter(documentRef);
    const button = findNextProductsControl(documentRef);

    return {
      counter,
      button,
      productContainer,
      productCount: product.count,
      productKeys: product.keys,
      productElements: product.elements,
      blockingNotice: detectBlockingNotice(documentRef),
      isProductPage: Boolean(counter || productContainer || button),
      contextFingerprint: getResultContextFingerprint(documentRef, product, url)
    };
  }

  function isSnapshotComplete(snapshot) {
    return Boolean(snapshot?.counter && snapshot.counter.displayed >= snapshot.counter.total);
  }

  function hasProductProgress(before, after) {
    if (!before || !after) {
      return false;
    }

    if (before.counter && after.counter && after.counter.displayed > before.counter.displayed) {
      return true;
    }

    if (after.productCount > before.productCount) {
      return true;
    }

    return after.productKeys.some((key) => !before.productKeys.includes(key));
  }

  function resultSignature(snapshot) {
    return JSON.stringify({
      displayed: snapshot.counter?.displayed ?? null,
      total: snapshot.counter?.total ?? null,
      productCount: snapshot.productCount,
      firstProduct: snapshot.productKeys[0] ?? null,
      lastProduct: snapshot.productKeys.at(-1) ?? null,
      hasControl: Boolean(snapshot.button),
      controlDisabled: snapshot.button ? isDisabledControl(snapshot.button) : null
    });
  }

  function createLoaderError(message, code = "LOADER_ERROR") {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  function createTimeoutError() {
    return createLoaderError("Le délai d’attente est dépassé.", "TIMEOUT");
  }

  function createAbortError() {
    return createLoaderError("Le chargement a été annulé.", "ABORT_ERR");
  }

  function isAbortError(error) {
    return error?.code === "ABORT_ERR" || error?.name === "AbortError";
  }

  function errorMessage(error) {
    return error && typeof error.message === "string" && error.message
      ? error.message
      : "Erreur JavaScript inattendue.";
  }

  function log(logger, level, ...args) {
    const method = logger?.[level];
    if (typeof method === "function") {
      method.call(logger, PREFIX, ...args);
    }
  }

  function timerFunctions(windowRef) {
    const schedule = typeof windowRef?.setTimeout === "function"
      ? windowRef.setTimeout.bind(windowRef)
      : setTimeout;
    const cancel = typeof windowRef?.clearTimeout === "function"
      ? windowRef.clearTimeout.bind(windowRef)
      : clearTimeout;
    return { schedule, cancel };
  }

  function waitForDelay(windowRef, signal, delayMs) {
    const { schedule, cancel } = timerFunctions(windowRef);
    return new Promise((resolve, reject) => {
      let timerId = schedule(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, delayMs);

      function onAbort() {
        cancel(timerId);
        timerId = null;
        reject(createAbortError());
      }

      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  /**
   * Waits for a DOM condition with a bounded timeout, mutation wakeups and a
   * low-rate timer fallback. Every exit path disconnects the observer and
   * clears all timers so a stopped run cannot retain page resources.
   */
  function waitForCondition(run, check, options) {
    const {
      timeoutMs,
      intervalMs,
      mutationDebounceMs,
      onMutation
    } = options;
    const { schedule, cancel } = timerFunctions(run.windowRef);

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;
      let pollId = null;
      let mutationTimerId = null;
      let observer = null;

      function cleanup() {
        if (timeoutId !== null) {
          cancel(timeoutId);
          timeoutId = null;
        }
        if (pollId !== null) {
          cancel(pollId);
          pollId = null;
        }
        if (mutationTimerId !== null) {
          cancel(mutationTimerId);
          mutationTimerId = null;
        }
        observer?.disconnect();
        observer = null;
        run.signal.removeEventListener("abort", onAbort);
      }

      function finishResolve(value) {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(value);
      }

      function finishReject(error) {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(error);
      }

      function onAbort() {
        finishReject(createAbortError());
      }

      function evaluate() {
        if (settled) {
          return;
        }
        if (run.signal.aborted) {
          finishReject(createAbortError());
          return;
        }

        try {
          const value = check();
          if (value) {
            finishResolve(value);
          }
        } catch (error) {
          finishReject(error);
        }
      }

      function scheduleEvaluation() {
        if (settled || mutationTimerId !== null) {
          return;
        }
        mutationTimerId = schedule(() => {
          mutationTimerId = null;
          evaluate();
        }, mutationDebounceMs);
      }

      function schedulePoll() {
        if (settled) {
          return;
        }
        pollId = schedule(() => {
          pollId = null;
          evaluate();
          schedulePoll();
        }, intervalMs);
      }

      if (run.signal.aborted) {
        finishReject(createAbortError());
        return;
      }

      run.signal.addEventListener("abort", onAbort, { once: true });

      const MutationObserverConstructor = run.windowRef?.MutationObserver ?? run.documentRef?.defaultView?.MutationObserver;
      const observationTarget = run.documentRef?.documentElement ?? run.documentRef?.body;
      if (typeof MutationObserverConstructor === "function" && observationTarget) {
        try {
          observer = new MutationObserverConstructor(() => {
            try {
              onMutation?.();
              scheduleEvaluation();
            } catch (error) {
              finishReject(error);
            }
          });
          observer.observe(observationTarget, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true
          });
        } catch (error) {
          log(run.logger, "warn", "MutationObserver indisponible ; repli vers des vérifications temporisées.", error);
          observer = null;
        }
      }

      timeoutId = schedule(() => finishReject(createTimeoutError()), timeoutMs);
      schedulePoll();
      evaluate();
    });
  }

  function currentUrl(run) {
    return String(run.windowRef?.location?.href ?? run.documentRef?.location?.href ?? "");
  }

  function assertRunActive(run, activeRun) {
    if (run.signal.aborted || activeRun() !== run) {
      throw createAbortError();
    }
  }

  async function waitForControlOrCompletion(run, contextUrl, contextFingerprint, timeoutMs = run.config.CONTROL_WAIT_TIMEOUT_MS) {
    try {
      return await waitForCondition(run, () => {
        assertRunActive(run, run.getActiveRun);

        const snapshot = readPageSnapshot(run.documentRef, currentUrl(run));
        if (snapshot.blockingNotice) {
          throw createLoaderError(snapshot.blockingNotice, "BLOCKED");
        }
        if (currentUrl(run) !== contextUrl || (contextFingerprint && snapshot.contextFingerprint !== contextFingerprint)) {
          return { kind: "context-changed", snapshot };
        }
        if (isSnapshotComplete(snapshot)) {
          return { kind: "completed", snapshot };
        }
        if (snapshot.button && isUsableControl(snapshot.button)) {
          return { kind: "ready", snapshot };
        }
        return false;
      }, {
        timeoutMs,
        intervalMs: run.config.PROGRESS_CHECK_INTERVAL_MS,
        mutationDebounceMs: run.config.MUTATION_DEBOUNCE_MS
      });
    } catch (error) {
      if (error.code !== "TIMEOUT") {
        throw error;
      }

      assertRunActive(run, run.getActiveRun);
      const snapshot = readPageSnapshot(run.documentRef, currentUrl(run));
      if (run.successfulProgresses > 0 && !snapshot.button && snapshot.isProductPage && (!snapshot.counter || isSnapshotComplete(snapshot))) {
        return { kind: "completed", snapshot, reason: "no-control" };
      }
      if (!snapshot.isProductPage) {
        throw createLoaderError("Aucune liste de produits Carrefour exploitable n’a été détectée.", "NO_PRODUCT_LIST");
      }
      if (!snapshot.button) {
        throw createLoaderError("Le contrôle « Produits suivants » est absent alors que le compteur n’est pas complet.", "CONTROL_MISSING");
      }
      throw createLoaderError("Le contrôle « Produits suivants » reste désactivé ou en chargement.", "CONTROL_UNAVAILABLE");
    }
  }

  async function waitForProgress(run, before, contextUrl) {
    return waitForCondition(run, () => {
      assertRunActive(run, run.getActiveRun);

      const snapshot = readPageSnapshot(run.documentRef, currentUrl(run));
      if (snapshot.blockingNotice) {
        throw createLoaderError(snapshot.blockingNotice, "BLOCKED");
      }
      if (currentUrl(run) !== contextUrl || snapshot.contextFingerprint !== before.contextFingerprint) {
        return { kind: "context-changed", snapshot };
      }
      if (!hasProductProgress(before, snapshot)) {
        return false;
      }

      const signature = resultSignature(snapshot);
      if (run.progressCandidateSignature !== signature) {
        run.progressCandidateSignature = signature;
        run.progressCandidateSince = Date.now();
      }

      if (Date.now() - run.progressCandidateSince < run.config.STABILIZATION_MS) {
        return false;
      }

      return {
        kind: isSnapshotComplete(snapshot) ? "completed" : "progressed",
        snapshot
      };
    }, {
      timeoutMs: run.config.PROGRESS_WAIT_TIMEOUT_MS,
      intervalMs: run.config.PROGRESS_CHECK_INTERVAL_MS,
      mutationDebounceMs: run.config.MUTATION_DEBOUNCE_MS
    });
  }

  async function waitForContextReady(run, before) {
    const targetUrl = currentUrl(run);
    const targetSnapshot = readPageSnapshot(run.documentRef, targetUrl);
    const targetFingerprint = targetSnapshot.contextFingerprint;
    const beforeSignature = resultSignature(before);
    let mutationObserved = false;
    let lastSignature = null;
    let stableSince = 0;

    try {
      return await waitForCondition(run, () => {
        assertRunActive(run, run.getActiveRun);

        const snapshot = readPageSnapshot(run.documentRef, currentUrl(run));
        if (snapshot.blockingNotice) {
          throw createLoaderError(snapshot.blockingNotice, "BLOCKED");
        }
        if (currentUrl(run) !== targetUrl || snapshot.contextFingerprint !== targetFingerprint) {
          return { kind: "context-changed-again", snapshot };
        }
        if (!snapshot.isProductPage) {
          stableSince = 0;
          return false;
        }

        const signature = resultSignature(snapshot);
        const changedFromBefore = signature !== beforeSignature || mutationObserved;
        if (!changedFromBefore) {
          stableSince = 0;
          return false;
        }
        if (signature !== lastSignature) {
          lastSignature = signature;
          stableSince = Date.now();
        }
        if (Date.now() - stableSince < run.config.STABILIZATION_MS) {
          return false;
        }

        return { kind: "ready", snapshot };
      }, {
        timeoutMs: run.config.CONTEXT_WAIT_TIMEOUT_MS,
        intervalMs: run.config.PROGRESS_CHECK_INTERVAL_MS,
        mutationDebounceMs: run.config.MUTATION_DEBOUNCE_MS,
        onMutation: () => {
          mutationObserved = true;
        }
      });
    } catch (error) {
      if (error.code === "TIMEOUT") {
        throw createLoaderError("La nouvelle liste Carrefour n’est pas apparue ou ne s’est pas stabilisée.", "CONTEXT_TIMEOUT");
      }
      throw error;
    }
  }

  async function recoverFromContextChange(run, before) {
    let baseline = before;
    for (let attempt = 0; attempt < run.config.MAX_NO_PROGRESS_ATTEMPTS + 1; attempt += 1) {
      const result = await waitForContextReady(run, baseline);
      if (result.kind === "context-changed-again") {
        baseline = result.snapshot;
        continue;
      }
      return result.snapshot;
    }

    throw createLoaderError("La page Carrefour change trop rapidement pour être suivie de façon sûre.", "CONTEXT_UNSTABLE");
  }

  async function clickControl(run, control) {
    assertRunActive(run, run.getActiveRun);
    if (!isUsableControl(control)) {
      throw createLoaderError("Le contrôle « Produits suivants » est devenu indisponible avant le clic.", "CONTROL_STALE");
    }

    control.scrollIntoView?.({ block: "center", inline: "nearest", behavior: "auto" });
    await waitForDelay(run.windowRef, run.signal, run.config.SCROLL_SETTLE_MS);
    assertRunActive(run, run.getActiveRun);

    let target = control;
    if (!isUsableControl(target)) {
      target = findNextProductsControl(run.documentRef);
    }
    if (!isUsableControl(target)) {
      throw createLoaderError("Le contrôle « Produits suivants » a disparu avant le clic.", "CONTROL_STALE");
    }

    target.click();
    log(run.logger, "info", "Clic séquentiel sur « Produits suivants »." );
  }

  function completionSummary(snapshot) {
    if (snapshot.counter) {
      return `${snapshot.counter.displayed}/${snapshot.counter.total} produits chargés`;
    }
    return `${snapshot.productCount} produit(s) détecté(s)`;
  }

  function detailsFromSnapshot(snapshot) {
    return {
      displayed: snapshot.counter?.displayed ?? null,
      total: snapshot.counter?.total ?? null,
      productCount: snapshot.productCount
    };
  }

  /** Creates the single cancellable loader instance owned by this page/tab. */
  function createLoaderController(options = {}) {
    const documentRef = options.documentRef ?? (typeof document !== "undefined" ? document : null);
    const windowRef = options.windowRef ?? (typeof window !== "undefined" ? window : null);
    const logger = options.logger ?? (typeof console !== "undefined" ? console : null);
    const notify = typeof options.notify === "function" ? options.notify : () => {};
    const config = Object.freeze({ ...DEFAULT_CONFIG, ...(options.config ?? {}) });
    let activeRun = null;
    let nextRunId = 0;
    let sequence = 0;
    let publicState = Object.freeze({ state: STATES.IDLE, runId: null, sequence: 0 });

    function getActiveRun() {
      return activeRun;
    }

    function emitState(state, details = {}) {
      sequence += 1;
      publicState = Object.freeze({
        state,
        runId: activeRun?.id ?? null,
        sequence,
        ...details
      });
      try {
        notify(publicState);
      } catch (error) {
        log(logger, "error", "Impossible de notifier le service worker.", error);
      }
    }

    function start() {
      if (activeRun) {
        return getState();
      }

      const controller = new AbortController();
      const run = {
        id: ++nextRunId,
        controller,
        signal: controller.signal,
        documentRef,
        windowRef,
        logger,
        config,
        getActiveRun,
        emitState,
        successfulProgresses: 0,
        noProgressAttempts: 0,
        progressCandidateSignature: null,
        progressCandidateSince: 0
      };
      activeRun = run;
      emitState(STATES.RUNNING, { displayed: null, total: null, productCount: 0 });
      log(logger, "info", `Démarrage de l’exécution #${run.id}.`);

      void runLoader(run)
        .then((result) => complete(run, result.snapshot, result.reason))
        .catch((error) => fail(run, error));

      return getState();
    }

    function stop() {
      const run = activeRun;
      if (!run) {
        return getState();
      }

      emitState(STATES.STOPPING, { reason: "Arrêt manuel demandé." });
      activeRun = null;
      run.controller.abort();
      emitState(STATES.IDLE, { reason: "Arrêt manuel." });
      log(logger, "info", "Arrêt manuel : aucune action future ne sera effectuée.");
      return getState();
    }

    function toggle() {
      return activeRun ? stop() : start();
    }

    function initialize() {
      if (!activeRun && publicState.state === STATES.IDLE && publicState.sequence === 0) {
        emitState(STATES.IDLE, { reason: "Prêt. Cliquez sur l’icône pour démarrer." });
      }
      return getState();
    }

    function getState() {
      return publicState;
    }

    function complete(run, snapshot, reason) {
      if (activeRun !== run) {
        return;
      }
      activeRun = null;
      run.controller.abort();
      const publicReason = reason === "no-control"
        ? "Le contrôle « Produits suivants » n’est plus proposé après progression."
        : reason ?? "Tous les produits sont chargés.";
      emitState(STATES.COMPLETED, { ...detailsFromSnapshot(snapshot), reason: publicReason });
      log(logger, "info", `Terminé : ${completionSummary(snapshot)}.`);
    }

    function fail(run, error) {
      if (activeRun !== run || isAbortError(error)) {
        return;
      }
      activeRun = null;
      run.controller.abort();
      const reason = errorMessage(error);
      emitState(STATES.ERROR, { reason });
      log(logger, "error", `Arrêté : ${reason}`, error);
    }

    return Object.freeze({
      initialize,
      start,
      stop,
      toggle,
      getState,
      isRunning: () => Boolean(activeRun)
    });
  }

  /** Runs one sequential load-more cycle at a time until completion or error. */
  async function runLoader(run) {
    if (!run.documentRef || !run.windowRef) {
      throw createLoaderError("Le contexte de la page Carrefour est indisponible.", "NO_PAGE_CONTEXT");
    }

    let contextUrl = currentUrl(run);
    let baseline = readPageSnapshot(run.documentRef, contextUrl);
    let contextFingerprint = baseline.contextFingerprint;

    let initial = await waitForControlOrCompletion(run, contextUrl, contextFingerprint, run.config.INITIAL_WAIT_TIMEOUT_MS);
    if (initial.kind === "context-changed") {
      baseline = await recoverFromContextChange(run, baseline);
      contextUrl = currentUrl(run);
      contextFingerprint = baseline.contextFingerprint;
      initial = await waitForControlOrCompletion(run, contextUrl, contextFingerprint);
    }
    if (initial.kind === "completed") {
      return { snapshot: initial.snapshot, reason: "La liste était déjà complète." };
    }

    baseline = initial.snapshot;
    contextFingerprint = baseline.contextFingerprint;

    for (let cycle = 0; cycle < run.config.MAX_CYCLES; cycle += 1) {
      assertRunActive(run, run.getActiveRun);

      const currentSnapshot = readPageSnapshot(run.documentRef, currentUrl(run));
      if (currentSnapshot.blockingNotice) {
        throw createLoaderError(currentSnapshot.blockingNotice, "BLOCKED");
      }
      if (currentUrl(run) !== contextUrl || currentSnapshot.contextFingerprint !== contextFingerprint) {
        log(run.logger, "info", "La recherche ou le DOM de résultats a changé ; réinitialisation de l’attente.");
        baseline = await recoverFromContextChange(run, baseline);
        contextUrl = currentUrl(run);
        contextFingerprint = baseline.contextFingerprint;
        run.noProgressAttempts = 0;
        continue;
      }
      if (isSnapshotComplete(currentSnapshot)) {
        return { snapshot: currentSnapshot, reason: "Le compteur indique que tous les produits sont affichés." };
      }

      const action = await waitForControlOrCompletion(run, contextUrl, contextFingerprint);
      if (action.kind === "context-changed") {
        baseline = await recoverFromContextChange(run, baseline);
        contextUrl = currentUrl(run);
        contextFingerprint = baseline.contextFingerprint;
        run.noProgressAttempts = 0;
        continue;
      }
      if (action.kind === "completed") {
        return { snapshot: action.snapshot, reason: action.reason ?? "Le contrôle de pagination a disparu après progression." };
      }

      const beforeClick = action.snapshot;
      await clickControl(run, beforeClick.button);
      run.progressCandidateSignature = null;
      run.progressCandidateSince = 0;

      let outcome;
      try {
        outcome = await waitForProgress(run, beforeClick, contextUrl);
      } catch (error) {
        if (error.code !== "TIMEOUT") {
          throw error;
        }
        run.noProgressAttempts += 1;
        log(run.logger, "warn", `Aucune progression confirmée après le clic (${run.noProgressAttempts}/${run.config.MAX_NO_PROGRESS_ATTEMPTS}).`);
        if (run.noProgressAttempts >= run.config.MAX_NO_PROGRESS_ATTEMPTS) {
          throw createLoaderError(`Aucune progression détectée après ${run.noProgressAttempts} tentative(s).`, "NO_PROGRESS");
        }
        await waitForDelay(run.windowRef, run.signal, run.config.BETWEEN_CYCLES_DELAY_MS);
        continue;
      }

      if (outcome.kind === "context-changed") {
        baseline = await recoverFromContextChange(run, baseline);
        contextUrl = currentUrl(run);
        contextFingerprint = baseline.contextFingerprint;
        run.noProgressAttempts = 0;
        continue;
      }

      run.noProgressAttempts = 0;
      if (outcome.kind === "progressed") {
        run.successfulProgresses += 1;
        baseline = outcome.snapshot;
        contextFingerprint = baseline.contextFingerprint;
        run.emitState(STATES.RUNNING, detailsFromSnapshot(baseline));
        log(run.logger, "info", `Progression confirmée : ${completionSummary(baseline)}.`);
        await waitForDelay(run.windowRef, run.signal, run.config.BETWEEN_CYCLES_DELAY_MS);
        continue;
      }

      return { snapshot: outcome.snapshot, reason: "Le compteur indique que tous les produits sont affichés." };
    }

    throw createLoaderError(`Le filet de sécurité de ${run.config.MAX_CYCLES} cycles a été atteint.`, "MAX_CYCLES");
  }

  return Object.freeze({
    PREFIX,
    STATES,
    DEFAULT_CONFIG,
    normalizeText,
    parseProductCounter,
    getAccessibleName,
    isVisibleElement,
    isDisabledControl,
    findNextProductsControl,
    readProductCounter,
    findProductContainer,
    getProductSnapshot,
    readPageSnapshot,
    detectBlockingNotice,
    isSnapshotComplete,
    hasProductProgress,
    createLoaderController,
    createLoaderError,
    isAbortError,
    errorMessage
  });
});
