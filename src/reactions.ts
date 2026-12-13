export const REACTION_IDS = [
  "happy",
  "surprised",
  "sad",
  "angry",
  "smug",
  "greeting",
  "wave",
  "peace",
  "show",
  "model",
  "spin",
  "shoot",
  "think",
  "neutral",
  "disagree",
  "notice",
  "curiosity",
  "embarrassed",
  "gratitude",
  "optimism",
  "pride",
  "relief",
] as const;

export type ReactionId = (typeof REACTION_IDS)[number];

export type ReactionPose = {
  headPitch: number;
  headRoll: number;
  chestPitch: number;
  nodAmplitude: number;
};

export const NEUTRAL_POSE: ReactionPose = {
  headPitch: 0,
  headRoll: 0,
  chestPitch: 0,
  nodAmplitude: 0,
};

const pose = (values: Partial<ReactionPose>): ReactionPose => ({
  ...NEUTRAL_POSE,
  ...values,
});

export type ReactionConfig = {
  expressions: string[];
  expressionWeight: number;
  animationUrl?: string;
  duration: number;
  gazeYaw: number;
  gazePitch: number;
  pose: ReactionPose;
};

export const REACTIONS: Record<ReactionId, ReactionConfig> = {
  happy: {
    expressions: ["happy"],
    expressionWeight: 0.85,
    duration: 2.1,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({ nodAmplitude: 0.045 }),
  },
  surprised: {
    expressions: ["surprised"],
    expressionWeight: 0.95,
    duration: 1.8,
    gazeYaw: 0,
    gazePitch: -9,
    pose: pose({ headPitch: -0.14 }),
  },
  sad: {
    expressions: ["sad", "lookDown"],
    expressionWeight: 0.85,
    duration: 2.8,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  angry: {
    expressions: ["angry"],
    expressionWeight: 0.85,
    animationUrl: "/animations/reaction_angry.vrma",
    duration: 3.9,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  smug: {
    expressions: ["relaxed"],
    expressionWeight: 0.6,
    duration: 3,
    gazeYaw: 12,
    gazePitch: -2,
    pose: pose({ headPitch: 0.02, headRoll: 0.06 }),
  },
  greeting: {
    expressions: ["happy"],
    expressionWeight: 0.85,
    animationUrl: "/animations/reaction_greeting.vrma",
    duration: 3.7,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  wave: {
    expressions: ["happy"],
    expressionWeight: 0.9,
    animationUrl: "/animations/reaction_wave.vrma",
    duration: 3.5,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  peace: {
    expressions: ["happy"],
    expressionWeight: 0.6,
    animationUrl: "/animations/reaction_peace.vrma",
    duration: 3,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  show: {
    expressions: ["happy"],
    expressionWeight: 0.45,
    animationUrl: "/animations/VRMA_01.vrma",
    duration: 3.4,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  model: {
    expressions: ["relaxed"],
    expressionWeight: 0.5,
    animationUrl: "/animations/VRMA_06.vrma",
    duration: 3,
    gazeYaw: 8,
    gazePitch: 0,
    pose: pose({ headRoll: 0.02 }),
  },
  spin: {
    expressions: ["happy"],
    expressionWeight: 0.5,
    animationUrl: "/animations/VRMA_05.vrma",
    duration: 2.8,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  shoot: {
    expressions: ["relaxed"],
    expressionWeight: 0.55,
    animationUrl: "/animations/VRMA_04.vrma",
    duration: 2.2,
    gazeYaw: 8,
    gazePitch: -2,
    pose: pose({ headRoll: -0.04 }),
  },
  think: {
    expressions: ["relaxed"],
    expressionWeight: 0.55,
    duration: 3.2,
    gazeYaw: -10,
    gazePitch: -8,
    pose: pose({ headPitch: -0.06, headRoll: 0.05, chestPitch: -0.01 }),
  },
  neutral: {
    expressions: [],
    expressionWeight: 0,
    duration: 0.6,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  // Full-body clips below are baked from the asset pack by
  // scripts/bake-animations.mjs. Durations are the clip length plus the fade
  // window, so the pose holds briefly before it blends back to idle.
  disagree: {
    expressions: ["angry"],
    expressionWeight: 0.4,
    animationUrl: "/animations/reaction_disagree.vrma",
    duration: 3,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  notice: {
    expressions: ["surprised"],
    expressionWeight: 0.5,
    animationUrl: "/animations/reaction_notice.vrma",
    duration: 4.3,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  curiosity: {
    expressions: ["relaxed"],
    expressionWeight: 0.45,
    animationUrl: "/animations/reaction_curiosity.vrma",
    duration: 4.3,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  embarrassed: {
    expressions: ["sad", "lookDown"],
    expressionWeight: 0.65,
    animationUrl: "/animations/reaction_embarrassed.vrma",
    duration: 5.5,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  gratitude: {
    expressions: ["happy"],
    expressionWeight: 0.7,
    animationUrl: "/animations/reaction_gratitude.vrma",
    duration: 3.1,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  optimism: {
    expressions: ["happy"],
    expressionWeight: 0.8,
    animationUrl: "/animations/reaction_optimism.vrma",
    duration: 2.9,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  pride: {
    expressions: ["relaxed"],
    expressionWeight: 0.6,
    animationUrl: "/animations/reaction_pride.vrma",
    duration: 2.4,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
  relief: {
    expressions: ["relaxed"],
    expressionWeight: 0.6,
    animationUrl: "/animations/reaction_relief.vrma",
    duration: 3.1,
    gazeYaw: 0,
    gazePitch: 0,
    pose: pose({}),
  },
};

export const REACTION_LABELS: Record<ReactionId, string> = {
  happy: "Joy",
  surprised: "Surprise",
  sad: "Sadness",
  angry: "Anger",
  smug: "Smirk",
  greeting: "Greeting",
  wave: "Wave",
  peace: "Peace / victory",
  show: "Shows off",
  model: "Model pose",
  spin: "Spin",
  shoot: "Finger gun",
  think: "Thoughtful",
  neutral: "Neutral",
  disagree: "Disagreement",
  notice: "Interest",
  curiosity: "Curiosity",
  embarrassed: "Embarrassment",
  gratitude: "Gratitude",
  optimism: "Optimism",
  pride: "Pride",
  relief: "Relief",
};

const ALIASES: Record<string, ReactionId> = {
  joy: "happy",
  glad: "happy",
  smile: "happy",
  wow: "surprised",
  shock: "surprised",
  sorrow: "sad",
  mad: "angry",
  smirk: "smug",
  cocky: "smug",
  hello: "wave",
  hi: "wave",
  waving: "wave",
  victory: "peace",
  sign: "peace",
  present: "show",
  display: "show",
  pose: "model",
  posing: "model",
  turn: "spin",
  twirl: "spin",
  rotate: "spin",
  finger_gun: "shoot",
  bang: "shoot",
  gun: "shoot",
  thinking: "think",
  ponder: "think",
  pensive: "think",
  idle: "neutral",
  normal: "neutral",
  disagreement: "disagree",
  disagreeing: "disagree",
  annoyance: "disagree",
  annoyed: "disagree",
  interest: "notice",
  interested: "notice",
  attentive: "notice",
  curious: "curiosity",
  embarrassment: "embarrassed",
  shame: "embarrassed",
  shy: "embarrassed",
  thanks: "gratitude",
  thank_you: "gratitude",
  grateful: "gratitude",
  hopeful: "optimism",
  hope: "optimism",
  salute: "optimism",
  proud: "pride",
  relieved: "relief",
  sigh: "relief",
};

export const REACTION_PROMPT_HINT = `At the end of every reply, add exactly one tag on its own line:
[[reaction:${REACTION_IDS[0]}]]

Allowed values:
${REACTION_IDS.map((id) => `${id} — ${REACTION_LABELS[id].toLowerCase()}`).join("\n")}

Choose the tag that matches the tone of the line: joy, surprise, sadness, anger, smugness, thoughtfulness, disagreement, interest, curiosity, embarrassment, gratitude, optimism, pride and relief should each get the matching tag. Use neutral only for calm, neutral lines. Always add the tag, even if it matches the previous one. Write nothing after the tag. The tag is not part of the visible reply.`;

export function normalizeReaction(value: string): ReactionId | null {
  const key = value.trim().toLowerCase();
  if ((REACTION_IDS as readonly string[]).includes(key)) {
    return key as ReactionId;
  }
  return ALIASES[key] ?? null;
}

export function parseReaction(raw: string): {
  text: string;
  reaction?: ReactionId;
} {
  const match = raw.match(/\[\[reaction:\s*([a-z][a-z0-9_-]*)\s*\]\]\s*$/i);
  if (!match || match.index === undefined) {
    return { text: raw.trim() };
  }
  const reaction = normalizeReaction(match[1]);
  const text = raw.slice(0, match.index).trimEnd();
  return reaction ? { text, reaction } : { text };
}
