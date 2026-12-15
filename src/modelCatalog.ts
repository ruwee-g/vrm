export const MODEL_DOWNLOAD_PROGRESS_EVENT = "model-download-progress";

export type InstalledFileState = {
  path: string;
  installed: boolean;
  valid: boolean;
  installedSize: number;
  partial: boolean;
  partialSize: number;
};

export type RecommendedQuant = InstalledFileState & {
  id: string;
  quant: string;
  file: string;
  size: number;
  sha256: string;
};

export type RecommendedMmproj = InstalledFileState & {
  file: string;
  size: number;
  sha256: string;
};

export type RecommendedSamplingDefaults = {
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  repeatPenalty: number;
  repeatLastN: number;
  presencePenalty: number;
  frequencyPenalty: number;
  maxTokens: number;
  seed: number;
};

export type RecommendedModelFamily = {
  id: string;
  name: string;
  params: string;
  repo: string;
  revision: string;
  description: string;
  minRamGb: number;
  vision: boolean;
  multilingual: boolean;
  uncensored: boolean;
  contextLength: number | null;
  recommendedSampling: RecommendedSamplingDefaults | null;
  files: RecommendedQuant[];
  mmproj: RecommendedMmproj | null;
  installed: boolean;
};

export type RecommendedModels = {
  version: number;
  runnerBuild: number;
  families: RecommendedModelFamily[];
};

export type ModelDownloadProgress = {
  familyId: string;
  file: string;
  label: string;
  loaded: number;
  total: number;
  percent: number;
  done: boolean;
  cancelled: boolean;
  error: string | null;
};

/** Smallest quant size in a family, used to order families by footprint. */
export function familySize(family: RecommendedModelFamily): number {
  return family.files.reduce(
    (smallest, file) => (smallest === 0 || file.size < smallest ? file.size : smallest),
    0,
  );
}

/** Families ordered by their smallest download, then by name. */
export function sortFamilies(
  families: readonly RecommendedModelFamily[],
): RecommendedModelFamily[] {
  return [...families].sort((left, right) => {
    const size = familySize(left) - familySize(right);
    if (size !== 0) return size;
    return left.name.localeCompare(right.name);
  });
}

/** Quants ordered by file size, smallest first. */
export function sortQuants(files: readonly RecommendedQuant[]): RecommendedQuant[] {
  return [...files].sort((left, right) => left.size - right.size);
}

export function familyById(
  families: readonly RecommendedModelFamily[],
  id: string,
): RecommendedModelFamily | null {
  return families.find((family) => family.id === id) ?? null;
}

export function quantById(
  family: RecommendedModelFamily,
  id: string,
): RecommendedQuant | null {
  return family.files.find((file) => file.id === id) ?? null;
}

/**
 * Find the catalog entry that owns an installed GGUF path. Paths are compared
 * exactly first, then by file name so a moved or normalised path still matches.
 */
export function findQuantByPath(
  families: readonly RecommendedModelFamily[],
  path: string,
): { family: RecommendedModelFamily; quant: RecommendedQuant } | null {
  const exact = matchQuant(families, (file) => file.path === path);
  if (exact) return exact;
  const name = path.split(/[\\/]/).pop() ?? path;
  return matchQuant(families, (file) => file.file === name);
}

function matchQuant(
  families: readonly RecommendedModelFamily[],
  predicate: (file: RecommendedQuant) => boolean,
): { family: RecommendedModelFamily; quant: RecommendedQuant } | null {
  for (const family of families) {
    const quant = family.files.find(predicate);
    if (quant) return { family, quant };
  }
  return null;
}

export type QuantTier = "compact" | "balanced" | "quality";

/**
 * Classify a quant inside its family by relative size. With a single quant we
 * return `balanced`; otherwise the smallest third is compact and the largest
 * third qualifies.
 */
export function quantTier(
  family: RecommendedModelFamily,
  quant: RecommendedQuant,
): QuantTier {
  const sizes = family.files.map((file) => file.size).sort((left, right) => left - right);
  if (sizes.length <= 1) return "balanced";
  const position = sizes.indexOf(quant.size);
  const ratio = position / (sizes.length - 1);
  if (ratio <= 1 / 3) return "compact";
  if (ratio >= 2 / 3) return "quality";
  return "balanced";
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** Human-readable byte size with one decimal for MB and above. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit >= 2 ? 1 : 0;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}
