import { cp, mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(projectRoot, "dist", "carrefour-select");
const runtimeFiles = [
  "manifest.json",
  "service-worker.js",
  "core.js",
  "product-tools.js",
  "toolbar.js",
  "content-script.js"
];
const runtimeDirectories = ["icons"];
const expectedFiles = [
  ...runtimeFiles,
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png"
];

function fail(message) {
  throw new Error(message);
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

async function main() {
  const manifest = JSON.parse(await readFile(path.join(projectRoot, "manifest.json"), "utf8"));
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, "package.json"), "utf8"));
  if (manifest.version !== packageJson.version || manifest.version !== "1.0.0") {
    fail("Manifest/package versions must agree at 1.0.0 before building.");
  }
  if (manifest.manifest_version !== 3 || "permissions" in manifest || "host_permissions" in manifest) {
    fail("The release manifest is not a minimal MV3 manifest.");
  }
  for (const relativePath of expectedFiles) {
    if (!(await exists(relativePath))) {
      fail(`Cannot build: source file is missing: ${relativePath}`);
    }
  }

  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(outputRoot, { recursive: true });
  for (const relativePath of runtimeFiles) {
    await cp(path.join(projectRoot, relativePath), path.join(outputRoot, relativePath));
  }
  for (const relativePath of runtimeDirectories) {
    await cp(path.join(projectRoot, relativePath), path.join(outputRoot, relativePath), { recursive: true });
  }

  const builtFiles = (await walk(outputRoot)).sort();
  const expectedSorted = [...expectedFiles].sort();
  if (JSON.stringify(builtFiles) !== JSON.stringify(expectedSorted)) {
    fail(`Unexpected release contents. Expected ${expectedSorted.join(", ")}; got ${builtFiles.join(", ")}.`);
  }

  console.log(`Release build ready: ${path.relative(projectRoot, outputRoot)}`);
}

main().catch((error) => {
  console.error(`Release build failed: ${error.message}`);
  process.exitCode = 1;
});
