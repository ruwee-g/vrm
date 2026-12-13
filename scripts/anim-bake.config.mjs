// Clip selection for `node scripts/bake-animations.mjs`.
//
// Sources are raw Mixamo-derived BVH clips and pre-made VRMA files from
// "VRM-Assets-Pack-For-Silly-Tavern". The bake normalizes every clip into a
// single VRMA 1.0 representation:
//
//   - 30 fps sampling, trimmed to [start, end] and shifted to t = 0
//   - rotations copied into normalized-VRM space (VRM 0.x mirroring is done
//     by the runtime loader, so assets stay in VRM 1.0 convention)
//   - hips translation normalized to a unit hip height and XZ-locked, so the
//     character reacts in place instead of drifting sideways
//   - root yaw / roll calibrated at `calibrate`, so the character faces the
//     camera instead of standing half-turned or leaning to one side
//
// `yaw: "perFrame"` removes the hips yaw on every frame (the body keeps
// facing forward while head and torso keep animating). Use it only for clips
// that are turned sideways for their whole duration.
//
// `calibrate` is an absolute source time in seconds (not relative to start).

export const PACK_ROOT =
  process.env.ANIM_PACK_ROOT ??
  "/Users/ruwee/Downloads/VRM-Assets-Pack-For-Silly-Tavern-main";

export const OUTPUT_DIR = "public/animations";

export const CLIPS = [
  {
    // A standing bow with a hand raised to the chest. The fork's
    // `greeting.vrma` is a kneel-to-stand motion and would drop the character
    // to a third of its height at the start of the clip, so it is not used.
    id: "greeting",
    source: "animation_nitral-fork/greeting2.vrma",
    start: 1.4,
    end: 4.6,
    calibrate: 1.6,
  },
  {
    // `action_greeting1.bvh` raises the right hand and swings it side to side.
    // (`greeting2.vrma` is the bow, `action_greeting.bvh` holds the hand above
    // the head while looking down.)
    id: "wave",
    source: "animation/action_greeting1.bvh",
    start: 0.5,
    end: 3.5,
    calibrate: 0.6,
  },
  {
    id: "peace",
    source: "animation_nitral-fork/peace sign.vrma",
    start: 0.4,
    end: 2.9,
    calibrate: 0.6,
  },
  {
    id: "angry",
    source: "animation/anger.bvh",
    start: 7.0,
    end: 10.4,
    calibrate: 7.2,
  },
  {
    id: "disagree",
    source: "animation/annoyance.bvh",
    start: 0.1,
    end: 2.6,
    calibrate: 0.3,
  },
  {
    id: "notice",
    source: "animation/curiosity.bvh",
    start: 0.2,
    end: 4.0,
    calibrate: 0.4,
  },
  {
    id: "curiosity",
    source: "animation/curiosity3.bvh",
    start: 0.2,
    end: 4.0,
    calibrate: 0.4,
    yaw: "perFrame",
  },
  {
    id: "embarrassed",
    source: "animation/embarrassment.bvh",
    start: 0.2,
    end: 5.2,
    calibrate: 0.4,
  },
  {
    id: "gratitude",
    source: "animation/gratitude.bvh",
    start: 0.1,
    end: 2.7,
    calibrate: 0.3,
  },
  {
    id: "optimism",
    source: "animation/optimism.bvh",
    start: 0.1,
    end: 2.5,
    calibrate: 0.3,
  },
  {
    id: "pride",
    source: "animation/pride.bvh",
    start: 0.1,
    end: 2.0,
    calibrate: 0.3,
  },
  {
    id: "relief",
    source: "animation/relief.bvh",
    start: 0.1,
    end: 2.7,
    calibrate: 0.3,
  },
];
