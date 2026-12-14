import * as THREE from 'three';
import {
  computeKayKitArmorProportions,
  inspectKayKitBoneHierarchy,
  type KayKitArmorProportions,
  type KayKitBoneAnchorMap,
  type KayKitCharacterMeasurement
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

export const ILLUSIONIST_HERO_SCALE_MULT = 1.48;

export interface IllusionistCoatFlap {
  group: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
  sideWeight: number;
  frontWeight: number;
}

export interface IllusionistBeltCharm {
  group: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
}

export interface MirrorFragmentHandle {
  group: THREE.Group;
  glassMesh: THREE.Mesh;
  glassMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
  runeRing: THREE.Mesh;
  runeMat: THREE.MeshStandardMaterial;
  moteMesh: THREE.Mesh;
  moteMat: THREE.MeshBasicMaterial;
  baseOrbitAngle: number;
  orbitRadius: number;
  baseHeight: number;
  phase: number;
  scaleMult: number;
}

export interface IllusionistFxHandles {
  mirrorOrbitRoot: THREE.Group;
  mirrors: MirrorFragmentHandle[];
  mirrorFocusAnchor: THREE.Object3D;
  coatFlaps: IllusionistCoatFlap[];
  beltCharms: IllusionistBeltCharm[];
  eyeIrisMat: THREE.MeshStandardMaterial;
  broochGemMat: THREE.MeshStandardMaterial;
  teamClothMat: THREE.MeshStandardMaterial;
  teamAccentMat: THREE.MeshStandardMaterial;
  handLAnchor: THREE.Object3D | null;
  handRAnchor: THREE.Object3D | null;
  castGlow: number;
  legBones: {
    upperLegL: THREE.Bone | null;
    lowerLegL: THREE.Bone | null;
    footL: THREE.Bone | null;
    upperLegR: THREE.Bone | null;
    lowerLegR: THREE.Bone | null;
    footR: THREE.Bone | null;
    hips: THREE.Bone | null;
  };
}

export interface IllusionistEquipmentResult {
  rightWeaponObject: THREE.Object3D;
  rightHandBone: THREE.Bone | null;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  armorGroups: THREE.Group[];
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>;
  proportions: KayKitArmorProportions;
  fxHandles: IllusionistFxHandles;
  arms: {
    upperArmR: THREE.Bone | null;
    lowerArmR: THREE.Bone | null;
    wristR: THREE.Bone | null;
    upperArmL: THREE.Bone | null;
    lowerArmL: THREE.Bone | null;
    wristL: THREE.Bone | null;
    chest: THREE.Bone | null;
    head: THREE.Bone | null;
  };
}

export interface IllusionistWalkPose {
  hipsPitch: number;
  hipsRollZ: number;
  hipsYawY: number;
  chestPitch: number;
  chestYaw: number;
  chestRoll: number;
  headPitch: number;
  headYaw: number;
  armRX: number;
  armRY: number;
  armRZ: number;
  forearmRX: number;
  wristRX: number;
  wristRY: number;
  wristRZ: number;
  armLX: number;
  armLY: number;
  armLZ: number;
  forearmLX: number;
  rigPitchX: number;
  rigRollZ: number;
  rigBobY: number;
  coatFlare: number;
}

export interface IllusionistActionPose {
  chestPitch: number;
  chestYaw: number;
  chestRoll: number;
  headPitch: number;
  headYaw: number;
  armRX: number;
  armRY: number;
  armRZ: number;
  forearmRX: number;
  wristRX: number;
  wristRY: number;
  wristRZ: number;
  armLX: number;
  armLY: number;
  armLZ: number;
  forearmLX: number;
  rigPitchX: number;
  rigYawY: number;
  rigRollZ: number;
  rigBobY: number;
  rigLungeZ: number;
  mirrorAimBlend: number;
  mirrorFanSpread: number;
  mirrorGlow: number;
  coatFlare: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(v: number): number {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function findBoneByNames(root: THREE.Object3D, patterns: string[]): THREE.Bone | null {
  const lowered = patterns.map((p) => p.toLowerCase());
  let found: THREE.Bone | null = null;
  root.traverse((obj) => {
    if (found) return;
    if ((obj as THREE.Bone).isBone) {
      const nl = (obj.name || '').toLowerCase();
      for (const p of lowered) {
        if (nl === p || nl.includes(p)) {
          found = obj as THREE.Bone;
          return;
        }
      }
    }
  });
  return found;
}

function measureMageBaseMetrics(
  clone: THREE.Object3D,
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>
): {
  proportions: KayKitArmorProportions;
  headCenter: THREE.Vector3;
  headSize: THREE.Vector3;
  chestCenterY: number;
} {
  clone.updateMatrixWorld(true);
  const allMeshes: THREE.Object3D[] = [];
  const headMeshes: THREE.Object3D[] = [];
  const torsoMeshes: THREE.Object3D[] = [];

  clone.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh && !(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    allMeshes.push(m);
    const nl = (m.name || '').toLowerCase();
    if (nl.includes('skull') || nl.includes('head') || nl.includes('jaw')) {
      headMeshes.push(m);
    } else if (nl.includes('body') || nl.includes('torso') || nl.includes('robe')) {
      torsoMeshes.push(m);
    }
  });

  const measureInBoneSpace = (
    objs: THREE.Object3D[],
    targetBone: THREE.Object3D | null
  ): THREE.Box3 | null => {
    if (!targetBone || objs.length === 0) return null;
    const invBone = new THREE.Matrix4().copy(targetBone.matrixWorld).invert();
    const box = new THREE.Box3();
    const pt = new THREE.Vector3();
    let hasAny = false;

    for (const o of objs) {
      const mesh = o as THREE.Mesh;
      const geo = mesh.geometry;
      if (!geo) continue;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox) continue;

      const relMat = new THREE.Matrix4().multiplyMatrices(invBone, mesh.matrixWorld);
      const b = geo.boundingBox;
      for (let xi = 0; xi < 2; xi++) {
        for (let yi = 0; yi < 2; yi++) {
          for (let zi = 0; zi < 2; zi++) {
            pt.set(
              xi === 0 ? b.min.x : b.max.x,
              yi === 0 ? b.min.y : b.max.y,
              zi === 0 ? b.min.z : b.max.z
            ).applyMatrix4(relMat);
            box.expandByPoint(pt);
            hasAny = true;
          }
        }
      }
    }
    return hasAny ? box : null;
  };

  const fullBox = measureInBoneSpace(allMeshes, clone);
  const fullSize = new THREE.Vector3(1.1, 2.35, 0.9);
  if (fullBox) fullBox.getSize(fullSize);
  const totalHeight = Math.max(1.8, Math.min(3.2, fullSize.y));

  const headBone = anchorMap.head?.bone || anchorMap.chest?.bone || clone;
  const headBox = measureInBoneSpace(headMeshes, headBone);
  const headSize = new THREE.Vector3(0.66, 0.68, 0.70);
  const headCenter = new THREE.Vector3(0, 0.42, 0);
  if (headBox) {
    headBox.getSize(headSize);
    headBox.getCenter(headCenter);
  }

  const chestBone = anchorMap.chest?.bone || anchorMap.spine?.bone || clone;
  const torsoBox = measureInBoneSpace(torsoMeshes.length > 0 ? torsoMeshes : allMeshes, chestBone);
  const torsoSize = new THREE.Vector3(0.80, 0.90, 0.68);
  const torsoCenter = new THREE.Vector3(0, -0.08, 0);
  if (torsoBox) {
    torsoBox.getSize(torsoSize);
    torsoBox.getCenter(torsoCenter);
  }

  let shoulderSpan = 0.56;
  if (anchorMap.upperArmL && anchorMap.upperArmR) {
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    anchorMap.upperArmL.bone.getWorldPosition(pL);
    anchorMap.upperArmR.bone.getWorldPosition(pR);
    chestBone.worldToLocal(pL);
    chestBone.worldToLocal(pR);
    const span = pL.distanceTo(pR);
    if (span > 0.08 && span < totalHeight) shoulderSpan = span;
  }

  const measurements: KayKitCharacterMeasurement = {
    totalHeight,
    headWidth: headSize.x,
    headHeight: headSize.y,
    headDepth: headSize.z,
    headCenterRelBoneY: headCenter.y,
    torsoWidth: torsoSize.x,
    torsoHeight: torsoSize.y,
    torsoDepth: torsoSize.z,
    shoulderSpan,
    waistWidth: torsoSize.x * 0.88,
    armRadius: 0.12
  };
  const proportions = computeKayKitArmorProportions(measurements);
  const chestCenterY = Math.max(0.02, Math.min(0.24, torsoBox ? torsoCenter.y + torsoSize.y * 0.14 : 0.11));

  return {
    proportions,
    headCenter,
    headSize,
    chestCenterY
  };
}

function createSculptedLimbGeo(
  topRx: number,
  topRz: number,
  botRx: number,
  botRz: number,
  height: number,
  radialSegs = 12,
  heightSegs = 3,
  midBulge = 0.0
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5);
    const bulge = 1 + midBulge * Math.sin(t * Math.PI);
    const rx = lerp(botRx, topRx, t) * bulge;
    const rz = lerp(botRz, topRz, t) * bulge;
    v.set(v.x * rx, v.y, v.z * rz);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tailored aristocratic masculine V-taper coat torso (broad shoulders, trim waist, crisp lapels).
 */
function createAristocraticCoatGeo(
  shoulderW: number,
  waistW: number,
  height: number,
  chestD: number,
  waistD: number
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, height, 14, 4);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5);
    const vTaper = Math.pow(t, 0.72);
    const rx = lerp(waistW * 0.5, shoulderW * 0.5, vTaper);
    const rz = lerp(waistD * 0.5, chestD * 0.5, Math.pow(t, 0.78));
    let z = v.z * rz;
    // Broad sculpted pectoral definition on upper chest
    if (v.z > 0.15 && t > 0.48 && t < 0.90) {
      const chestLift = Math.sin(((t - 0.48) / 0.42) * Math.PI);
      z += chestLift * chestD * 0.09;
    }
    v.set(v.x * rx, v.y, z);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tailored split coattail panel with pointed swallowtail hem.
 */
