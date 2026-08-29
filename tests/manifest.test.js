"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

test("les métadonnées publiques sont stables en 1.0.1", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));

  assert.equal(manifest.name, "Carrefour Select");
  assert.equal(packageJson.name, "carrefour-select");
  assert.equal(manifest.version, "1.0.1");
  assert.equal(packageJson.version, manifest.version);
  assert.equal(packageJson.private, true);
  assert.equal(manifest.homepage_url, "https://github.com/OshTekk/carrefour-select");
});

test("manifest.json est MV3, limité à Carrefour et sans permission superflue", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));

  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://www.carrefour.fr/*"]);
  assert.equal("permissions" in manifest, false);
  assert.equal("host_permissions" in manifest, false);
  assert.deepEqual(manifest.content_scripts[0].js, ["core.js", "product-tools.js", "toolbar.js", "content-script.js"]);
  assert.equal(manifest.background.service_worker, "service-worker.js");
});

test("tous les fichiers déclarés par le manifeste existent", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  const declaredFiles = [
    manifest.background.service_worker,
    ...manifest.content_scripts.flatMap((script) => script.js),
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon)
  ];

  for (const file of new Set(declaredFiles)) {
    assert.equal(fs.existsSync(path.join(projectRoot, file)), true, `Fichier absent : ${file}`);
  }
});

test("les scripts de développement exposent les contrôles de release attendus", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  for (const scriptName of ["test", "check", "audit", "build", "archive", "verify:dist", "ci"]) {
    assert.equal(typeof packageJson.scripts[scriptName], "string", `Script absent : ${scriptName}`);
  }
});

test("les icônes sont des PNG aux tailles annoncées", () => {
  const expectedSizes = { icon16: 16, icon32: 32, icon48: 48, icon128: 128 };
  for (const [basename, expectedSize] of Object.entries(expectedSizes)) {
    const content = fs.readFileSync(path.join(projectRoot, "icons", `${basename}.png`));
    assert.deepEqual([...content.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(content.readUInt32BE(16), expectedSize);
    assert.equal(content.readUInt32BE(20), expectedSize);
  }
});
