"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function makeEvent() {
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

function makeWorkerHarness() {
  const calls = [];
  const chrome = {
    action: {
      onClicked: makeEvent(),
      setBadgeText: (details) => {
        calls.push({ method: "setBadgeText", details });
        return Promise.resolve();
      },
      setBadgeBackgroundColor: (details) => {
        calls.push({ method: "setBadgeBackgroundColor", details });
        return Promise.resolve();
      },
      setTitle: (details) => {
        calls.push({ method: "setTitle", details });
        return Promise.resolve();
      }
    },
    runtime: {
      onMessage: makeEvent(),
      onInstalled: makeEvent()
    },
    tabs: {
      onUpdated: makeEvent(),
      onRemoved: makeEvent(),
      sendMessage: async (tabId, message) => {
        calls.push({ method: "sendMessage", tabId, message });
        return { ok: true };
      }
    }
  };
  const context = vm.createContext({
    chrome,
    console: { log() {}, warn() {}, error() {} },
    Map,
    Object,
    Number,
    Promise
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
  vm.runInContext(source, context, { filename: "service-worker.js" });
  return { chrome, calls };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("le service worker relaie l’état et ignore un statut plus ancien", async () => {
  const harness = makeWorkerHarness();
  const sender = { tab: { id: 7 }, frameId: 0 };

  harness.chrome.runtime.onMessage.dispatch({
    type: "carrefour-select-status",
    pageInstanceId: "page-a",
    sequence: 1,
    state: "running"
  }, sender);
  harness.chrome.runtime.onMessage.dispatch({
    type: "carrefour-select-status",
    pageInstanceId: "page-a",
    sequence: 2,
    state: "completed"
  }, sender);
  harness.chrome.runtime.onMessage.dispatch({
    type: "carrefour-select-status",
    pageInstanceId: "page-a",
    sequence: 1,
    state: "error"
  }, sender);
  await flush();

  const badgeCalls = harness.calls.filter((call) => call.method === "setBadgeText");
  assert.deepEqual(badgeCalls.map((call) => call.details.text), ["ON", "OK"]);
  assert.equal(badgeCalls.at(-1).details.tabId, 7);
});

test("le clic de l’action est envoyé à l’onglet sans permission tabs étendue", async () => {
  const harness = makeWorkerHarness();
  const pending = harness.chrome.action.onClicked.dispatch({ id: 12 });
  await Promise.all(pending);
  await flush();

  const messageCall = harness.calls.find((call) => call.method === "sendMessage");
  assert.equal(messageCall.method, "sendMessage");
  assert.equal(messageCall.tabId, 12);
  assert.equal(messageCall.message.type, "carrefour-select-toggle");
});

test("un changement de page remet visuellement l’onglet à OFF", async () => {
  const harness = makeWorkerHarness();
  harness.chrome.tabs.onUpdated.dispatch(12, { status: "loading" });
  await flush();

  const badgeCall = harness.calls.find((call) => call.method === "setBadgeText");
  assert.equal(badgeCall.details.text, "OFF");
  assert.equal(badgeCall.details.tabId, 12);
});