function createCoattailPanelGeo(
  topW: number,
  botW: number,
  height: number,
  depth: number,
  archCurve = 0.055
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, height, depth, 4, 5, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5);
    const w = lerp(botW, topW, Math.pow(t, 0.85));
    const swallowTip = (1 - t) * (1 - Math.min(1, Math.abs(v.x) * 1.8)) * 0.068;
    const curveZ = (1 - t) * archCurve - Math.abs(v.x) * 0.042;
    v.set(v.x * w, v.y - swallowTip, v.z + curveZ);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a sculpted 3D diamond/kite mirror shard geometry (beveled multi-facet pane).
 */
function createFacetedMirrorShardGeo(width: number, height: number, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Elongate top & taper bottom into an elegant royal kite-diamond mirror shard
    const yScaled = v.y > 0 ? v.y * height * 0.56 : v.y * height * 0.68;
    const xScaled = v.x * width * 0.52;
    const zScaled = v.z * thickness * 0.5;
    v.set(xScaled, yScaled, zScaled);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Upright, poised, charismatic walk & idle stance for Ilusionista.
 * Coattails sway cleanly with stride while boots remain clearly readable.
 */
export function computeIllusionistWalkPose(walkPhase: number, isMoving: boolean): IllusionistWalkPose {
  const s = Math.sin(walkPhase);
  const stride = Math.abs(s);

  if (!isMoving) {
    const breath = Math.sin(walkPhase * 0.45);
    return {
      hipsPitch: 0,
      hipsRollZ: 0,
      hipsYawY: 0,
      chestPitch: 0.01 + breath * 0.006,
      chestYaw: -0.06,
      chestRoll: 0,
      headPitch: -0.01 + breath * 0.005,
      headYaw: 0.05,
      armRX: -0.26 + breath * 0.02,
      armRY: -0.14,
      armRZ: -0.30,
      forearmRX: -0.44,
      wristRX: 0.10,
      wristRY: -0.12,
      wristRZ: -0.06,
      armLX: -0.18 - breath * 0.015,
      armLY: 0.16,
      armLZ: 0.28,
      forearmLX: -0.36,
      rigPitchX: 0.008,
      rigRollZ: 0,
      rigBobY: breath * 0.006,
      coatFlare: 0.04 + breath * 0.01
    };
  }

  return {
    hipsPitch: 0.018,
    hipsRollZ: s * 0.015,
    hipsYawY: -s * 0.028,
    chestPitch: 0.032,
    chestYaw: s * 0.036,
    chestRoll: -s * 0.012,
    headPitch: -0.022,
    headYaw: -s * 0.014,
    armRX: -0.22 + s * 0.14,
    armRY: -0.12,
    armRZ: -0.32,
    forearmRX: -0.38 + s * 0.08,
    wristRX: 0.08,
    wristRY: -0.10,
    wristRZ: -0.04,
    armLX: -0.18 - s * 0.16,
    armLY: 0.14,
    armLZ: 0.30,
    forearmLX: -0.34 - s * 0.08,
    rigPitchX: 0.022,
    rigRollZ: s * 0.014,
    rigBobY: stride * 0.014,
    coatFlare: 0.09 + stride * 0.05
  };
}

/**
 * Basic Attack Sequence ("Proyección de Espejos"):
 * Raises right hand smoothly to aim the floating mirror fragments forward in a fan,
 * projects a luminous energy bolt from the mirror focus, and glides back to orbital stance.
 */
export function computeIllusionistBasicAttackPose(attackProgress: number): IllusionistActionPose {
  const p = clamp01(attackProgress);

  if (p < 0.32) {
    const e = smoothstep01(p / 0.32);
    return {
      chestPitch: lerp(0.01, -0.01, e),
      chestYaw: lerp(-0.06, 0.18, e),
      chestRoll: lerp(0, -0.02, e),
      headPitch: lerp(-0.01, -0.02, e),
      headYaw: lerp(0.05, -0.12, e),
      armRX: lerp(-0.26, -0.96, e),
      armRY: lerp(-0.14, -0.10, e),
      armRZ: lerp(-0.30, -0.38, e),
      forearmRX: lerp(-0.44, -0.32, e),
      wristRX: lerp(0.10, 0.22, e),
      wristRY: lerp(-0.12, 0.16, e),
      wristRZ: lerp(-0.06, -0.08, e),
      armLX: lerp(-0.18, -0.38, e),
      armLY: lerp(0.16, 0.22, e),
      armLZ: lerp(0.28, 0.34, e),
      forearmLX: lerp(-0.36, -0.44, e),
      rigPitchX: 0.008,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.016, e),
      rigLungeZ: 0,
      mirrorAimBlend: e,
      mirrorFanSpread: e * 0.65,
      mirrorGlow: lerp(0.25, 1.05, e),
      coatFlare: lerp(0.04, 0.11, e)
    };
  }

  if (p < 0.62) {
    const e = smoothstep01((p - 0.32) / 0.30);
    const snap = Math.sin(e * Math.PI);
    return {
      chestPitch: lerp(-0.01, 0.018, e),
      chestYaw: lerp(0.18, -0.14, e),
      chestRoll: lerp(-0.02, 0.018, e),
      headPitch: -0.015,
      headYaw: lerp(-0.12, 0.08, e),
      armRX: lerp(-0.96, -1.24, snap),
      armRY: lerp(-0.10, 0.08, e),
      armRZ: lerp(-0.38, -0.22, e),
      forearmRX: lerp(-0.32, -0.14, e),
      wristRX: lerp(0.22, -0.14, e),
      wristRY: lerp(0.16, -0.18, e),
      wristRZ: -0.06,
      armLX: lerp(-0.38, -0.28, e),
      armLY: 0.20,
      armLZ: 0.32,
      forearmLX: -0.40,
      rigPitchX: 0.01,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.016 + snap * 0.012,
      rigLungeZ: 0,
      mirrorAimBlend: 1,
      mirrorFanSpread: 0.65 + snap * 0.45,
      mirrorGlow: 1.05 + snap * 0.75,
      coatFlare: 0.11 + snap * 0.06
    };
  }

  const e = smoothstep01((p - 0.62) / 0.38);
  return {
    chestPitch: lerp(0.018, 0.01, e),
    chestYaw: lerp(-0.14, -0.06, e),
    chestRoll: lerp(0.018, 0, e),
    headPitch: lerp(-0.015, -0.01, e),
    headYaw: lerp(0.08, 0.05, e),
    armRX: lerp(-0.96, -0.26, e),
    armRY: lerp(0.08, -0.14, e),
    armRZ: lerp(-0.22, -0.30, e),
    forearmRX: lerp(-0.14, -0.44, e),
    wristRX: lerp(-0.14, 0.10, e),
    wristRY: lerp(-0.18, -0.12, e),
    wristRZ: -0.06,
    armLX: lerp(-0.28, -0.18, e),
    armLY: lerp(0.20, 0.16, e),
    armLZ: lerp(0.32, 0.28, e),
    forearmLX: lerp(-0.40, -0.36, e),
    rigPitchX: 0.008,
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: lerp(0.016, 0, e),
    rigLungeZ: 0,
    mirrorAimBlend: 1 - e,
    mirrorFanSpread: lerp(0.65, 0, e),
    mirrorGlow: lerp(1.05, 0.25, e),
    coatFlare: lerp(0.11, 0.04, e)
  };
}

