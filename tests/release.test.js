"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const runtimeFiles = [
  "manifest.json",
  "service-worker.js",
  "core.js",
  "product-tools.js",
  "toolbar.js",
  "content-script.js",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png"
];

function listFiles(directory, relativeDirectory = "") {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relativePath = path.join(relativeDirectory, entry.name);
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(absolutePath, relativePath));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files;
}

test("les fichiers runtime de la source sont présents et les fichiers de développement restent hors allowlist", () => {
  for (const relativePath of runtimeFiles) {
    assert.equal(fs.existsSync(path.join(projectRoot, relativePath)), true, `Runtime absent : ${relativePath}`);
  }
  for (const relativePath of ["README.md", "README.fr.md", "LICENSE", "tests", "scripts"]) {
    assert.equal(fs.existsSync(path.join(projectRoot, relativePath)), true, `Fichier public absent : ${relativePath}`);
  }
});

test("le build produit exactement un package Chrome minimal", () => {
  const buildScript = path.join(projectRoot, "scripts", "build-release.mjs");
  const result = spawnSync(process.execPath, [buildScript], {
    cwd: projectRoot,
    encoding: "utf8"
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

  const distRoot = path.join(projectRoot, "dist", "carrefour-select");
  assert.deepEqual(listFiles(distRoot).sort(), runtimeFiles.sort());
  for (const forbidden of ["tests", "docs", ".github", "README.md", "LICENSE", "package.json"]) {
    assert.equal(fs.existsSync(path.join(distRoot, forbidden)), false, `Fichier dev présent dans dist : ${forbidden}`);
  }
});

test("le runtime ne contient pas de capability réseau ou de code distant", () => {
  const source = runtimeFiles
    .filter((relativePath) => relativePath.endsWith(".js"))
    .map((relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), "utf8"))
    .join("\n");

  assert.doesNotMatch(source, /\bfetch\s*\(/iu);
  assert.doesNotMatch(source, /\bXMLHttpRequest\b/u);
  assert.doesNotMatch(source, /\bWebSocket\b/u);
  assert.doesNotMatch(source, /\beval\s*\(/iu);
  assert.doesNotMatch(source, /<script[^>]+src\s*=\s*["']https?:/iu);
});

test("les documents publics ne contiennent ni ancien nom ni chemin personnel", () => {
  const publicText = ["README.md", "README.fr.md", "PRIVACY.md", "SECURITY.md", "CONTRIBUTING.md", "CHANGELOG.md"]
    .map((relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), "utf8"))
    .join("\n");

  assert.doesNotMatch(publicText, /Carrefour\s+Auto\s+Loader|carrefour-auto-loader/iu);
  assert.doesNotMatch(publicText, /(?:\/Users\/|Documents\/Codex)/iu);
});

test("la source ne contient pas de données réseau ou de page sauvegardée", () => {
  const files = fs.readdirSync(projectRoot, { recursive: true });
  assert.equal(files.some((file) => /\.(?:html?|har|ndjson)$/iu.test(file)), false);
  assert.equal(files.some((file) => /(?:cookies?|snapshot|dump)\.json$/iu.test(file)), false);
});
