#!/usr/bin/env node
// Bakes reaction animations into VRMA 1.0 files.
//
//   node scripts/bake-animations.mjs           # write public/animations/reaction_*.vrma
//   node scripts/bake-animations.mjs --check   # fail if the committed files are stale
//   node scripts/bake-animations.mjs --verify  # also re-load every file through
//                                              # @pixiv/three-vrm-animation and compare
//
// Sources are raw Mixamo-derived BVH files and pre-made VRMA files, listed in
// scripts/anim-bake.config.mjs. The output uses a flat node graph with identity
// rest transforms, so the values stored in the file are already normalized-VRM
// rotations: the runtime loader passes them to bones unchanged (and mirrors
// them for VRM 0.x models itself). Hips translation is normalized to a unit hip
// height, exactly like a VRMA authored for a 1.0 rig.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { BVHLoader } from "three/examples/jsm/loaders/BVHLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMAnimationLoaderPlugin } from "@pixiv/three-vrm-animation";
import { VRMHumanBoneList, VRMHumanBoneParentMap } from "@pixiv/three-vrm";
import { CLIPS, OUTPUT_DIR, PACK_ROOT } from "./anim-bake.config.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FPS = 30;
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const RAD2DEG = 180 / Math.PI;

const THUMB_MAP = {
  leftThumbProximal: "leftThumbMetacarpal",
  leftThumbIntermediate: "leftThumbProximal",
  rightThumbProximal: "rightThumbMetacarpal",
  rightThumbIntermediate: "rightThumbProximal",
};

const HUMAN_BONES = new Set(VRMHumanBoneList);

// ---------------------------------------------------------------------------
// GLB reading
// ---------------------------------------------------------------------------

function parseGlb(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new Error("not a GLB file");
  if (view.getUint32(4, true) !== 2) throw new Error("unsupported GLB version");
  const length = Math.min(view.getUint32(8, true), buffer.byteLength);
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset + 8 <= length) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const data = buffer.subarray(offset + 8, offset + 8 + chunkLength);
    if (chunkType === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(data));
    else if (chunkType === CHUNK_BIN) bin = data;
    offset += 8 + chunkLength;
  }
  if (!json || !bin) throw new Error("GLB is missing its JSON or BIN chunk");
  return { json, bin };
}

const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function readAccessor(json, bin, index, cache) {
  if (cache?.has(index)) return cache.get(index);
  const accessor = json.accessors[index];
  if (!accessor) throw new Error(`unknown accessor ${index}`);
  if (accessor.sparse) throw new Error("sparse accessors are not supported");
  if (accessor.componentType !== 5126) {
    throw new Error(`unsupported componentType ${accessor.componentType}`);
  }
  const components = TYPE_SIZE[accessor.type];
  if (!components) throw new Error(`unsupported accessor type ${accessor.type}`);
  const out = new Float32Array(accessor.count * components);
  const bufferView = accessor.bufferView != null ? json.bufferViews[accessor.bufferView] : null;
  if (!bufferView) {
    cache?.set(index, out);
    return out;
  }
  const start = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = bufferView.byteStride ?? components * 4;
  const view = new DataView(bin.buffer, bin.byteOffset + start);
  for (let i = 0; i < accessor.count; i += 1) {
    for (let c = 0; c < components; c += 1) {
      out[i * components + c] = view.getFloat32(i * stride + c * 4, true);
    }
  }
  cache?.set(index, out);
  return out;
}

function buildNodeWorlds(json) {
  const nodes = json.nodes ?? [];
  const parentOf = new Array(nodes.length).fill(-1);
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parentOf[child] = index;
  });
  const worlds = new Array(nodes.length);
  const localMatrix = (node) => {
    if (node.matrix) return new Matrix4().fromArray(node.matrix);
    return new Matrix4().compose(
      new Vector3().fromArray(node.translation ?? [0, 0, 0]),
      new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
      new Vector3().fromArray(node.scale ?? [1, 1, 1]),
    );
  };
  const getWorld = (index) => {
    if (worlds[index]) return worlds[index];
    const local = localMatrix(nodes[index]);
    if (parentOf[index] >= 0) local.premultiply(getWorld(parentOf[index]));
    worlds[index] = local;
    return local;
  };
  nodes.forEach((_, index) => getWorld(index));
  return { worlds, parentOf };
}

