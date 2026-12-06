export const SCENE_IDS = [
  "home",
  "messenger",
  "cafe",
  "park",
  "city",
  "beach",
  "train",
] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export const TIME_OF_DAY_IDS = ["morning", "day", "evening", "night"] as const;
export type TimeOfDay = (typeof TIME_OF_DAY_IDS)[number];

export type ScenePreset = {
  id: SceneId;
  labelKey: `scene.${SceneId}`;
  /** Short place fragment used to compose the system prompt. */
  place: string;
};

export const DEFAULT_SCENE_ID: SceneId = "home";
export const DEFAULT_TIME_OF_DAY: TimeOfDay = "day";

export const TIME_OF_DAY_LABEL_KEY: Record<TimeOfDay, `scene.time.${TimeOfDay}`> = {
  morning: "scene.time.morning",
  day: "scene.time.day",
  evening: "scene.time.evening",
  night: "scene.time.night",
};

export const TIME_OF_DAY_PROMPT: Record<TimeOfDay, string> = {
  morning: "in the morning",
  day: "during the day",
  evening: "in the evening",
  night: "at night",
};

export const SCENES: Record<SceneId, ScenePreset> = {
  home: {
    id: "home",
    labelKey: "scene.home",
    place: "at home, same room",
  },
  messenger: {
    id: "messenger",
    labelKey: "scene.messenger",
    place: "texting in a messenger",
  },
  cafe: {
    id: "cafe",
    labelKey: "scene.cafe",
    place: "in a cozy cafe",
  },
  park: {
    id: "park",
    labelKey: "scene.park",
    place: "walking in a park",
  },
  city: {
    id: "city",
    labelKey: "scene.city",
    place: "walking in the city",
  },
  beach: {
    id: "beach",
    labelKey: "scene.beach",
    place: "on the beach",
  },
  train: {
    id: "train",
    labelKey: "scene.train",
    place: "on a train ride",
  },
};

export const SCENE_LIST: ScenePreset[] = SCENE_IDS.map((id) => SCENES[id]);
export const TIME_OF_DAY_LIST: TimeOfDay[] = [...TIME_OF_DAY_IDS];

export function isSceneId(value: unknown): value is SceneId {
  return typeof value === "string" && (SCENE_IDS as readonly string[]).includes(value);
}

export function normalizeSceneId(value: unknown): SceneId {
  return isSceneId(value) ? value : DEFAULT_SCENE_ID;
}

export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return (
    typeof value === "string" && (TIME_OF_DAY_IDS as readonly string[]).includes(value)
  );
}

export function normalizeTimeOfDay(value: unknown): TimeOfDay {
  return isTimeOfDay(value) ? value : DEFAULT_TIME_OF_DAY;
}

/** Home always uses the user's own background; other scenes use built-in gradients. */
export function sceneUsesCustomBackground(id: SceneId): boolean {
  return id !== "home";
}

const GRADIENTS: Record<SceneId, Record<TimeOfDay, string>> = {
  home: {
    // Not used (home keeps user's background), but kept as safe fallback.
    morning: "linear-gradient(180deg, #fff7ed 0%, #fdebd2 45%, #ead7c3 100%)",
    day: "linear-gradient(180deg, #f4f4f5 0%, #e7e5e4 100%)",
    evening: "linear-gradient(180deg, #f6dcc8 0%, #d7b8a5 45%, #9a7f86 100%)",
    night: "linear-gradient(180deg, #2b2f45 0%, #3a3448 45%, #1f2233 100%)",
  },
  messenger: {
    morning: "linear-gradient(180deg, #eaf4ff 0%, #eef3f8 45%, #dfe7f1 100%)",
    day: "linear-gradient(180deg, #dbeafe 0%, #e9edf3 38%, #d8dee8 100%)",
    evening: "linear-gradient(180deg, #d8dff5 0%, #d8dce8 40%, #bfc7da 100%)",
    night: "linear-gradient(180deg, #1f2a44 0%, #2a3146 45%, #171c2b 100%)",
  },
  cafe: {
    morning: "linear-gradient(180deg, #fff2d8 0%, #f7e4c8 40%, #e8cfa8 100%)",
    day: "linear-gradient(180deg, #fde8c8 0%, #f3d7b6 38%, #d8b48a 100%)",
    evening: "linear-gradient(180deg, #f0cfa8 0%, #d9a97a 40%, #8a5e4a 100%)",
    night: "linear-gradient(180deg, #4a342c 0%, #6b4a3a 35%, #2a1f1c 100%)",
  },
  park: {
    morning: "linear-gradient(180deg, #eaf9e6 0%, #d7efd4 40%, #bfe2bf 100%)",
    day: "linear-gradient(180deg, #d9f3d8 0%, #c7e8c8 35%, #9fcfa8 100%)",
    evening: "linear-gradient(180deg, #f3e0b8 0%, #cbd9a8 40%, #7fa07a 100%)",
    night: "linear-gradient(180deg, #1f3a2f 0%, #2f4a3a 45%, #16261f 100%)",
  },
  city: {
    morning: "linear-gradient(180deg, #f6efe6 0%, #e6d8cc 40%, #c9b8b0 100%)",
    day: "linear-gradient(180deg, #e6eef6 0%, #d4dbe6 40%, #b8c2d0 100%)",
    evening: "linear-gradient(180deg, #f3c6a5 0%, #c89ab0 40%, #6d6a93 100%)",
    night: "linear-gradient(180deg, #1a1f3a 0%, #3a2f5f 45%, #0f1426 100%)",
  },
  beach: {
    morning: "linear-gradient(180deg, #fff6d6 0%, #ffe9b8 35%, #bfeaf7 100%)",
    day: "linear-gradient(180deg, #cfefff 0%, #9fdcf5 40%, #f2d7a6 100%)",
    evening: "linear-gradient(180deg, #ffd2a6 0%, #f2a07a 40%, #6a8fb8 100%)",
    night: "linear-gradient(180deg, #123a5a 0%, #1f4f6a 45%, #0b1f33 100%)",
  },
  train: {
    morning: "linear-gradient(180deg, #f3efe8 0%, #e3ddd4 45%, #cfc6ba 100%)",
    day: "linear-gradient(180deg, #e8edf2 0%, #d4dbe3 45%, #b8c2cc 100%)",
    evening: "linear-gradient(180deg, #e8cbb3 0%, #c9b0a0 40%, #7f7a86 100%)",
    night: "linear-gradient(180deg, #2a2f3a 0%, #3a3f4a 45%, #191d26 100%)",
  },
};

export function sceneBackground(id: SceneId, time: TimeOfDay): string {
  return GRADIENTS[id][time];
}

export type ScenePrompt = {
  current: string;
  change?: string;
};

export function scenePrompt(
  id: SceneId,
  time: TimeOfDay,
  changed: boolean,
): ScenePrompt {
  const scene = SCENES[id];
  const when = TIME_OF_DAY_PROMPT[time];
  const setting = `${scene.place}, ${when}`;
  return changed
    ? { current: `Setting: ${setting}.`, change: `Setting changed: ${setting}.` }
    : { current: `Setting: ${setting}.` };
}
