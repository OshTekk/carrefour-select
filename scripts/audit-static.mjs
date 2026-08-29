import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeFiles = [
  "manifest.json",
  "package.json",
  "service-worker.js",
  "core.js",
  "product-tools.js",
  "toolbar.js",
  "content-script.js"
];
const manifestRuntimeFiles = [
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
const forbiddenRuntimePatterns = [
  ["network fetch", /\bfetch\s*\(/iu],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/u],
  ["WebSocket", /\bWebSocket\b/u],
  ["dynamic eval", /\beval\s*\(/iu],
  ["dynamic Function", /\bnew\s+Function\b/iu],
  ["dynamic HTML injection", /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/iu],
  ["document.write", /\bdocument\.write\s*\(/iu],
  ["clipboard read permission", /clipboardRead/iu],
  ["remote script", /<script[^>]+src\s*=\s*["']https?:/iu],
  ["authorization header", /\bAuthorization\s*:/u],
  ["bearer token", /\bBearer\s+[A-Za-z0-9._~-]+/u]
];
const forbiddenPublicPatterns = [
  ["personal absolute path", /(?:\/Users\/|C:\\\\Users\\\\)/u],
  ["personal workspace reference", /Documents\/Codex/iu],
  ["local machine or store reference", /(?:localhost|Rennes\s+Cesson|mission-extension-chrome-carrefour-auto-loader)/iu],
  ["old project name", /Carrefour\s+Auto\s+Loader|carrefour-auto-loader/iu],
  ["private page dump marker", /Translated Report|pasted-text|cookies?\.json|localStorage\.json/iu]
];
const forbiddenPersonalPatterns = [
  ["personal absolute path", /(?:\/Users\/|C:\\\\Users\\\\)/u],
  ["personal workspace reference", /Documents\/Codex/iu],
  ["local machine or store reference", /(?:localhost|Rennes\s+Cesson|mission-extension-chrome-carrefour-auto-loader)/iu]
];

function fail(message) {
  throw new Error(message);
}

async function readJson(relativePath) {
  try {
    return JSON.parse(await readFile(path.join(projectRoot, relativePath), "utf8"));
  } catch (error) {
    fail(`Cannot read valid JSON ${relativePath}: ${error.message}`);
  }
}

async function exists(relativePath) {
  try {
    await stat(path.join(projectRoot, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function walk(directory, relativeDirectory = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }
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

function assertCarrefourMatches(manifest) {
  const matches = manifest.content_scripts?.flatMap((script) => script.matches ?? []) ?? [];
  if (matches.length === 0 || matches.some((match) => !/^https:\/\/www\.carrefour\.fr\/\*$/u.test(match))) {
    fail("The manifest must match exactly https://www.carrefour.fr/* and no other host.");
  }
}

async function main() {
  const manifest = await readJson("manifest.json");
  const packageJson = await readJson("package.json");

  if (manifest.manifest_version !== 3) {
    fail("manifest_version must be 3.");
  }
  if (manifest.name !== "Carrefour Select" || packageJson.name !== "carrefour-select") {
    fail("Public extension/package names are not normalized to Carrefour Select.");
  }
  if (packageJson.version !== manifest.version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(manifest.version)) {
    fail("Manifest and package versions must agree and use a semantic version.");
  }
  if ("permissions" in manifest || "host_permissions" in manifest) {
    fail("No runtime permissions are allowed in the public manifest.");
  }
  assertCarrefourMatches(manifest);

  const declared = [
    manifest.background?.service_worker,
    ...(manifest.content_scripts ?? []).flatMap((script) => script.js ?? []),
    ...Object.values(manifest.icons ?? {}),
    ...Object.values(manifest.action?.default_icon ?? {})
  ].filter(Boolean);
  for (const relativePath of new Set(declared)) {
    if (!(await exists(relativePath))) {
      fail(`Manifest references missing file: ${relativePath}`);
    }
  }
  for (const relativePath of manifestRuntimeFiles) {
    if (!(await exists(relativePath))) {
      fail(`Runtime file is missing: ${relativePath}`);
    }
  }

  for (const relativePath of runtimeFiles) {
    const source = await readFile(path.join(projectRoot, relativePath), "utf8");
    for (const [label, pattern] of forbiddenRuntimePatterns) {
      if (pattern.test(source)) {
        fail(`${label} pattern found in ${relativePath}.`);
      }
    }
  }

  // Tooling and tests contain the forbidden patterns as assertions. Scan the
  // shippable/public material here; the runtime files were audited above and
  // the tests exercise this policy separately.
  const publicFiles = (await walk(projectRoot)).filter((relativePath) => (
    !relativePath.startsWith(`scripts${path.sep}`) && !relativePath.startsWith(`tests${path.sep}`)
  ));
  for (const relativePath of publicFiles) {
    const absolutePath = path.join(projectRoot, relativePath);
    const source = await readFile(absolutePath, "utf8").catch(() => "");
    for (const [label, pattern] of forbiddenPublicPatterns) {
      if (pattern.test(`${relativePath}\n${source}`)) {
        fail(`${label} found in ${relativePath}.`);
      }
    }
    if (/\.(?:html?|har|ndjson)$/iu.test(relativePath) || /(?:dump|snapshot|session|cookies?)/iu.test(path.basename(relativePath))) {
      fail(`Raw page/session artifact is not allowed in the public tree: ${relativePath}.`);
    }
  }

  // These patterns must be absent everywhere, including tooling and tests.
  // They do not occur in the audit expressions themselves, so this pass does
  // not need the source exclusions used for the old-name assertion above.
  for (const relativePath of await walk(projectRoot)) {
    if (relativePath === path.join("scripts", "audit-static.mjs")) {
      continue;
    }
    const source = await readFile(path.join(projectRoot, relativePath), "utf8").catch(() => "");
    for (const [label, pattern] of forbiddenPersonalPatterns) {
      if (pattern.test(`${relativePath}\n${source}`)) {
        fail(`${label} found in ${relativePath}.`);
      }
    }
  }

  console.log("Static audit passed: MV3 scope, permissions, runtime capabilities and public-tree hygiene are valid.");
}

main().catch((error) => {
  console.error(`Static audit failed: ${error.message}`);
  process.exitCode = 1;
});
