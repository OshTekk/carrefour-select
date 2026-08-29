import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distRoot = path.join(projectRoot, "dist", "carrefour-select");
const expectedFiles = [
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
const forbiddenPatterns = [
  ["network fetch", /\bfetch\s*\(/iu],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/u],
  ["WebSocket", /\bWebSocket\b/u],
  ["dynamic eval", /\beval\s*\(/iu],
  ["dynamic HTML injection", /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/iu],
  ["document.write", /\bdocument\.write\s*\(/iu],
  ["remote script", /<script[^>]+src\s*=\s*["']https?:/iu],
  ["personal path", /(?:\/Users\/|C:\\\\Users\\\\|Documents\/Codex)/iu],
  ["old project name", /Carrefour\s+Auto\s+Loader|carrefour-auto-loader/iu]
];

function fail(message) {
  throw new Error(message);
}

async function walk(directory, relativeDirectory = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = path.join(relativeDirectory, entry.name);
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(absolutePath, relativePath));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files;
}

async function exists(relativePath) {
  try {
    await stat(path.join(distRoot, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, "package.json"), "utf8"));
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(distRoot, "manifest.json"), "utf8"));
  } catch (error) {
    fail(`Cannot read dist manifest; run npm run build first: ${error.message}`);
  }

  if (manifest.manifest_version !== 3 || manifest.name !== "Carrefour Select" || manifest.version !== packageJson.version) {
    fail("dist manifest metadata is inconsistent with the source package.");
  }
  if ("permissions" in manifest || "host_permissions" in manifest) {
    fail("dist must not request permissions or host permissions.");
  }
  const matches = manifest.content_scripts?.flatMap((script) => script.matches ?? []) ?? [];
  if (matches.length === 0 || matches.some((match) => match !== "https://www.carrefour.fr/*")) {
    fail("dist must target only https://www.carrefour.fr/*.");
  }

  const actualFiles = (await walk(distRoot)).sort();
  const expectedSorted = [...expectedFiles].sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedSorted)) {
    fail(`dist allowlist mismatch. Expected ${expectedSorted.join(", ")}; got ${actualFiles.join(", ")}.`);
  }
  for (const relativePath of expectedFiles) {
    if (!(await exists(relativePath))) {
      fail(`dist file is missing: ${relativePath}`);
    }
  }

  for (const relativePath of expectedFiles.filter((file) => file.endsWith(".js"))) {
    const source = await readFile(path.join(distRoot, relativePath), "utf8");
    for (const [label, pattern] of forbiddenPatterns) {
      if (pattern.test(source)) {
        fail(`${label} pattern found in dist/${relativePath}.`);
      }
    }
  }

  console.log("dist verification passed: runtime allowlist and manifest are release-ready.");
}

main().catch((error) => {
  console.error(`dist verification failed: ${error.message}`);
  process.exitCode = 1;
});
