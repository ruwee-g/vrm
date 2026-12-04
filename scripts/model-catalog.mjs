#!/usr/bin/env node
// Hydrates the curated model catalog from the Hugging Face API.
//
// Edit SOURCE below when adding a tested model, then run:
//   node scripts/model-catalog.mjs
// CI can verify that the committed JSON is up to date with:
//   node scripts/model-catalog.mjs --check
//
// Every catalog file must be an LFS object so we can pin the commit and verify
// the exact SHA-256 the app downloads.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = join(ROOT, "src-tauri", "resources", "model-catalog.json");
const RUNNER_BUILD = 12774;

// Add tested models here. Keep `revision` pinned to the commit you tested; if
// it is omitted the script pins the current repository HEAD.
const SOURCE = [
  {
    id: "gemma-3-4b-qat",
    name: "Gemma 3 4B QAT",
    params: "4B",
    repo: "ggml-org/gemma-3-4b-it-qat-GGUF",
    revision: "bbcac0d065076c47042838c0675c602411b0dd4c",
    description: "Compact multilingual model with vision.",
    minRamGb: 8,
    vision: true,
    multilingual: true,
    contextLength: 131072,
    files: [{ id: "q4_0", quant: "Q4_0", file: "gemma-3-4b-it-qat-Q4_0.gguf" }],
    mmproj: "mmproj-model-f16-4B.gguf",
  },
];

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "vrmapp-model-catalog" },
  });
  if (!response.ok) {
    throw new Error(`GET ${url} failed: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

function requireLfs(entry, label) {
  if (!entry) {
    throw new Error(`${label} is missing from the repository tree`);
  }
  const size = entry.lfs?.size ?? entry.size;
  const sha256 = entry.lfs?.oid;
  if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`${label} is not a Hugging Face LFS object with a sha256`);
  }
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error(`${label} has an invalid size`);
  }
  return { size, sha256 };
}

async function hydrateFamily(family) {
  const model = await fetchJson(`https://huggingface.co/api/models/${family.repo}`);
  const revision = family.revision ?? model.sha;
  if (!revision) {
    throw new Error(`${family.repo} has no pinned revision`);
  }
  const tree = await fetchJson(
    `https://huggingface.co/api/models/${family.repo}/tree/${revision}?recursive=true`,
  );
  const byPath = new Map(tree.filter((entry) => entry.type === "file").map((entry) => [entry.path, entry]));

  const files = family.files.map((file) => {
    const { size, sha256 } = requireLfs(byPath.get(file.file), `${family.repo}/${file.file}`);
    return { id: file.id, quant: file.quant, file: file.file, size, sha256 };
  });

  let mmproj;
  if (family.mmproj) {
    const { size, sha256 } = requireLfs(byPath.get(family.mmproj), `${family.repo}/${family.mmproj}`);
    mmproj = { file: family.mmproj, size, sha256 };
  }

  return {
    id: family.id,
    name: family.name,
    params: family.params,
    repo: family.repo,
    revision,
    description: family.description,
    minRamGb: family.minRamGb,
    vision: Boolean(family.vision),
    multilingual: Boolean(family.multilingual),
    contextLength: family.contextLength,
    files,
    ...(mmproj ? { mmproj } : {}),
  };
}

function validate(catalog) {
  const familyIds = new Set();
  for (const family of catalog.families) {
    if (!family.id || familyIds.has(family.id)) {
      throw new Error(`Duplicate or empty family id: ${family.id}`);
    }
    familyIds.add(family.id);
    if (!family.files.length) {
      throw new Error(`${family.id} has no files`);
    }
    if (family.vision && !family.mmproj) {
      throw new Error(`${family.id} is marked as vision but has no mmproj`);
    }
    const fileIds = new Set();
    const quants = new Set();
    for (const file of family.files) {
      if (!file.id || fileIds.has(file.id)) {
        throw new Error(`${family.id} has a duplicate file id: ${file.id}`);
      }
      if (!file.quant || quants.has(file.quant)) {
        throw new Error(`${family.id} has a duplicate quant: ${file.quant}`);
      }
      if (!/^[0-9a-f]{64}$/.test(file.sha256)) {
        throw new Error(`${family.id}/${file.file} has an invalid sha256`);
      }
      if (!(file.size > 0)) {
        throw new Error(`${family.id}/${file.file} has an invalid size`);
      }
      fileIds.add(file.id);
      quants.add(file.quant);
    }
  }
}

async function main() {
  const check = process.argv.includes("--check");
  const families = [];
  for (const family of SOURCE) {
    families.push(await hydrateFamily(family));
  }
  const catalog = { version: 1, runnerBuild: RUNNER_BUILD, families };
  validate(catalog);

  const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
  if (check) {
    if (!existsSync(OUTPUT)) {
      throw new Error(`Missing ${OUTPUT}; run node scripts/model-catalog.mjs`);
    }
    const current = readFileSync(OUTPUT, "utf8");
    if (current !== serialized) {
      throw new Error("model-catalog.json is stale; run node scripts/model-catalog.mjs");
    }
    console.log(`model-catalog.json is up to date (${families.length} families).`);
    return;
  }

  writeFileSync(OUTPUT, serialized);
  console.log(`Wrote ${OUTPUT} (${families.length} families).`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