// ---------------------------------------------------------------------------
// Keyframe sampling
// ---------------------------------------------------------------------------

const _quatA = new Quaternion();
const _quatB = new Quaternion();
const _quatOut = new Quaternion();

function sampleTrack(track, time, out) {
  const size = track.getValueSize();
  const times = track.times;
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  if (lo >= times.length - 1) {
    for (let c = 0; c < size; c += 1) out[c] = track.values[lo * size + c];
    return;
  }
  const next = lo + 1;
  const span = times[next] - times[lo];
  const alpha = span > 0 ? (time - times[lo]) / span : 0;
  if (size === 4) {
    _quatA.fromArray(track.values, lo * 4);
    _quatB.fromArray(track.values, next * 4);
    _quatOut.copy(_quatA).slerp(_quatB, alpha);
    _quatOut.toArray(out);
  } else {
    for (let c = 0; c < size; c += 1) {
      const a = track.values[lo * size + c];
      const b = track.values[next * size + c];
      out[c] = a + (b - a) * alpha;
    }
  }
}

function sampleAccessorSampler(json, bin, sampler, time, components, cache, out) {
  const interpolation = sampler.interpolation ?? "LINEAR";
  if (interpolation !== "LINEAR" && interpolation !== "STEP") {
    throw new Error(`unsupported interpolation "${interpolation}"`);
  }
  const input = readAccessor(json, bin, sampler.input, cache);
  const output = readAccessor(json, bin, sampler.output, cache);
  let lo = 0;
  let hi = input.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (input[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  if (lo >= input.length - 1) {
    for (let c = 0; c < components; c += 1) out[c] = output[lo * components + c];
    return out;
  }
  const next = lo + 1;
  const span = input[next] - input[lo];
  const alpha = interpolation === "STEP" || span <= 0 ? 0 : (time - input[lo]) / span;
  if (components === 4) {
    _quatA.fromArray(output, lo * 4);
    _quatB.fromArray(output, next * 4);
    _quatOut.copy(_quatA).slerp(_quatB, alpha);
    _quatOut.toArray(out);
  } else {
    for (let c = 0; c < components; c += 1) {
      const a = output[lo * components + c];
      const b = output[next * components + c];
      out[c] = a + (b - a) * alpha;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Root calibration
// ---------------------------------------------------------------------------

function removeYaw(quaternion) {
  const twist = new Quaternion(0, quaternion.y, 0, quaternion.w);
  if (twist.lengthSq() < 1e-10) return;
  twist.normalize();
  quaternion.premultiply(twist.invert());
}

function calibrateRoot(clip, hipsQuats, frames) {
  const calibrate = clip.calibrate ?? clip.start;
  const refIndex = Math.min(
    frames - 1,
    Math.max(0, Math.round((calibrate - clip.start) * FPS)),
  );
  const quaternion = new Quaternion();
  const before = new Quaternion().fromArray(hipsQuats, refIndex * 4);
  const beforeEuler = new Euler().setFromQuaternion(before, "YXZ");

  if (clip.yaw === "perFrame") {
    for (let frame = 0; frame < frames; frame += 1) {
      quaternion.fromArray(hipsQuats, frame * 4);
      removeYaw(quaternion);
      quaternion.toArray(hipsQuats, frame * 4);
    }
  }

  // Remove the constant yaw and roll at the calibration frame, keep its pitch
  // (a natural forward lean). Left-multiplying by `correction` turns the whole
  // clip as a rigid body, so the animation itself is preserved.
  const reference = new Quaternion().fromArray(hipsQuats, refIndex * 4);
  const referenceEuler = new Euler().setFromQuaternion(reference, "YXZ");
  const pitchOnly = new Quaternion().setFromEuler(
    new Euler(referenceEuler.x, 0, 0, "YXZ"),
  );
  const correction = pitchOnly.multiply(reference.invert());

  for (let frame = 0; frame < frames; frame += 1) {
    quaternion.fromArray(hipsQuats, frame * 4);
    quaternion.premultiply(correction).normalize();
    quaternion.toArray(hipsQuats, frame * 4);
  }

  const after = new Quaternion().fromArray(hipsQuats, refIndex * 4);
  const afterEuler = new Euler().setFromQuaternion(after, "YXZ");

  return {
    refIndex,
    beforeYaw: beforeEuler.y * RAD2DEG,
    beforeRoll: beforeEuler.z * RAD2DEG,
    afterYaw: afterEuler.y * RAD2DEG,
    afterRoll: afterEuler.z * RAD2DEG,
  };
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

function frameCount(clip) {
  return Math.max(2, Math.round((clip.end - clip.start) * FPS) + 1);
}

function loadBvhSource(absPath) {
  const parsed = new BVHLoader().parse(readFileSync(absPath, "utf8"));
  const root = parsed.skeleton.bones[0];
  const rotations = new Map();
  let position = null;
  for (const track of parsed.clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    if (dot < 0) continue;
    const node = track.name.slice(0, dot);
    const property = track.name.slice(dot + 1);
    if (property === "quaternion" && track.getValueSize() === 4) {
      rotations.set(node, track);
    } else if (property === "position" && node === root.name && track.getValueSize() === 3) {
      position = track;
    }
  }
  if (!rotations.has("hips")) throw new Error("BVH has no hips rotation track");
  return { root, rotations, position };
}

function bakeBvh(clip, absPath) {
  const source = loadBvhSource(absPath);
  const frames = frameCount(clip);
  const bones = new Map();
  const sampled = new Map();

  for (const [sourceName, track] of source.rotations) {
    const name = THUMB_MAP[sourceName] ?? sourceName;
    if (!HUMAN_BONES.has(name)) continue;
    bones.set(name, new Float32Array(frames * 4));
    sampled.set(name, track);
  }
  if (!bones.has("hips")) throw new Error("no hips rotation after bone mapping");

  const hips = new Float32Array(frames * 3);
  const scratch = new Float32Array(4);
  const rest = source.root.position;
  const restY = Math.abs(rest.y) > 1e-3 ? rest.y : 1;
  const targetY = 1;
  const positionScratch = new Float32Array(3);
  const hipsTrack = source.position;

  for (let frame = 0; frame < frames; frame += 1) {
    const time = clip.start + frame / FPS;
    for (const [name, track] of sampled) {
      sampleTrack(track, time, scratch);
      const out = bones.get(name);
      _quatOut.fromArray(scratch).normalize().toArray(out, frame * 4);
    }
    if (hipsTrack) {
      sampleTrack(hipsTrack, time, positionScratch);
      hips[frame * 3] = (positionScratch[0] - rest.x) / restY;
      hips[frame * 3 + 1] = (positionScratch[1] * targetY) / restY;
      hips[frame * 3 + 2] = (positionScratch[2] - rest.z) / restY;
    } else {
      hips[frame * 3 + 1] = targetY;
    }
  }

  const before = measureDrift(hips, frames);
  const calibration = calibrateRoot(clip, bones.get("hips"), frames);
  constrainHips(hips, frames);

  return { frames, bones, hips, calibration, drift: before };
}

function bakeVrma(clip, absPath) {
  const buffer = readFileSync(absPath);
  const { json, bin } = parseGlb(buffer);
  const extension = json.extensions?.VRMC_vrm_animation;
  if (!extension) throw new Error("not a VRMA (missing VRMC_vrm_animation)");
  const animation = json.animations?.[0];
  if (!animation) throw new Error("VRMA has no animation");

  const nameToNode = new Map();
  for (const [name, bone] of Object.entries(extension.humanoid?.humanBones ?? {})) {
    if (bone?.node != null) nameToNode.set(name, bone.node);
  }
  const nodeToName = new Map([...nameToNode].map(([name, node]) => [node, name]));
  const hipsNode = nameToNode.get("hips");
  if (hipsNode == null) throw new Error("VRMA has no hips bone");

  const { worlds, parentOf } = buildNodeWorlds(json);
  const restRotations = new Map();
  for (const [name, node] of nameToNode) {
    if (!HUMAN_BONES.has(name)) continue;
    restRotations.set(
      name,
      new Quaternion().setFromRotationMatrix(
        new Matrix4().extractRotation(worlds[node]),
      ),
    );
  }
  const hipsParentWorld =
    parentOf[hipsNode] >= 0 ? worlds[parentOf[hipsNode]] : new Matrix4();
  const hipsParentRotation = new Quaternion().setFromRotationMatrix(
    new Matrix4().extractRotation(hipsParentWorld),
  );
  const hipsRest = new Vector3().setFromMatrixPosition(worlds[hipsNode]);
  const restY = hipsRest.y > 1e-3 ? hipsRest.y : 1;

  const channels = new Map();
  animation.channels.forEach((channel) => {
    const name = nodeToName.get(channel.target.node);
    if (!name || !HUMAN_BONES.has(name)) return;
    const key = `${name}:${channel.target.path}`;
    if (!channels.has(key)) {
      channels.set(key, animation.samplers[channel.sampler]);
    }
  });

  const parentRotation = (boneName) => {
    let parentName = VRMHumanBoneParentMap[boneName];
    while (parentName != null && !restRotations.has(parentName)) {
      parentName = VRMHumanBoneParentMap[parentName];
    }
    return parentName == null ? hipsParentRotation : restRotations.get(parentName);
  };

  const frames = frameCount(clip);
  const cache = new Map();
  const bones = new Map();
  const scratch4 = new Float32Array(4);
  const scratch3 = new Float32Array(3);
  const local = new Quaternion();
  const inverse = new Quaternion();

  for (const [name, node] of nameToNode) {
    const sampler = channels.get(`${name}:rotation`);
    if (!sampler || !HUMAN_BONES.has(name)) continue;
    const values = new Float32Array(frames * 4);
    const parent = parentRotation(name);
    inverse.copy(restRotations.get(name)).invert();
    for (let frame = 0; frame < frames; frame += 1) {
      const time = clip.start + frame / FPS;
      sampleAccessorSampler(json, bin, sampler, time, 4, cache, scratch4);
      local.fromArray(scratch4).normalize();
      local.premultiply(parent).multiply(inverse).normalize();
      local.toArray(values, frame * 4);
    }
    bones.set(name, values);
  }
  if (!bones.has("hips")) throw new Error("VRMA has no hips rotation track");

  const hips = new Float32Array(frames * 3);
  const hipsSampler = channels.get("hips:translation");
  const position = new Vector3();
  for (let frame = 0; frame < frames; frame += 1) {
    if (hipsSampler) {
      const time = clip.start + frame / FPS;
      sampleAccessorSampler(json, bin, hipsSampler, time, 3, cache, scratch3);
      position.fromArray(scratch3).applyMatrix4(hipsParentWorld);
      hips[frame * 3] = (position.x - hipsRest.x) / restY;
      hips[frame * 3 + 1] = position.y / restY;
      hips[frame * 3 + 2] = (position.z - hipsRest.z) / restY;
    } else {
      hips[frame * 3 + 1] = 1;
    }
  }

  const before = measureDrift(hips, frames);
  const calibration = calibrateRoot(clip, bones.get("hips"), frames);
  constrainHips(hips, frames);

  return { frames, bones, hips, calibration, drift: before };
}

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------

function measureDrift(hips, frames) {
  let maxX = 0;
  let maxZ = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let frame = 0; frame < frames; frame += 1) {
    maxX = Math.max(maxX, Math.abs(hips[frame * 3]));
    maxZ = Math.max(maxZ, Math.abs(hips[frame * 3 + 2]));
    minY = Math.min(minY, hips[frame * 3 + 1]);
    maxY = Math.max(maxY, hips[frame * 3 + 1]);
  }
  return { maxX, maxZ, minY, maxY };
}

function constrainHips(hips, frames) {
  for (let frame = 0; frame < frames; frame += 1) {
    hips[frame * 3] = 0;
    hips[frame * 3 + 2] = 0;
  }
}

// ---------------------------------------------------------------------------
// VRMA writing
// ---------------------------------------------------------------------------

function buildVrma(baked, id) {
  const order = VRMHumanBoneList.filter((name) => baked.bones.has(name));
  const nodeIndex = new Map(order.map((name, index) => [name, index]));
  const frames = baked.frames;
  const times = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) times[frame] = frame / FPS;

  const binParts = [];
  let binLength = 0;
  const bufferViews = [];
  const accessors = [];

  const pushBuffer = (data) => {
    const offset = binLength;
    const padding = (4 - (data.length % 4)) % 4;
    binParts.push(data);
    if (padding > 0) binParts.push(Buffer.alloc(padding));
    binLength += data.length + padding;
    return offset;
  };

  const pushAccessor = (values, components, type) => {
    const data = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    const byteOffset = pushBuffer(data);
    bufferViews.push({ buffer: 0, byteOffset, byteLength: data.length });
    const min = new Array(components).fill(Infinity);
    const max = new Array(components).fill(-Infinity);
    for (let i = 0; i < values.length; i += components) {
      for (let c = 0; c < components; c += 1) {
        const value = values[i + c];
        if (value < min[c]) min[c] = value;
        if (value > max[c]) max[c] = value;
      }
    }
    accessors.push({
      bufferView: bufferViews.length - 1,
      componentType: 5126,
      count: values.length / components,
      min,
      max,
      type,
    });
    return accessors.length - 1;
  };

  const timeAccessor = pushAccessor(times, 1, "SCALAR");
  const samplers = [];
  const channels = [];

  for (const name of order) {
    const output = pushAccessor(baked.bones.get(name), 4, "VEC4");
    samplers.push({ input: timeAccessor, output, interpolation: "LINEAR" });
    channels.push({
      sampler: samplers.length - 1,
      target: { node: nodeIndex.get(name), path: "rotation" },
    });
  }
  const hipsOutput = pushAccessor(baked.hips, 3, "VEC3");
  samplers.push({ input: timeAccessor, output: hipsOutput, interpolation: "LINEAR" });
  channels.push({
    sampler: samplers.length - 1,
    target: { node: nodeIndex.get("hips"), path: "translation" },
  });

  const nodes = order.map((name) =>
    name === "hips"
      ? { name, translation: [0, 1, 0] }
      : { name },
  );
  const humanBones = {};
  for (const name of order) humanBones[name] = { node: nodeIndex.get(name) };

  const gltf = {
    asset: { version: "2.0", generator: "vrm-app bake-animations" },
    extensionsUsed: ["VRMC_vrm_animation"],
    extensions: {
      VRMC_vrm_animation: {
        specVersion: "1.0",
        humanoid: { humanBones },
      },
    },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, index) => index) }],
    nodes,
    animations: [{ name: id, samplers, channels }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: binLength }],
  };

  return buildGlb(gltf, Buffer.concat(binParts));
}