/**
 * Special Ability Sequence ("Espejismo"):
 * Sweeps both hands gracefully outward, separating all 4 mirror shards into an expansive
 * radiant refraction arc while projecting the illusory duplicate.
 */
export function computeIllusionistAbilityPose(abilityProgress: number): IllusionistActionPose {
  const p = clamp01(abilityProgress);

  if (p < 0.36) {
    const e = smoothstep01(p / 0.36);
    return {
      chestPitch: lerp(0.01, -0.02, e),
      chestYaw: lerp(-0.06, 0.08, e),
      chestRoll: 0,
      headPitch: lerp(-0.01, -0.04, e),
      headYaw: 0,
      armRX: lerp(-0.26, -1.28, e),
      armRY: lerp(-0.14, -0.12, e),
      armRZ: lerp(-0.30, -0.58, e),
      forearmRX: lerp(-0.44, -0.22, e),
      wristRX: lerp(0.10, 0.24, e),
      wristRY: lerp(-0.12, 0.18, e),
      wristRZ: -0.05,
      armLX: lerp(-0.18, -1.24, e),
      armLY: lerp(0.16, 0.12, e),
      armLZ: lerp(0.28, 0.58, e),
      forearmLX: lerp(-0.36, -0.22, e),
      rigPitchX: 0.006,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.036, e),
      rigLungeZ: 0,
      mirrorAimBlend: e,
      mirrorFanSpread: e * 1.25,
      mirrorGlow: lerp(0.30, 1.85, e),
      coatFlare: lerp(0.04, 0.20, e)
    };
  }

  if (p < 0.66) {
    const t = (p - 0.36) / 0.30;
    const pulse = Math.sin(t * Math.PI);
    return {
      chestPitch: -0.02 + pulse * 0.02,
      chestYaw: 0.08 * (1 - t),
      chestRoll: 0,
      headPitch: -0.04 + pulse * 0.02,
      headYaw: 0,
      armRX: -1.28 - pulse * 0.12,
      armRY: -0.12,
      armRZ: -0.58 - pulse * 0.12,
      forearmRX: -0.22,
      wristRX: 0.24 - pulse * 0.12,
      wristRY: 0.18 - pulse * 0.22,
      wristRZ: -0.05,
      armLX: -1.24 - pulse * 0.12,
      armLY: 0.12,
      armLZ: 0.58 + pulse * 0.12,
      forearmLX: -0.22,
      rigPitchX: 0.006,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.036 + pulse * 0.024,
      rigLungeZ: 0,
      mirrorAimBlend: 1,
      mirrorFanSpread: 1.25 + pulse * 0.35,
      mirrorGlow: 1.85 + pulse * 0.65,
      coatFlare: 0.20 + pulse * 0.08
    };
  }

  const e = smoothstep01((p - 0.66) / 0.34);
  return {
    chestPitch: lerp(-0.02, 0.01, e),
    chestYaw: lerp(0, -0.06, e),
    chestRoll: 0,
    headPitch: lerp(-0.04, -0.01, e),
    headYaw: lerp(0, 0.05, e),
    armRX: lerp(-1.28, -0.26, e),
    armRY: lerp(-0.12, -0.14, e),
    armRZ: lerp(-0.58, -0.30, e),
    forearmRX: lerp(-0.22, -0.44, e),
    wristRX: lerp(0.24, 0.10, e),
    wristRY: lerp(0.18, -0.12, e),
    wristRZ: -0.05,
    armLX: lerp(-1.24, -0.18, e),
    armLY: lerp(0.12, 0.16, e),
    armLZ: lerp(0.58, 0.28, e),
    forearmLX: lerp(-0.22, -0.36, e),
    rigPitchX: 0.006,
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: lerp(0.036, 0, e),
    rigLungeZ: 0,
    mirrorAimBlend: 1 - e,
    mirrorFanSpread: lerp(1.25, 0, e),
    mirrorGlow: lerp(1.85, 0.30, e),
    coatFlare: lerp(0.20, 0.04, e)
  };
}

/**
 * Updates the 4 floating 3D magic mirror fragments cleanly without per-frame heap allocations.
 */
export function updateIllusionistMirrors(
  fx: IllusionistFxHandles,
  timeSec: number,
  aimBlend = 0,
  fanSpread = 0,
  glowLevel = 0.25
): void {
  const aim = clamp01(aimBlend);
  const spread = Math.max(0, fanSpread);
  const count = fx.mirrors.length;

  for (let i = 0; i < count; i++) {
    const m = fx.mirrors[i];
    const t = timeSec + m.phase;

    // Gentle orbital motion around shoulders & hands when idle/walking
    const orbitAng = m.baseOrbitAngle + timeSec * 0.92;
    const orbitX = Math.sin(orbitAng) * m.orbitRadius;
    const orbitZ = Math.cos(orbitAng) * (m.orbitRadius * 0.72) - 0.06;
    const orbitY = m.baseHeight + Math.sin(t * 2.15) * 0.095;

    // Forward fan formation when attacking or casting Espejismo
    const fanRatio = count > 1 ? (i / (count - 1)) * 2 - 1 : 0; // -1 .. +1
    const fanAngle = fanRatio * (0.58 + spread * 0.26);
    const fanRadius = 0.96 + spread * 0.24;
    const fanX = Math.sin(fanAngle) * fanRadius;
    const fanZ = Math.cos(fanAngle) * fanRadius * 0.56 + 0.64;
    const fanY = 1.62 + (1 - Math.abs(fanRatio)) * (0.28 + spread * 0.16) + Math.sin(t * 5.2) * 0.04;

    m.group.position.set(
      lerp(orbitX, fanX, aim),
      lerp(orbitY, fanY, aim),
      lerp(orbitZ, fanZ, aim)
    );

    const rotSpin = Math.sin(t * 1.45) * 0.24;
    m.group.rotation.set(
      lerp(0.14 * Math.cos(t * 1.3), -0.10, aim),
      lerp(orbitAng + Math.PI * 0.15 + rotSpin, -fanAngle * 0.35, aim),
      lerp(Math.sin(t * 1.6) * 0.12, fanRatio * -0.16, aim)
    );

    const pulseScale = m.scaleMult * (1 + aim * 0.14 + Math.sin(t * 4.2) * 0.03);
    m.group.scale.setScalar(pulseScale);

    // Controlled luminous glass reflection & rune pulse (never clipped/blown out)
    m.glassMat.emissiveIntensity = 0.34 + glowLevel * 0.42 + Math.sin(t * 3.8) * 0.08;
    m.runeMat.emissiveIntensity = 0.55 + glowLevel * 0.55;
    m.runeRing.rotation.z = t * (1.2 + aim * 2.2);
    m.moteMat.opacity = clamp01(0.45 + glowLevel * 0.32 + Math.sin(t * 5.5) * 0.12);
    m.moteMesh.scale.setScalar(0.85 + glowLevel * 0.30 + Math.sin(t * 6.0) * 0.12);
  }

  // Position focal anchor dynamically between forward aimed mirror arc or ahead of caster
  fx.mirrorFocusAnchor.position.set(
    0,
    lerp(1.52, 1.72, aim),
    lerp(0.68, 1.24, aim)
  );
  fx.castGlow = glowLevel;
}

