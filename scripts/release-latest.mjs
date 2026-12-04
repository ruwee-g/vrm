import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith("--")) continue;
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      args[key.slice(2)] = true;
      continue;
    }
    args[key.slice(2)] = value;
    index += 1;
  }
  return args;
}

function listFiles(directory) {
  const result = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      result.push(...listFiles(path));
    } else {
      result.push(path);
    }
  }
  return result;
}

function findBySuffix(files, suffix) {
  return files.find((file) => file.endsWith(suffix));
}

// `gh release upload` turns spaces into dots when it creates release assets.
// Keep the manifest URL in sync with the name GitHub actually stores.
function assetName(file) {
  return basename(file).replaceAll(" ", ".");
}

function assetUrl(repo, tag, file) {
  return `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(
    assetName(file),
  )}`;
}

const args = parseArgs(process.argv.slice(2));
const tag = args.tag;
const version = args.version;
const output = args.output ?? "latest.json";
const repo = args.repo ?? "ruwee-g/vrm";
const macosDir = args["macos-dir"];
const windowsDir = args["windows-dir"];

if (!tag || !version || !macosDir || !windowsDir) {
  throw new Error(
    "Usage: node scripts/release-latest.mjs --tag <tag> --version <version> " +
      "--macos-dir <dir> --windows-dir <dir> [--output latest.json] [--notes text]",
  );
}

const macosFiles = listFiles(macosDir);
const windowsFiles = listFiles(windowsDir);

const macosTar = findBySuffix(macosFiles, ".app.tar.gz");
const macosSig = findBySuffix(macosFiles, ".app.tar.gz.sig");
const windowsExe = windowsFiles.find(
  (file) => file.endsWith(".exe") && !file.endsWith(".exe.sig"),
);
const windowsSig = findBySuffix(windowsFiles, ".exe.sig");

for (const [label, file] of [
  ["macOS updater archive", macosTar],
  ["macOS updater signature", macosSig],
  ["Windows installer", windowsExe],
  ["Windows updater signature", windowsSig],
]) {
  if (!file) throw new Error(`Missing ${label} in release artifacts`);
}

const notes = args.notes ?? "Alpha pre-release.";
const payload = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "darwin-aarch64": {
      signature: readFileSync(macosSig, "utf8").trim(),
      url: assetUrl(repo, tag, macosTar),
    },
    "windows-x86_64": {
      signature: readFileSync(windowsSig, "utf8").trim(),
      url: assetUrl(repo, tag, windowsExe),
    },
  },
};

writeFileSync(output, `${JSON.stringify(payload, null, 2)}\n`);
console.log(`Wrote ${output} for ${tag} (${version})`);