function buildGlb(json, bin) {
  let jsonChunk = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPadding = (4 - (jsonChunk.length % 4)) % 4;
  if (jsonPadding > 0) {
    jsonChunk = Buffer.concat([jsonChunk, Buffer.alloc(jsonPadding, 0x20)]);
  }
  const binPadding = (4 - (bin.length % 4)) % 4;
  const binChunk = binPadding > 0 ? Buffer.concat([bin, Buffer.alloc(binPadding)]) : bin;
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(CHUNK_JSON, 16);
  jsonChunk.copy(out, 20);
  const binHeader = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, binHeader);
  out.writeUInt32LE(CHUNK_BIN, binHeader + 4);
  binChunk.copy(out, binHeader + 8);
  return out;
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

function loadWithPlugin(buffer) {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  const bytes = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  );
  return new Promise((resolvePromise, reject) => {
    loader.parse(bytes, "", resolvePromise, reject);
  });
}

async function verifyBuilt(id, buffer, baked) {
  const gltf = await loadWithPlugin(buffer);
  const animation = gltf.userData.vrmAnimations?.[0];
  if (!animation) throw new Error(`${id}: the loader produced no VRM animation`);
  const expectedDuration = (baked.frames - 1) / FPS;
  if (Math.abs(animation.duration - expectedDuration) > 1e-3) {
    throw new Error(
      `${id}: duration ${animation.duration} != ${expectedDuration}`,
    );
  }
  if (Math.abs(animation.restHipsPosition.y - 1) > 1e-3) {
    throw new Error(
      `${id}: rest hips y ${animation.restHipsPosition.y} != 1`,
    );
  }
  let maxRotationDiff = 0;
  for (const [name, values] of baked.bones) {
    const track = animation.humanoidTracks.rotation.get(name);
    if (!track) throw new Error(`${id}: missing rotation track for ${name}`);
    if (track.values.length !== values.length) {
      throw new Error(`${id}: ${name} track length mismatch`);
    }
    for (let i = 0; i < values.length; i += 1) {
      maxRotationDiff = Math.max(maxRotationDiff, Math.abs(track.values[i] - values[i]));
    }
  }
  const hipsTrack = animation.humanoidTracks.translation.get("hips");
  if (!hipsTrack) throw new Error(`${id}: missing hips translation track`);
  let maxHipsDiff = 0;
  for (let i = 0; i < baked.hips.length; i += 1) {
    maxHipsDiff = Math.max(maxHipsDiff, Math.abs(hipsTrack.values[i] - baked.hips[i]));
  }
  if (maxRotationDiff > 1e-4 || maxHipsDiff > 1e-4) {
    throw new Error(
      `${id}: loader round-trip mismatch (rotation ${maxRotationDiff}, hips ${maxHipsDiff})`,
    );
  }
  return { maxRotationDiff, maxHipsDiff };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = new Set(process.argv.slice(2));
const check = args.has("--check");
const verify = args.has("--verify");

if (args.has("--help") || args.has("-h")) {
  console.log(
    [
      "Usage: node scripts/bake-animations.mjs [--check] [--verify]",
      "  --check   compare generated files with the ones on disk",
      "  --verify  re-load every file through @pixiv/three-vrm-animation",
      "Env: ANIM_PACK_ROOT  path to VRM-Assets-Pack-For-Silly-Tavern",
    ].join("\n"),
  );
  process.exit(0);
}

mkdirSync(join(ROOT, OUTPUT_DIR), { recursive: true });

const header = [
  "id".padEnd(13),
  "src".padEnd(5),
  "dur".padStart(5),
  "frm".padStart(4),
  "size".padStart(7),
  "yaw".padStart(7),
  "roll".padStart(7),
  "driftX".padStart(7),
].join(" ");
console.log(header);
console.log("-".repeat(header.length));

const results = [];
let failures = 0;

for (const clip of CLIPS) {
  const rel = `${OUTPUT_DIR}/reaction_${clip.id}.vrma`;
  const abs = join(ROOT, rel);
  try {
    if (!(clip.end > clip.start)) throw new Error("end must be greater than start");
    const sourcePath = join(PACK_ROOT, clip.source);
    const baked = clip.source.endsWith(".bvh")
      ? bakeBvh(clip, sourcePath)
      : bakeVrma(clip, sourcePath);
    const buffer = buildVrma(baked, clip.id);
    const kind = clip.source.endsWith(".bvh") ? "bvh" : "vrma";

    let status = "";
    if (check) {
      let existing = null;
      try {
        existing = readFileSync(abs);
      } catch {
        existing = null;
      }
      if (!existing) {
        status = "MISSING";
        failures += 1;
      } else if (Buffer.compare(existing, buffer) !== 0) {
        status = "STALE";
        failures += 1;
      } else {
        status = "ok";
      }
    } else {
      writeFileSync(abs, buffer);
    }

    if (verify) {
      const diff = await verifyBuilt(clip.id, buffer, baked);
      if (diff.maxRotationDiff > 0 || diff.maxHipsDiff > 0) {
        status = `${status} verified`;
      }
    }

    results.push({ clip, buffer, baked, status });
    const calibration = baked.calibration;
    console.log(
      [
        clip.id.padEnd(13),
        kind.padEnd(5),
        (baked.frames / FPS).toFixed(2).padStart(5),
        String(baked.frames).padStart(4),
        `${(buffer.length / 1024).toFixed(0)}K`.padStart(7),
        `${calibration.beforeYaw.toFixed(0)}->${calibration.afterYaw.toFixed(1)}`.padStart(7),
        `${calibration.beforeRoll.toFixed(0)}->${calibration.afterRoll.toFixed(1)}`.padStart(7),
        baked.drift.maxX.toFixed(3).padStart(7),
        status,
      ].join(" "),
    );
  } catch (error) {
    failures += 1;
    console.log(`${clip.id.padEnd(13)} ERROR ${error.message}`);
  }
}

if (check && failures > 0) {
  console.error(`\n${failures} file(s) are stale. Run: node scripts/bake-animations.mjs`);
  process.exit(1);
}
if (!check) {
  console.log(`\nWrote ${results.length} file(s) to ${OUTPUT_DIR}`);
}