/**
 * Equips an INDEPENDENT cloned KayKit `skeleton_mage` rig as **ILUSIONISTA**.
 * Male stylized fantasy aristocrat of mirrors & reflections — zero staffs, zero swords,
 * 4 floating 3D arcane mirror fragments orbiting around hands & shoulders.
 */
export function attachIllusionistEquipment(
  clone: THREE.Object3D,
  team: 'blue' | 'red',
  options?: { castShadow?: boolean; staffObject?: THREE.Object3D | null }
): IllusionistEquipmentResult {
  const castShadow = options?.castShadow ?? true;
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const armorGroups: THREE.Group[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const trackStdMat = (
    params: THREE.MeshStandardMaterialParameters & {
      preserveOwnColor?: boolean;
      preserveOriginalEmissive?: boolean;
      preserveOwnPbr?: boolean;
      teamClothColors?: Partial<Record<'blue' | 'red' | 'neutral', number>>;
      teamEmissiveColors?: Partial<Record<'blue' | 'red' | 'neutral', number>>;
    }
  ): THREE.MeshStandardMaterial => {
    const {
      preserveOwnColor = true,
      preserveOriginalEmissive = false,
      preserveOwnPbr = true,
      teamClothColors,
      teamEmissiveColors,
      ...stdParams
    } = params;
    const mat = new THREE.MeshStandardMaterial(stdParams);
    mat.userData = {
      preserveOwnColor,
      preserveOriginalEmissive,
      preserveOwnPbr,
      baseColorHex: mat.color.getHex(),
      baseEmissiveHex: mat.emissive.getHex(),
      baseEmissiveIntensity: mat.emissiveIntensity,
      ...(teamClothColors ? { teamClothColors } : {}),
      ...(teamEmissiveColors ? { teamEmissiveColors } : {})
    };
    materials.push(mat);
    return mat;
  };

  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    noShadow = false
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = !noShadow && castShadow;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return mesh;
  };

  // 1. Inspect bone hierarchy BEFORE hiding inherited skeleton meshes
  const anchorMap = inspectKayKitBoneHierarchy<THREE.Bone>(clone);
  const { proportions: p, headCenter, headSize, chestCenterY } = measureMageBaseMetrics(clone, anchorMap);

  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.SkinnedMesh).isSkinnedMesh) {
      child.visible = false;
    }
  });
  if (options?.staffObject) {
    options.staffObject.visible = false;
  }

  // 2. Refined Palette: Midnight Blue, Royal Violet, Silver & Gold Filigree + Luminous Violet Mirrors
  const skinMat = trackStdMat({
    color: 0xe6c7b8,
    roughness: 0.56,
    metalness: 0.02,
    emissive: 0x26152c,
    emissiveIntensity: 0.06
  });
  const mouthMat = trackStdMat({
    color: 0x8f4e5c,
    roughness: 0.52,
    metalness: 0.04
  });
  const eyeWhiteMat = trackStdMat({
    color: 0xf4ecff,
    roughness: 0.22,
    metalness: 0.0,
    emissive: 0xd8b4fe,
    emissiveIntensity: 0.22,
    preserveOriginalEmissive: true
  });
  const eyeIrisMat = trackStdMat({
    color: 0xe879f9,
    roughness: 0.15,
    metalness: 0.10,
    emissive: 0xa855f7,
    emissiveIntensity: 1.25,
    preserveOriginalEmissive: true
  });
  const darkHairMat = trackStdMat({
    color: 0x101324,
    roughness: 0.38,
    metalness: 0.22,
    emissive: 0x1e1640,
    emissiveIntensity: 0.14
  });
  const hairSheenMat = trackStdMat({
    color: 0x25284c,
    roughness: 0.34,
    metalness: 0.28
  });
  const midnightCoatMat = trackStdMat({
    color: 0x151e3d,
    roughness: 0.56,
    metalness: 0.14,
    emissive: 0x0d1230,
    emissiveIntensity: 0.12,
    side: THREE.DoubleSide
  });
  const royalVioletVestMat = trackStdMat({
    color: 0x4c1d95,
    roughness: 0.48,
    metalness: 0.16,
    emissive: 0x2a0f59,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide
  });
  const silverMetalMat = trackStdMat({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.84
  });
  const goldTrimMat = trackStdMat({
    color: 0xeab308,
    roughness: 0.24,
    metalness: 0.82,
    emissive: 0x422a04,
    emissiveIntensity: 0.12
  });
  const darkLeatherMat = trackStdMat({
    color: 0x171828,
    roughness: 0.68,
    metalness: 0.12
  });
  const broochGemMat = trackStdMat({
    color: 0xf0abfc,
    roughness: 0.14,
    metalness: 0.15,
    emissive: 0x9333ea,
    emissiveIntensity: 1.15,
    preserveOriginalEmissive: true
  });

  const teamClothColors = {
    blue: 0x2563eb,
    red: 0xdc2626,
    neutral: 0x6d28d9
  };
  const teamClothMat = trackStdMat({
    color: team === 'blue' ? teamClothColors.blue : teamClothColors.red,
    roughness: 0.48,
    metalness: 0.12,
    side: THREE.DoubleSide,
    teamClothColors
  });

  const teamEmissiveColors = {
    blue: 0x38bdf8,
    red: 0xf43f5e,
    neutral: 0xc084fc
  };
  const teamAccentMat = trackStdMat({
    color: team === 'blue' ? 0x38bdf8 : 0xf43f5e,
    roughness: 0.22,
    metalness: 0.34,
    emissive: team === 'blue' ? teamEmissiveColors.blue : teamEmissiveColors.red,
    emissiveIntensity: 0.80,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x38bdf8, red: 0xf43f5e, neutral: 0xc084fc },
    teamEmissiveColors
  });

  // 3. Resolve bones
  const hipsBone = anchorMap.hips?.bone || anchorMap.root?.bone || null;
  const spineBone = anchorMap.spine?.bone || hipsBone;
  const chestBone = anchorMap.chest?.bone || spineBone || hipsBone;
  const headBone = anchorMap.head?.bone || chestBone;
  const upperArmL = anchorMap.upperArmL?.bone || anchorMap.shoulderL?.bone || null;
  const lowerArmL = anchorMap.lowerArmL?.bone || null;
  const wristL = anchorMap.handSlotL?.bone || anchorMap.handL?.bone || anchorMap.wristL?.bone || null;
  const upperArmR = anchorMap.upperArmR?.bone || anchorMap.shoulderR?.bone || null;
  const lowerArmR = anchorMap.lowerArmR?.bone || null;
  const wristR = anchorMap.handSlotR?.bone || anchorMap.handR?.bone || anchorMap.wristR?.bone || null;

  const upperLegL = findBoneByNames(clone, ['upperleg.l', 'upperlegl', 'thigh.l', 'thighl', 'leg.l']);
  const lowerLegL = findBoneByNames(clone, ['lowerleg.l', 'lowerlegl', 'shin.l', 'calf.l', 'knee.l']);
  const footL = findBoneByNames(clone, ['foot.l', 'footl', 'ankle.l', 'toes.l']);
  const upperLegR = findBoneByNames(clone, ['upperleg.r', 'upperlegr', 'thigh.r', 'thighr', 'leg.r']);
  const lowerLegR = findBoneByNames(clone, ['lowerleg.r', 'lowerlegr', 'shin.r', 'calf.r', 'knee.r']);
  const footR = findBoneByNames(clone, ['foot.r', 'footr', 'ankle.r', 'toes.r']);

  const getBoneSegmentVec = (parentBone: THREE.Bone, childBone: THREE.Bone | null, fallbackVec: THREE.Vector3): THREE.Vector3 => {
    if (!childBone || childBone === parentBone) return fallbackVec.clone();
    clone.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    childBone.getWorldPosition(wp);
    parentBone.worldToLocal(wp);
    if (wp.lengthSq() < 1e-4) return fallbackVec.clone();
    return wp;
  };
  const UP_Y = new THREE.Vector3(0, 1, 0);

  // -------------------------------------------------------------------------
  // A. ARISTOCRATIC TAILORED COAT TORSO, HIGH LAPEL COLLAR & ORNATE PAULDRONS
  // -------------------------------------------------------------------------
  if (chestBone) {
    const chestGroup = new THREE.Group();
    chestGroup.name = 'Illusionist_Torso';
    chestGroup.position.set(0, chestCenterY * 0.82 + 0.04, 0);

    const shoulderW = Math.max(0.84, p.cuirassWidth * 0.92);
    const waistW = shoulderW * 0.50;
    const ch = Math.max(0.58, p.cuirassHeight * 0.84);
    const chestD = Math.max(0.32, p.cuirassDepth * 0.48);
    const waistD = chestD * 0.72;

    // Inner Royal Violet waistcoat
    const vestGeo = trackGeo(createAristocraticCoatGeo(shoulderW * 0.88, waistW * 0.92, ch * 0.96, chestD * 0.88, waistD * 0.88));
    const vest = makeMesh(vestGeo, royalVioletVestMat, 'IllusionistWaistcoat');
    chestGroup.add(vest);

    // Outer Midnight-Blue open aristocratic coat shell
    const coatGeo = trackGeo(createAristocraticCoatGeo(shoulderW * 0.98, waistW * 1.02, ch * 0.98, chestD * 0.94, waistD * 0.94));
    const coat = makeMesh(coatGeo, midnightCoatMat, 'IllusionistCoatBody');
    coat.position.z = -0.02;
    chestGroup.add(coat);

    // Crisp Gold & Team Chest Lapels framing V-neckline
    const lapelGeo = trackGeo(new THREE.BoxGeometry(0.11, ch * 0.74, 0.065));
    for (const side of [-1, 1] as const) {
      const lapel = makeMesh(lapelGeo, teamClothMat, `IllusionistLapel_${side < 0 ? 'R' : 'L'}`);
      lapel.position.set(side * shoulderW * 0.16, ch * 0.08, chestD * 0.42);
      lapel.rotation.set(-0.08, side * 0.18, side * 0.28);
      chestGroup.add(lapel);

      const trimLine = makeMesh(trackGeo(new THREE.BoxGeometry(0.028, ch * 0.76, 0.072)), goldTrimMat, `IllusionistLapelTrim_${side < 0 ? 'R' : 'L'}`);
      trimLine.position.set(side * shoulderW * 0.12, ch * 0.08, chestD * 0.43);
      trimLine.rotation.set(-0.08, side * 0.18, side * 0.28);
      chestGroup.add(trimLine);
    }

    // High standing aristocratic collar sweeping up behind neck
    const highCollarGeo = trackGeo(
      new THREE.CylinderGeometry(shoulderW * 0.36, shoulderW * 0.31, 0.24, 12, 1, true, Math.PI * 0.65, Math.PI * 1.70)
    );
    const highCollar = makeMesh(highCollarGeo, midnightCoatMat, 'IllusionistHighCollar');
    highCollar.position.set(0, ch * 0.44, -0.02);
    chestGroup.add(highCollar);

    const collarRimGeo = trackGeo(
      new THREE.TorusGeometry(shoulderW * 0.35, 0.018, 6, 14, Math.PI * 1.32)
    );
    const collarRim = makeMesh(collarRimGeo, silverMetalMat, 'IllusionistCollarSilverTrim');
    collarRim.position.set(0, ch * 0.54, -0.02);
    collarRim.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.84);
    chestGroup.add(collarRim);

    // Silver-framed diamond mirror brooch at center chest
    const broochGeo = trackGeo(new THREE.OctahedronGeometry(0.068, 0));
    broochGeo.scale(0.88, 1.25, 0.44);
    const broochFrame = makeMesh(broochGeo, silverMetalMat, 'IllusionistChestBroochFrame');
    broochFrame.position.set(0, ch * 0.20, chestD * 0.48);
    chestGroup.add(broochFrame);

    const broochGem = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.044, 0)), broochGemMat, 'IllusionistChestGem', true);
    broochGem.scale.set(0.82, 1.22, 0.54);
    broochGem.position.set(0, ch * 0.20, chestD * 0.51);
    chestGroup.add(broochGem);

    // Ornate Layered Silver & Gold Shoulder Pauldrons
    const upperPlateGeo = trackGeo(new THREE.SphereGeometry(0.20, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.54));
    const lowerWingGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.045, 0.28));
    const pauldronRimGeo = trackGeo(new THREE.TorusGeometry(0.195, 0.017, 5, 14));

    for (const side of [-1, 1] as const) {
      const pGroup = new THREE.Group();
      pGroup.name = `Illusionist_Pauldron_${side < 0 ? 'R' : 'L'}`;
      pGroup.position.set(side * (shoulderW * 0.52 + 0.04), ch * 0.30, 0.0);
      pGroup.rotation.z = side * -0.32;

      const shell = makeMesh(upperPlateGeo, midnightCoatMat, `IllusionistPauldronPlate_${side < 0 ? 'R' : 'L'}`);
      shell.scale.set(1.12, 0.78, 1.08);
      pGroup.add(shell);

      const wing = makeMesh(lowerWingGeo, silverMetalMat, `IllusionistPauldronWing_${side < 0 ? 'R' : 'L'}`);
      wing.position.set(side * 0.08, -0.02, 0);
      wing.rotation.z = side * -0.22;
      pGroup.add(wing);

      const rim = makeMesh(pauldronRimGeo, goldTrimMat, `IllusionistPauldronGoldTrim_${side < 0 ? 'R' : 'L'}`);
      rim.rotation.x = Math.PI * 0.5;
      pGroup.add(rim);

      const pGem = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), teamAccentMat, `IllusionistPauldronGem_${side < 0 ? 'R' : 'L'}`, true);
      pGem.scale.set(0.85, 1.25, 0.60);
      pGem.position.set(side * 0.10, 0.07, 0.12);
      pGroup.add(pGem);

      chestGroup.add(pGroup);
    }

    chestBone.add(chestGroup);
    armorGroups.push(chestGroup);
  }

  // -------------------------------------------------------------------------
  // B. TAILORED WAIST (spineBone)
  // -------------------------------------------------------------------------
  if (spineBone) {
    const waistGroup = new THREE.Group();
    waistGroup.name = 'Illusionist_Waist';
    waistGroup.position.set(0, 0.06, 0);

    const ww = Math.max(0.40, p.beltWidth * 0.54);
    const wd = Math.max(0.24, p.beltDepth * 0.42);
    const waistGeo = trackGeo(createSculptedLimbGeo(ww * 0.52, wd * 0.52, ww * 0.49, wd * 0.49, 0.25, 12, 2));
    const waistMesh = makeMesh(waistGeo, royalVioletVestMat, 'IllusionistWaistSash');
    waistGroup.add(waistMesh);

    const sashWrap = makeMesh(
      trackGeo(createSculptedLimbGeo(ww * 0.55, wd * 0.55, ww * 0.53, wd * 0.53, 0.14, 12, 1)),
      teamClothMat,
      'IllusionistWaistTeamWrap'
    );
    sashWrap.position.y = -0.02;
    waistGroup.add(sashWrap);

    spineBone.add(waistGroup);
    armorGroups.push(waistGroup);
  }

  // -------------------------------------------------------------------------
  // C. ARCANE BELT WITH CHARMS & SWEEPING SPLIT COATTAILS (hipsBone)
  // -------------------------------------------------------------------------
  const coatFlaps: IllusionistCoatFlap[] = [];
  const beltCharms: IllusionistBeltCharm[] = [];

  if (hipsBone) {
    const pelvisGroup = new THREE.Group();
    pelvisGroup.name = 'Illusionist_Pelvis';
    pelvisGroup.position.set(0, 0.02, 0);

    const bw = Math.max(0.48, p.beltWidth * 0.66);
    const bd = Math.max(0.28, p.beltDepth * 0.46);

    const hipBaseGeo = trackGeo(createSculptedLimbGeo(bw * 0.50, bd * 0.50, bw * 0.44, bd * 0.44, 0.18, 12, 1));
    pelvisGroup.add(makeMesh(hipBaseGeo, midnightCoatMat, 'IllusionistHipBase'));

    // Belt + Silver Mirror Buckle
    const beltGeo = trackGeo(createSculptedLimbGeo(bw * 0.56, bd * 0.56, bw * 0.57, bd * 0.57, 0.11, 14, 1));
    const belt = makeMesh(beltGeo, darkLeatherMat, 'Illusionist_Belt');
    belt.position.y = 0.05;
    pelvisGroup.add(belt);

    const buckleGeo = trackGeo(new THREE.OctahedronGeometry(0.072, 0));
    buckleGeo.scale(1.1, 0.95, 0.36);
    const buckle = makeMesh(buckleGeo, silverMetalMat, 'IllusionistBeltBuckle');
    buckle.position.set(0, 0.05, bd * 0.57);
    pelvisGroup.add(buckle);

    const buckleGem = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), broochGemMat, 'IllusionistBeltGem', true);
    buckleGem.position.set(0, 0.05, bd * 0.60);
    buckleGem.scale.set(0.9, 1.1, 0.5);
    pelvisGroup.add(buckleGem);

    // Arcane Mirror-Prism Charms hanging from belt
    const prismGeo = trackGeo(new THREE.OctahedronGeometry(0.042, 0));
    prismGeo.scale(0.65, 1.35, 0.45);
    const ringHookGeo = trackGeo(new THREE.TorusGeometry(0.024, 0.007, 5, 8));

    for (const cfg of [
      { side: 1, name: 'L', z: 0.08, phase: 0.3 },
      { side: -1, name: 'R', z: 0.06, phase: 2.0 }
    ] as const) {
      const charmGroup = new THREE.Group();
      charmGroup.name = `Illusionist_BeltCharm_${cfg.name}`;
      charmGroup.position.set(cfg.side * bw * 0.56, 0.02, cfg.z);

      const hook = makeMesh(ringHookGeo, goldTrimMat, `IllusionistBeltHook_${cfg.name}`, false);
      hook.position.set(0, -0.02, 0.01);
      charmGroup.add(hook);

      const prism = makeMesh(prismGeo, teamAccentMat, `IllusionistBeltPrism_${cfg.name}`, true);
      prism.position.set(0, -0.085, 0.01);
      charmGroup.add(prism);

      const silverCap = makeMesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.024, 0.024, 6)), silverMetalMat, `IllusionistBeltCharmCap_${cfg.name}`, false);
      silverCap.position.set(0, -0.042, 0.01);
      charmGroup.add(silverCap);

      pelvisGroup.add(charmGroup);
      beltCharms.push({ group: charmGroup, baseRotX: 0, baseRotZ: cfg.side * 0.07, phase: cfg.phase });
    }

    // 4 Split Tailored Coattail Panels (wide open front so boots/legs read cleanly!)
    const flapConfigs = [
      { name: 'SideL', yaw: Math.PI * 0.48, rx: -0.20, w: 0.19, h: 0.42, frontW: 0.30, sideW: 1.0, isBack: false },
      { name: 'SideR', yaw: -Math.PI * 0.48, rx: -0.20, w: 0.19, h: 0.42, frontW: 0.30, sideW: -1.0, isBack: false },
      { name: 'BackL', yaw: Math.PI - 0.34, rx: -0.24, w: 0.23, h: 0.56, frontW: -0.95, sideW: 0.40, isBack: true },
      { name: 'BackR', yaw: -Math.PI + 0.34, rx: -0.24, w: 0.23, h: 0.56, frontW: -0.95, sideW: -0.40, isBack: true }
    ];

    for (const fc of flapConfigs) {
      const flapAnchor = new THREE.Group();
      flapAnchor.name = `Illusionist_CoatFlap_${fc.name}`;
      const radX = Math.sin(fc.yaw) * bw * 0.50;
      const radZ = Math.cos(fc.yaw) * bd * 0.50;
      flapAnchor.position.set(radX, 0.01, radZ);

      const flapPivot = new THREE.Group();
      flapPivot.rotation.set(fc.rx, fc.yaw, 0);

      const panelGeo = trackGeo(createCoattailPanelGeo(fc.w * 0.78, fc.w * 1.15, fc.h, 0.024));
      const panelMat = fc.isBack ? midnightCoatMat : royalVioletVestMat;
      const panelMesh = makeMesh(panelGeo, panelMat, `IllusionistCoatPanel_${fc.name}`);
      panelMesh.position.y = -fc.h * 0.5;
      flapPivot.add(panelMesh);

      const borderGeo = trackGeo(new THREE.BoxGeometry(fc.w * 1.12, 0.030, 0.028));
      const borderMesh = makeMesh(borderGeo, fc.isBack ? goldTrimMat : teamClothMat, `IllusionistCoatTrim_${fc.name}`);
      borderMesh.position.set(0, -fc.h + 0.024, 0.042);
      flapPivot.add(borderMesh);

      flapAnchor.add(flapPivot);
      pelvisGroup.add(flapAnchor);
      coatFlaps.push({
        group: flapPivot,
        baseRotX: fc.rx,
        baseRotZ: 0,
        sideWeight: fc.sideW,
        frontWeight: fc.frontW
      });
    }

    hipsBone.add(pelvisGroup);
    armorGroups.push(pelvisGroup);
  }

  // -------------------------------------------------------------------------
  // D. STYLIZED MALE FACE, LUMINOUS VIOLET EYES & SCULPTED DARK SWEPT HAIR
  // -------------------------------------------------------------------------
  if (headBone) {
    const headGroup = new THREE.Group();
    headGroup.name = 'Illusionist_Head';
    const hcY = Math.max(0.24, Math.min(0.42, headCenter.y * 0.72));
    headGroup.position.set(0, hcY, 0.01);

    const hr = Math.max(0.22, Math.min(0.28, headSize.x * 0.36));

    // Neck
    const neckGeo = trackGeo(createSculptedLimbGeo(0.105, 0.105, 0.118, 0.118, 0.18, 10, 1));
    const neck = makeMesh(neckGeo, skinMat, 'Illusionist_Neck');
    neck.position.set(0, -hr * 0.88, -0.01);
    headGroup.add(neck);

    // Cranium + chiseled masculine jawline
    const craniumGeo = trackGeo(new THREE.SphereGeometry(hr, 16, 14));
    craniumGeo.scale(0.94, 1.05, 0.96);
    headGroup.add(makeMesh(craniumGeo, skinMat, 'IllusionistHeadCranium'));

    const jawGeo = trackGeo(new THREE.BoxGeometry(hr * 1.12, hr * 0.76, hr * 1.02));
    const jaw = makeMesh(jawGeo, skinMat, 'IllusionistJaw');
    jaw.position.set(0, -hr * 0.44, hr * 0.24);
    jaw.rotation.x = 0.16;
    headGroup.add(jaw);

    // Subtle luminous violet eyes & expressive dark brows
    const eyeWGeo = trackGeo(new THREE.SphereGeometry(hr * 0.185, 10, 8));
    const irisGeo = trackGeo(new THREE.SphereGeometry(hr * 0.125, 9, 8));
    const glintGeo = trackGeo(new THREE.SphereGeometry(hr * 0.060, 6, 6));
    const browGeo = trackGeo(new THREE.BoxGeometry(hr * 0.38, hr * 0.072, hr * 0.08));

    for (const side of [-1, 1] as const) {
      const eyeW = makeMesh(eyeWGeo, eyeWhiteMat, `IllusionistEyeWhite_${side < 0 ? 'R' : 'L'}`, false);
      eyeW.scale.set(1.12, 0.82, 0.48);
      eyeW.position.set(side * hr * 0.36, hr * 0.05, hr * 0.84);
      headGroup.add(eyeW);

      const iris = makeMesh(irisGeo, eyeIrisMat, `IllusionistEyeIris_${side < 0 ? 'R' : 'L'}`, false);
      iris.scale.set(0.95, 0.95, 0.50);
      iris.position.set(side * hr * 0.35, hr * 0.05, hr * 0.90);
      headGroup.add(iris);

      const glint = makeMesh(glintGeo, eyeWhiteMat, `IllusionistEyeGlint_${side < 0 ? 'R' : 'L'}`, false);
      glint.scale.set(0.70, 0.70, 0.45);
      glint.position.set(side * hr * 0.38, hr * 0.08, hr * 0.94);
      headGroup.add(glint);

      const brow = makeMesh(browGeo, darkHairMat, `IllusionistBrow_${side < 0 ? 'R' : 'L'}`, false);
      brow.position.set(side * hr * 0.37, hr * 0.24, hr * 0.88);
      brow.rotation.z = side * -0.16;
      brow.rotation.y = side * 0.12;
      headGroup.add(brow);
    }

    // Refined masculine nose & subtle confident smirk
    const noseGeo = trackGeo(new THREE.BoxGeometry(hr * 0.16, hr * 0.30, hr * 0.18));
    const nose = makeMesh(noseGeo, skinMat, 'IllusionistNose', false);
    nose.position.set(0, -hr * 0.04, hr * 0.95);
    nose.rotation.x = -0.18;
    headGroup.add(nose);

    const mouthGeo = trackGeo(new THREE.BoxGeometry(hr * 0.34, hr * 0.068, hr * 0.08));
    const mouth = makeMesh(mouthGeo, mouthMat, 'IllusionistMouth', false);
    mouth.position.set(0.01, -hr * 0.36, hr * 0.86);
    mouth.rotation.z = 0.08;
    headGroup.add(mouth);

    // Carefully Sculpted Swept Dark Hair (rich layered crown + asymmetric swept bangs + silver circlet pin)
    const hairGroup = new THREE.Group();
    hairGroup.name = 'Illusionist_Hair';

    const crownHairGeo = trackGeo(new THREE.SphereGeometry(hr * 1.12, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.64));
    const crownHair = makeMesh(crownHairGeo, darkHairMat, 'IllusionistHairCrown');
    crownHair.position.set(0, hr * 0.10, -hr * 0.06);
    crownHair.rotation.x = -0.24;
    hairGroup.add(crownHair);

    // Back nape hair layer
    const backHairGeo = trackGeo(createSculptedLimbGeo(hr * 0.94, hr * 0.56, hr * 0.72, hr * 0.34, hr * 1.10, 10, 2));
    const backHair = makeMesh(backHairGeo, darkHairMat, 'IllusionistHairBack');
    backHair.position.set(0, -hr * 0.18, -hr * 0.56);
    backHair.rotation.x = 0.18;
    hairGroup.add(backHair);

    // Layered swept bangs framing forehead dynamically (no generic bowl cut)
    const sweepConfigs = [
      { x: -0.28, y: 0.74, z: 0.76, rx: 0.32, ry: 0.35, rz: 0.42, w: 0.52, l: 0.85, sheen: false },
      { x: 0.22, y: 0.82, z: 0.72, rx: 0.28, ry: -0.28, rz: -0.48, w: 0.48, l: 0.92, sheen: true },
      { x: 0.52, y: 0.62, z: 0.56, rx: 0.34, ry: -0.45, rz: -0.62, w: 0.42, l: 0.82, sheen: false },
      { x: -0.58, y: 0.52, z: 0.48, rx: 0.30, ry: 0.48, rz: 0.52, w: 0.38, l: 0.78, sheen: true }
    ];
    for (let i = 0; i < sweepConfigs.length; i++) {
      const sc = sweepConfigs[i];
      const lockGeo = trackGeo(createSculptedLimbGeo(hr * sc.w, hr * 0.22, hr * 0.12, hr * 0.10, hr * sc.l, 8, 2));
      const lock = makeMesh(lockGeo, sc.sheen ? hairSheenMat : darkHairMat, `IllusionistHairSweep_${i}`);
      lock.position.set(hr * sc.x, hr * sc.y, hr * sc.z);
      lock.rotation.set(sc.rx, sc.ry, sc.rz);
      hairGroup.add(lock);
    }

    // Subtle silver-gold arcane temple ornament nestled in swept hair
    const hairPin = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.044, 0)), goldTrimMat, 'IllusionistHairPin', true);
    hairPin.scale.set(0.6, 1.3, 0.5);
    hairPin.position.set(hr * 0.88, hr * 0.42, hr * 0.42);
    hairPin.rotation.z = -0.35;
    hairGroup.add(hairPin);

    headGroup.add(hairGroup);
    headBone.add(headGroup);
    armorGroups.push(headGroup);
  }

  // -------------------------------------------------------------------------
  // E. TAILORED SLEEVES & DETAILED GLOVES (NO CONVENTIONAL WEAPON IN HANDS!)
  // -------------------------------------------------------------------------
  const equipArm = (
    side: 'L' | 'R',
    uArm: THREE.Bone | null,
    lArm: THREE.Bone | null,
    wBone: THREE.Bone | null
  ) => {
    const sign = side === 'L' ? 1 : -1;
    if (uArm) {
      const seg = getBoneSegmentVec(uArm, lArm, new THREE.Vector3(0, -0.24, 0));
      const len = Math.max(0.20, Math.min(0.42, seg.length() * 0.94));
      const sleeveGeo = trackGeo(createSculptedLimbGeo(0.082, 0.082, 0.072, 0.072, len, 10, 2));
      const sleeve = makeMesh(sleeveGeo, midnightCoatMat, `Illusionist_Sleeve_${side}`);
      sleeve.position.copy(seg).multiplyScalar(0.5);
      sleeve.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uArm.add(sleeve);
      armorGroups.push(sleeve as unknown as THREE.Group);
    }

    if (lArm) {
      const seg = getBoneSegmentVec(lArm, wBone, new THREE.Vector3(0, -0.22, 0));
      const len = Math.max(0.18, Math.min(0.40, seg.length() * 0.96));
      const cuffGroup = new THREE.Group();
      cuffGroup.name = `Illusionist_Forearm_${side}`;
      cuffGroup.position.copy(seg).multiplyScalar(0.50);
      cuffGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      const forearmGeo = trackGeo(createSculptedLimbGeo(0.076, 0.076, 0.062, 0.062, len, 10, 2));
      cuffGroup.add(makeMesh(forearmGeo, darkLeatherMat, `IllusionistGloveCuff_${side}`));

      const silverTrim = makeMesh(
        trackGeo(new THREE.TorusGeometry(0.078, 0.015, 5, 10)),
        silverMetalMat,
        `IllusionistCuffTrim_${side}`
      );
      silverTrim.rotation.x = Math.PI * 0.5;
      silverTrim.position.y = len * 0.36;
      cuffGroup.add(silverTrim);

      const goldSeal = makeMesh(
        trackGeo(new THREE.OctahedronGeometry(0.024, 0)),
        goldTrimMat,
        `IllusionistWristSeal_${side}`,
        true
      );
      goldSeal.position.set(sign * 0.052, 0.02, 0.055);
      cuffGroup.add(goldSeal);

      lArm.add(cuffGroup);
      armorGroups.push(cuffGroup);
    }

    if (wBone) {
      const gloveGroup = new THREE.Group();
      gloveGroup.name = `Illusionist_Glove_${side}`;

      const palmGeo = trackGeo(new THREE.SphereGeometry(0.082, 8, 8));
      palmGeo.scale(0.92, 1.12, 0.86);
      gloveGroup.add(makeMesh(palmGeo, darkLeatherMat, `IllusionistGlovePalm_${side}`));

      const wristBand = makeMesh(
        trackGeo(new THREE.TorusGeometry(0.076, 0.013, 5, 10)),
        goldTrimMat,
        `IllusionistGloveGoldBand_${side}`
      );
      wristBand.rotation.x = Math.PI * 0.5;
      wristBand.position.y = 0.042;
      gloveGroup.add(wristBand);

      const knuckleGem = makeMesh(
        trackGeo(new THREE.OctahedronGeometry(0.022, 0)),
        teamAccentMat,
        `IllusionistGloveGem_${side}`,
        true
      );
      knuckleGem.position.set(0, -0.02, 0.068);
      gloveGroup.add(knuckleGem);

      wBone.add(gloveGroup);
      armorGroups.push(gloveGroup);
    }
  };

  equipArm('L', upperArmL, lowerArmL, wristL);
  equipArm('R', upperArmR, lowerArmR, wristR);

  // -------------------------------------------------------------------------
  // F. GREAVES & ARMORED BOOTS (upperLeg, lowerLeg, foot)
  // -------------------------------------------------------------------------
  const equipLeg = (
    side: 'L' | 'R',
    uLeg: THREE.Bone | null,
    lLeg: THREE.Bone | null,
    fBone: THREE.Bone | null
  ) => {
    if (uLeg) {
      const seg = getBoneSegmentVec(uLeg, lLeg, new THREE.Vector3(0, -0.26, 0));
      const len = Math.max(0.22, Math.min(0.46, seg.length() * 1.02));
      const thighGeo = trackGeo(createSculptedLimbGeo(0.125, 0.125, 0.098, 0.098, len, 10, 2));
      const thigh = makeMesh(thighGeo, midnightCoatMat, `Illusionist_Thigh_${side}`);
      thigh.position.copy(seg).multiplyScalar(0.5);
      thigh.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uLeg.add(thigh);
      armorGroups.push(thigh as unknown as THREE.Group);
    }

    if (lLeg) {
      const seg = getBoneSegmentVec(lLeg, fBone, new THREE.Vector3(0, -0.26, 0));
      const len = Math.max(0.22, Math.min(0.46, seg.length() * 1.02));
      const bootGroup = new THREE.Group();
      bootGroup.name = `Illusionist_BootLeg_${side}`;
      bootGroup.position.copy(seg).multiplyScalar(0.5);
      bootGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      const shaftGeo = trackGeo(createSculptedLimbGeo(0.102, 0.105, 0.080, 0.082, len, 10, 2));
      bootGroup.add(makeMesh(shaftGeo, darkLeatherMat, `IllusionistBootShaft_${side}`));

      // Silver front shin greave plate
      const greaveGeo = trackGeo(new THREE.BoxGeometry(0.12, len * 0.72, 0.065));
      const greave = makeMesh(greaveGeo, silverMetalMat, `IllusionistGreave_${side}`);
      greave.position.set(0, 0, 0.065);
      bootGroup.add(greave);

      const kneeCap = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.056, 0)), goldTrimMat, `IllusionistKneeCap_${side}`);
      kneeCap.scale.set(1.0, 1.1, 0.7);
      kneeCap.position.set(0, len * 0.36, 0.088);
      bootGroup.add(kneeCap);

      lLeg.add(bootGroup);
      armorGroups.push(bootGroup);
    }

    if (fBone) {
      const bootGroup = new THREE.Group();
      bootGroup.name = `Illusionist_Boot_${side}`;
      const footMesh = makeMesh(trackGeo(new THREE.BoxGeometry(0.15, 0.105, 0.30)), darkLeatherMat, `IllusionistBootFoot_${side}`);
      footMesh.position.set(0, 0.015, 0.05);
      bootGroup.add(footMesh);

      const toeCapGeo = trackGeo(new THREE.SphereGeometry(0.075, 8, 6));
      toeCapGeo.scale(0.92, 0.72, 1.18);
      const toeCap = makeMesh(toeCapGeo, silverMetalMat, `IllusionistBootToe_${side}`);
      toeCap.position.set(0, 0.014, 0.19);
      bootGroup.add(toeCap);

      fBone.add(bootGroup);
      armorGroups.push(bootGroup);
    }
  };

  equipLeg('L', upperLegL, lowerLegL, footL);
  equipLeg('R', upperLegR, lowerLegR, footR);

  // -------------------------------------------------------------------------
  // G. SIGNATURE ELEMENT: 4 FLOATING 3D MAGIC MIRROR FRAGMENTS (NO STAFF!)
  // -------------------------------------------------------------------------
  const mirrorOrbitRoot = new THREE.Group();
  mirrorOrbitRoot.name = 'Illusionist_MirrorOrbitRoot';

  const mirrorFocusAnchor = new THREE.Object3D();
  mirrorFocusAnchor.name = 'Illusionist_MirrorFocusAnchor';
  mirrorFocusAnchor.position.set(0, 1.60, 0.85);
  mirrorOrbitRoot.add(mirrorFocusAnchor);

  const mirrors: MirrorFragmentHandle[] = [];
  const mirrorConfigs = [
    { angle: 0.45, radius: 0.94, height: 1.72, scale: 1.00, phase: 0.0 },
    { angle: -0.65, radius: 0.98, height: 1.54, scale: 0.94, phase: 1.6 },
    { angle: 2.05, radius: 1.04, height: 1.88, scale: 0.88, phase: 3.1 },
    { angle: -2.25, radius: 1.02, height: 1.62, scale: 0.92, phase: 4.7 }
  ];

  const shardGlassGeo = trackGeo(createFacetedMirrorShardGeo(0.28, 0.46, 0.036));
  const shardFrameGeo = trackGeo(createFacetedMirrorShardGeo(0.35, 0.54, 0.022));
  const cornerPinGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  const runeRingGeo = trackGeo(new THREE.TorusGeometry(0.21, 0.011, 5, 16));
  const moteGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));

  for (let i = 0; i < mirrorConfigs.length; i++) {
    const cfg = mirrorConfigs[i];
    const mGroup = new THREE.Group();
    mGroup.name = `Illusionist_MirrorFragment_${i}`;

    const frameMat = trackStdMat({
      color: 0xe2e8f0,
      roughness: 0.20,
      metalness: 0.86
    });
    const glassMat = trackStdMat({
      color: 0xd8b4fe,
      roughness: 0.10,
      metalness: 0.35,
      emissive: 0x9333ea,
      emissiveIntensity: 0.46,
      transparent: true,
      opacity: 0.76,
      preserveOriginalEmissive: true,
      side: THREE.DoubleSide
    });
    const runeMat = trackStdMat({
      color: 0xfde047,
      roughness: 0.22,
      metalness: 0.55,
      emissive: 0xc084fc,
      emissiveIntensity: 0.65,
      preserveOriginalEmissive: true
    });
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xf5d0fe,
      transparent: true,
      opacity: 0.70,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    materials.push(moteMat);

    // Silver outer beveled frame + translucent violet reflective glass core
    const frameMesh = makeMesh(shardFrameGeo, frameMat, `IllusionistMirrorFrame_${i}`, true);
    mGroup.add(frameMesh);

    const glassMesh = makeMesh(shardGlassGeo, glassMat, `IllusionistMirrorGlass_${i}`, true);
    glassMesh.position.z = 0.008;
    glassMesh.renderOrder = 13;
    mGroup.add(glassMesh);

    // Gold arcane corner clasps at top/bottom tips
    for (const cy of [-0.26, 0.25]) {
      const clasp = makeMesh(cornerPinGeo, goldTrimMat, `IllusionistMirrorClasp_${i}_${cy > 0 ? 'T' : 'B'}`, true);
      clasp.position.set(0, cy, 0.012);
      clasp.scale.set(0.85, 1.25, 0.75);
      mGroup.add(clasp);
    }

    // Etched arcane ring behind fragment
    const runeRing = makeMesh(runeRingGeo, runeMat, `IllusionistMirrorRune_${i}`, true);
    runeRing.position.z = -0.022;
    mGroup.add(runeRing);

    // Floating luminous mirror mote
    const moteMesh = new THREE.Mesh(moteGeo, moteMat);
    moteMesh.name = `IllusionistMirrorMote_${i}`;
    moteMesh.position.set(0, 0.32, 0.04);
    moteMesh.renderOrder = 14;
    mGroup.add(moteMesh);

    mirrorOrbitRoot.add(mGroup);
    mirrors.push({
      group: mGroup,
      glassMesh,
      glassMat,
      frameMat,
      runeRing,
      runeMat,
      moteMesh,
      moteMat,
      baseOrbitAngle: cfg.angle,
      orbitRadius: cfg.radius,
      baseHeight: cfg.height,
      phase: cfg.phase,
      scaleMult: cfg.scale
    });
  }

  clone.add(mirrorOrbitRoot);
  armorGroups.push(mirrorOrbitRoot);

  const fxHandles: IllusionistFxHandles = {
    mirrorOrbitRoot,
    mirrors,
    mirrorFocusAnchor,
    coatFlaps,
    beltCharms,
    eyeIrisMat,
    broochGemMat,
    teamClothMat,
    teamAccentMat,
    handLAnchor: wristL,
    handRAnchor: wristR,
    castGlow: 0.25,
    legBones: {
      upperLegL,
      lowerLegL,
      footL,
      upperLegR,
      lowerLegR,
      footR,
      hips: hipsBone
    }
  };

  updateIllusionistMirrors(fxHandles, 0, 0, 0, 0.25);

  // Apply unified WorldStyle (preserves silver/gold/crystal/violet emissive + adapts teamClothColors)
  applyWorldStyle(clone, team);

  return {
    rightWeaponObject: mirrorFocusAnchor,
    rightHandBone: wristR,
    materials,
    geometries,
    armorGroups,
    anchorMap,
    proportions: p,
    fxHandles,
    arms: {
      upperArmR,
      lowerArmR,
      wristR,
      upperArmL,
      lowerArmL,
      wristL,
      chest: chestBone,
      head: headBone
    }
  };
}
