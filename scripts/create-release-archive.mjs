import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
const ZIP_LOCAL_HEADER_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const ZIP_END_SIGNATURE = 0x06054b50;
const UTF8_FLAG = 0x0800;
const ZIP_VERSION = 20;
const FIXED_DOS_TIME = 0;
const FIXED_DOS_DATE = 33;

function fail(message) {
  throw new Error(message);
}

function toArchivePath(relativePath) {
  return relativePath.split(path.sep).join("/");
}

async function listFiles(directory, relativeDirectory = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = path.join(relativeDirectory, entry.name);
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(absolutePath, relativePath));
    } else if (entry.isFile()) {
      files.push(toArchivePath(relativePath));
    }
  }
  return files;
}

function createCrc32Table() {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
}

const CRC32_TABLE = createCrc32Table();

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function makeLocalHeader(name, data) {
  const nameBytes = Buffer.from(name, "utf8");
  if (nameBytes.length > 0xffff || data.length > 0xffffffff) {
    fail(`ZIP32 limit exceeded for ${name}.`);
  }
  const header = Buffer.alloc(30 + nameBytes.length);
  header.writeUInt32LE(ZIP_LOCAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(ZIP_VERSION, 4);
  header.writeUInt16LE(UTF8_FLAG, 6);
  header.writeUInt16LE(0, 8); // STORE: deterministic and sufficient for this small package.
  header.writeUInt16LE(FIXED_DOS_TIME, 10);
  header.writeUInt16LE(FIXED_DOS_DATE, 12);
  header.writeUInt32LE(crc32(data), 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(nameBytes.length, 26);
  header.writeUInt16LE(0, 28);
  nameBytes.copy(header, 30);
  return header;
}

function makeCentralHeader(name, data, localOffset) {
  const nameBytes = Buffer.from(name, "utf8");
  if (nameBytes.length > 0xffff || data.length > 0xffffffff || localOffset > 0xffffffff) {
    fail(`ZIP32 limit exceeded for ${name}.`);
  }
  const header = Buffer.alloc(46 + nameBytes.length);
  header.writeUInt32LE(ZIP_CENTRAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(ZIP_VERSION, 4); // fixed creator version/platform
  header.writeUInt16LE(ZIP_VERSION, 6);
  header.writeUInt16LE(UTF8_FLAG, 8);
  header.writeUInt16LE(0, 10); // STORE
  header.writeUInt16LE(FIXED_DOS_TIME, 12);
  header.writeUInt16LE(FIXED_DOS_DATE, 14);
  header.writeUInt32LE(crc32(data), 16);
  header.writeUInt32LE(data.length, 20);
  header.writeUInt32LE(data.length, 24);
  header.writeUInt16LE(nameBytes.length, 28);
  header.writeUInt16LE(0, 30); // no extra field
  header.writeUInt16LE(0, 32); // no comment
  header.writeUInt16LE(0, 34); // disk number
  header.writeUInt16LE(0, 36); // internal attributes
  header.writeUInt32LE(0, 38); // fixed external attributes
  header.writeUInt32LE(localOffset, 42);
  nameBytes.copy(header, 46);
  return header;
}

function makeEndOfCentralDirectory(entryCount, centralSize, centralOffset) {
  if (entryCount > 0xffff || centralSize > 0xffffffff || centralOffset > 0xffffffff) {
    fail("The release archive exceeds the classic ZIP32 directory limits.");
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(ZIP_END_SIGNATURE, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entryCount, 8);
  end.writeUInt16LE(entryCount, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);
  return end;
}

async function createDeterministicArchive(sourceDirectory, outputFile) {
  const actualFiles = (await listFiles(sourceDirectory)).sort((left, right) => Buffer.from(left).compare(Buffer.from(right)));
  const expectedFiles = [...runtimeFiles].sort((left, right) => Buffer.from(left).compare(Buffer.from(right)));
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    fail(`Archive source allowlist mismatch. Expected ${expectedFiles.join(", ")}; got ${actualFiles.join(", ")}.`);
  }

  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const archivePath of actualFiles) {
    const data = await readFile(path.join(sourceDirectory, archivePath));
    const localHeader = makeLocalHeader(archivePath, data);
    localParts.push(localHeader, data);
    centralParts.push(makeCentralHeader(archivePath, data, localOffset));
    localOffset += localHeader.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = makeEndOfCentralDirectory(actualFiles.length, centralDirectory.length, localOffset);
  await mkdir(path.dirname(outputFile), { recursive: true });
  await writeFile(outputFile, Buffer.concat([...localParts, centralDirectory, end]));
}

async function main() {
  const sourceArgument = process.argv[2] ?? path.join("dist", "carrefour-select");
  const sourceDirectory = path.resolve(projectRoot, sourceArgument);
  const manifest = JSON.parse(await readFile(path.join(sourceDirectory, "manifest.json"), "utf8"));
  const outputArgument = process.argv[3] ?? path.join("dist", `carrefour-select-v${manifest.version}.zip`);
  const outputFile = path.resolve(projectRoot, outputArgument);
  try {
    await stat(sourceDirectory);
  } catch (error) {
    fail(`Archive source does not exist: ${sourceDirectory} (${error.message}).`);
  }
  await createDeterministicArchive(sourceDirectory, outputFile);
  console.log(`Deterministic release archive ready: ${path.relative(projectRoot, outputFile)}`);
}

main().catch((error) => {
  console.error(`Deterministic archive failed: ${error.message}`);
  process.exitCode = 1;
});
