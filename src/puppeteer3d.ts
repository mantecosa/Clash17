import * as THREE from 'three';
import {
  computeKayKitArmorProportions,
  inspectKayKitBoneHierarchy,
  type KayKitArmorProportions,
  type KayKitBoneAnchorMap,
  type KayKitCharacterMeasurement
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

export const PUPPETEER_HERO_SCALE_MULT = 1.48;

export interface PuppeteerCoatFlap {
  group: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
  sideWeight: number;
  frontWeight: number;
}

export interface PuppeteerBeltSpool {
  group: THREE.Group;
  spoolWheel: THREE.Mesh;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
}

export interface PuppeteerFingerHandle {
  root: THREE.Group;
  tipPivot: THREE.Group;
  tipAnchor: THREE.Object3D | null;
  baseSpreadZ: number;
  phaseOffset: number;
}

export interface PuppeteerGauntletHandle {
  side: 'L' | 'R';
  group: THREE.Group;
  gearWheel: THREE.Mesh;
  runeMat: THREE.MeshStandardMaterial;
  crystalMat: THREE.MeshStandardMaterial;
  fingertipGlowMat: THREE.MeshBasicMaterial;
  fingertipGlowMeshes: THREE.Mesh[];
  fingers: PuppeteerFingerHandle[];
  thumb: THREE.Group;
}

export interface PuppeteerFxHandles {
  gauntletL: PuppeteerGauntletHandle | null;
  gauntletR: PuppeteerGauntletHandle | null;
  fingerThreadAnchors: THREE.Object3D[];
  castFocusAnchor: THREE.Object3D;
  coatFlaps: PuppeteerCoatFlap[];
  beltSpools: PuppeteerBeltSpool[];
  eyeIrisMat: THREE.MeshStandardMaterial;
  chestCrystalMat: THREE.MeshStandardMaterial;
  teamClothMat: THREE.MeshStandardMaterial;
  teamAccentMat: THREE.MeshStandardMaterial;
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

export interface PuppeteerEquipmentResult {
  rightWeaponObject: THREE.Object3D;
  rightHandBone: THREE.Bone | null;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  armorGroups: THREE.Group[];
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>;
  proportions: KayKitArmorProportions;
  fxHandles: PuppeteerFxHandles;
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

export interface PuppeteerWalkPose {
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
  wristLX: number;
  wristLY: number;
  wristLZ: number;
  rigPitchX: number;
  rigRollZ: number;
  rigBobY: number;
  coatFlare: number;
  fingerCurlL: number;
  fingerCurlR: number;
  fingerSpreadL: number;
  fingerSpreadR: number;
}

export interface PuppeteerActionPose {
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
  wristLX: number;
  wristLY: number;
  wristLZ: number;
  rigPitchX: number;
  rigYawY: number;
  rigRollZ: number;
  rigBobY: number;
  rigLungeZ: number;
  fingerCurlL: number;
  fingerCurlR: number;
  fingerSpreadL: number;
  fingerSpreadR: number;
  gauntletGlow: number;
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
    waistWidth: torsoSize.x * 0.86,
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

function createSleekCoatTorsoGeo(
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
    const taper = Math.pow(t, 0.78);
    const rx = lerp(waistW * 0.5, shoulderW * 0.5, taper);
    const rz = lerp(waistD * 0.5, chestD * 0.5, Math.pow(t, 0.84));
    v.set(v.x * rx, v.y, v.z * rz);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createLongCoatSkirtPanelGeo(
  topW: number,
  botW: number,
  height: number,
  depth: number,
  archCurve = 0.048
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, height, depth, 4, 5, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5);
    const w = lerp(botW, topW, Math.pow(t, 0.85));
    const jaggedTip = (1 - t) * (Math.abs(v.x) > 0.25 ? 0.042 : -0.025);
    const curveZ = (1 - t) * archCurve;
    v.set(v.x * w, v.y - jaggedTip, v.z + curveZ);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Distinct poised, forward-leaning puppet-master walk & idle stance.
 * Both arms hold poised puppetry positions with subtle alternating wrist/finger motion.
 */
export function computePuppeteerWalkPose(
  walkPhase: number,
  isMoving: boolean,
  isControlling = false
): PuppeteerWalkPose {
  const s = Math.sin(walkPhase);
  const stride = Math.abs(s);

  if (!isMoving) {
    const breath = Math.sin(walkPhase * 0.65);
    const puppetTwitch = Math.sin(walkPhase * 1.45);
    return {
      hipsPitch: 0.03,
      hipsRollZ: 0,
      hipsYawY: 0,
      chestPitch: (isControlling ? 0.11 : 0.085) + breath * 0.012,
      chestYaw: puppetTwitch * 0.045,
      chestRoll: 0,
      headPitch: -0.05 + breath * 0.008,
      headYaw: -puppetTwitch * 0.035,
      armRX: (isControlling ? -0.92 : -0.68) + puppetTwitch * 0.10,
      armRY: -0.18,
      armRZ: -0.34,
      forearmRX: -0.62 - puppetTwitch * 0.08,
      wristRX: 0.24,
      wristRY: puppetTwitch * 0.20,
      wristRZ: -0.10,
      armLX: (isControlling ? -0.98 : -0.74) - puppetTwitch * 0.10,
      armLY: 0.18,
      armLZ: 0.34,
      forearmLX: -0.58 + puppetTwitch * 0.08,
      wristLX: 0.24,
      wristLY: -puppetTwitch * 0.20,
      wristLZ: 0.10,
      rigPitchX: 0.025,
      rigRollZ: 0,
      rigBobY: breath * 0.007,
      coatFlare: 0.04 + breath * 0.012,
      fingerCurlL: isControlling ? 0.56 + puppetTwitch * 0.14 : 0.34 + puppetTwitch * 0.10,
      fingerCurlR: isControlling ? 0.56 - puppetTwitch * 0.14 : 0.34 - puppetTwitch * 0.10,
      fingerSpreadL: isControlling ? 0.34 : 0.18,
      fingerSpreadR: isControlling ? 0.34 : 0.18
    };
  }

  return {
    hipsPitch: 0.04,
    hipsRollZ: s * 0.014,
    hipsYawY: -s * 0.024,
    chestPitch: isControlling ? 0.12 : 0.095,
    chestYaw: s * 0.042,
    chestRoll: -s * 0.012,
    headPitch: -0.06,
    headYaw: -s * 0.020,
    armRX: (isControlling ? -0.92 : -0.64) + s * 0.12,
    armRY: -0.16,
    armRZ: -0.36,
    forearmRX: -0.58,
    wristRX: 0.20,
    wristRY: s * 0.18,
    wristRZ: -0.08,
    armLX: (isControlling ? -0.96 : -0.68) - s * 0.12,
    armLY: 0.16,
    armLZ: 0.36,
    forearmLX: -0.56,
    wristLX: 0.20,
    wristLY: -s * 0.18,
    wristLZ: 0.08,
    rigPitchX: 0.036,
    rigRollZ: s * 0.012,
    rigBobY: stride * 0.013,
    coatFlare: 0.09 + stride * 0.055,
    fingerCurlL: isControlling ? 0.58 + s * 0.12 : 0.36 + s * 0.08,
    fingerCurlR: isControlling ? 0.58 - s * 0.12 : 0.36 - s * 0.08,
    fingerSpreadL: isControlling ? 0.32 : 0.18,
    fingerSpreadR: isControlling ? 0.32 : 0.18
  };
}

/**
 * Basic Attack Sequence ("Látigo de Hilos"):
 * Flicks right gauntlet hand forward while spreading articulated fingers to lash a
 * threaded violet energy pulse at the target, then returns smoothly to control stance.
 */
export function computePuppeteerBasicAttackPose(attackProgress: number): PuppeteerActionPose {
  const p = clamp01(attackProgress);

  if (p < 0.32) {
    const e = smoothstep01(p / 0.32);
    return {
      chestPitch: lerp(0.085, 0.06, e),
      chestYaw: lerp(0, 0.18, e),
      chestRoll: 0,
      headPitch: -0.05,
      headYaw: lerp(0, -0.12, e),
      armRX: lerp(-0.68, -1.06, e),
      armRY: lerp(-0.18, -0.22, e),
      armRZ: lerp(-0.34, -0.44, e),
      forearmRX: lerp(-0.62, -0.36, e),
      wristRX: lerp(0.24, -0.14, e),
      wristRY: lerp(0, 0.24, e),
      wristRZ: -0.10,
      armLX: lerp(-0.74, -0.62, e),
      armLY: 0.18,
      armLZ: 0.34,
      forearmLX: -0.58,
      wristLX: 0.22,
      wristLY: -0.10,
      wristLZ: 0.10,
      rigPitchX: 0.025,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.014, e),
      rigLungeZ: 0,
      fingerCurlL: 0.36,
      fingerCurlR: lerp(0.34, 0.08, e),
      fingerSpreadL: 0.18,
      fingerSpreadR: lerp(0.18, 0.44, e),
      gauntletGlow: lerp(0.35, 1.15, e),
      coatFlare: lerp(0.04, 0.11, e)
    };
  }

  if (p < 0.62) {
    const e = smoothstep01((p - 0.32) / 0.30);
    const snap = Math.sin(e * Math.PI);
    return {
      chestPitch: lerp(0.06, 0.12, e),
      chestYaw: lerp(0.18, -0.12, e),
      chestRoll: 0,
      headPitch: -0.06,
      headYaw: lerp(-0.12, 0.08, e),
      armRX: lerp(-1.06, -1.24, snap),
      armRY: lerp(-0.22, 0.06, e),
      armRZ: lerp(-0.44, -0.22, e),
      forearmRX: lerp(-0.36, -0.14, e),
      wristRX: lerp(-0.14, 0.36, e),
      wristRY: lerp(0.24, -0.20, e),
      wristRZ: -0.06,
      armLX: -0.68,
      armLY: 0.18,
      armLZ: 0.36,
      forearmLX: -0.54,
      wristLX: 0.22,
      wristLY: -0.14,
      wristLZ: 0.10,
      rigPitchX: 0.032,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.014 + snap * 0.010,
      rigLungeZ: 0,
      fingerCurlL: 0.40,
      fingerCurlR: lerp(0.08, 0.68, e),
      fingerSpreadL: 0.22,
      fingerSpreadR: lerp(0.44, 0.28, e),
      gauntletGlow: 1.15 + snap * 0.70,
      coatFlare: 0.11 + snap * 0.05
    };
  }

  const e = smoothstep01((p - 0.62) / 0.38);
  return {
    chestPitch: lerp(0.12, 0.085, e),
    chestYaw: lerp(-0.12, 0, e),
    chestRoll: 0,
    headPitch: -0.05,
    headYaw: lerp(0.08, 0, e),
    armRX: lerp(-1.06, -0.68, e),
    armRY: lerp(0.06, -0.18, e),
    armRZ: lerp(-0.22, -0.34, e),
    forearmRX: lerp(-0.14, -0.62, e),
    wristRX: lerp(0.36, 0.24, e),
    wristRY: lerp(-0.20, 0, e),
    wristRZ: -0.10,
    armLX: lerp(-0.68, -0.74, e),
    armLY: 0.18,
    armLZ: 0.34,
    forearmLX: -0.58,
    wristLX: 0.24,
    wristLY: 0,
    wristLZ: 0.10,
    rigPitchX: 0.025,
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: lerp(0.014, 0, e),
    rigLungeZ: 0,
    fingerCurlL: 0.36,
    fingerCurlR: lerp(0.68, 0.34, e),
    fingerSpreadL: 0.18,
    fingerSpreadR: lerp(0.28, 0.18, e),
    gauntletGlow: lerp(1.15, 0.35, e),
    coatFlare: lerp(0.11, 0.04, e)
  };
}

/**
 * Special Ability Sequence ("Control de Marioneta"):
 * Raises both gauntlets forward, spreads all articulated fingers to extend luminous threads,
 * then curls fingers tautly as threads lock onto the enemy target — without unnatural torso twisting.
 */
export function computePuppeteerAbilityPose(abilityProgress: number): PuppeteerActionPose {
  const p = clamp01(abilityProgress);

  if (p < 0.35) {
    const e = smoothstep01(p / 0.35);
    return {
      chestPitch: lerp(0.085, 0.11, e),
      chestYaw: 0,
      chestRoll: 0,
      headPitch: lerp(-0.05, -0.08, e),
      headYaw: 0,
      armRX: lerp(-0.68, -1.24, e),
      armRY: lerp(-0.18, -0.06, e),
      armRZ: lerp(-0.34, -0.46, e),
      forearmRX: lerp(-0.62, -0.22, e),
      wristRX: lerp(0.24, -0.18, e),
      wristRY: 0.16 * e,
      wristRZ: -0.08,
      armLX: lerp(-0.74, -1.20, e),
      armLY: lerp(0.18, 0.06, e),
      armLZ: lerp(0.34, 0.46, e),
      forearmLX: lerp(-0.58, -0.24, e),
      wristLX: lerp(0.24, -0.18, e),
      wristLY: -0.16 * e,
      wristLZ: 0.08,
      rigPitchX: 0.03,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.025, e),
      rigLungeZ: 0,
      fingerCurlL: lerp(0.34, 0.06, e),
      fingerCurlR: lerp(0.34, 0.06, e),
      fingerSpreadL: lerp(0.18, 0.52, e),
      fingerSpreadR: lerp(0.18, 0.52, e),
      gauntletGlow: lerp(0.35, 1.75, e),
      coatFlare: lerp(0.04, 0.18, e)
    };
  }

  if (p < 0.72) {
    const e = smoothstep01((p - 0.35) / 0.37);
    const pull = Math.sin(e * Math.PI);
    return {
      chestPitch: 0.11 + pull * 0.02,
      chestYaw: 0,
      chestRoll: 0,
      headPitch: -0.08,
      headYaw: 0,
      armRX: -1.24 + e * 0.24,
      armRY: -0.06,
      armRZ: -0.46 + e * 0.10,
      forearmRX: -0.22 - e * 0.36,
      wristRX: -0.18 + e * 0.48,
      wristRY: 0.16 - e * 0.34,
      wristRZ: -0.08,
      armLX: -1.20 + e * 0.16,
      armLY: 0.06,
      armLZ: 0.46 - e * 0.10,
      forearmLX: -0.24 - e * 0.32,
      wristLX: -0.18 + e * 0.44,
      wristLY: -0.16 + e * 0.34,
      wristLZ: 0.08,
      rigPitchX: 0.03,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.025 + pull * 0.015,
      rigLungeZ: 0,
      fingerCurlL: lerp(0.06, 0.74, e),
      fingerCurlR: lerp(0.06, 0.74, e),
      fingerSpreadL: lerp(0.52, 0.34, e),
      fingerSpreadR: lerp(0.52, 0.34, e),
      gauntletGlow: 1.75 + pull * 0.55,
      coatFlare: 0.18 + pull * 0.06
    };
  }

  const e = smoothstep01((p - 0.72) / 0.28);
  return {
    chestPitch: lerp(0.11, 0.085, e),
    chestYaw: 0,
    chestRoll: 0,
    headPitch: lerp(-0.08, -0.05, e),
    headYaw: 0,
    armRX: lerp(-1.00, -0.82, e),
    armRY: lerp(-0.06, -0.18, e),
    armRZ: lerp(-0.36, -0.34, e),
    forearmRX: lerp(-0.58, -0.62, e),
    wristRX: lerp(0.30, 0.24, e),
    wristRY: lerp(-0.18, 0, e),
    wristRZ: -0.08,
    armLX: lerp(-1.04, -0.86, e),
    armLY: lerp(0.06, 0.18, e),
    armLZ: lerp(0.36, 0.34, e),
    forearmLX: lerp(-0.56, -0.58, e),
    wristLX: lerp(0.26, 0.24, e),
    wristLY: lerp(0.18, 0, e),
    wristLZ: 0.08,
    rigPitchX: 0.025,
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: lerp(0.025, 0, e),
    rigLungeZ: 0,
    fingerCurlL: lerp(0.74, 0.52, e),
    fingerCurlR: lerp(0.74, 0.52, e),
    fingerSpreadL: lerp(0.34, 0.28, e),
    fingerSpreadR: lerp(0.34, 0.28, e),
    gauntletGlow: lerp(1.75, 0.65, e),
    coatFlare: lerp(0.18, 0.04, e)
  };
}

/**
 * Updates articulated gauntlet fingers, clockwork gears, runes, and fingertip luminescence.
 */
export function updatePuppeteerGauntlets(
  fx: PuppeteerFxHandles,
  timeSec: number,
  curlL: number,
  curlR: number,
  spreadL: number,
  spreadR: number,
  glowLevel: number,
  isControlling: boolean
): void {
  const applyToGauntlet = (
    g: PuppeteerGauntletHandle | null,
    curl: number,
    spread: number
  ) => {
    if (!g) return;
    const sign = g.side === 'L' ? 1 : -1;
    g.gearWheel.rotation.z = timeSec * (isControlling ? 3.2 : 0.9) * sign;
    g.runeMat.emissiveIntensity = 0.55 + glowLevel * 0.55;
    g.crystalMat.emissiveIntensity = 0.70 + glowLevel * 0.60;

    for (let i = 0; i < g.fingers.length; i++) {
      const f = g.fingers[i];
      const twitch = Math.sin(timeSec * (isControlling ? 7.5 : 3.2) + f.phaseOffset) * (isControlling ? 0.12 : 0.04);
      const c = clamp01(curl + twitch);
      f.root.rotation.x = 0.20 + c * 0.78;
      f.root.rotation.z = f.baseSpreadZ * (1 + spread * 1.45);
      f.tipPivot.rotation.x = 0.26 + c * 0.85;
    }
    g.thumb.rotation.x = 0.16 + curl * 0.42;
    g.thumb.rotation.z = sign * (-0.42 - spread * 0.35);

    const glowOpacity = clamp01((isControlling ? 0.85 : 0.28) + glowLevel * 0.35);
    g.fingertipGlowMat.opacity = glowOpacity;
    const tipScale = (isControlling ? 1.25 : 0.75) + glowLevel * 0.35;
    for (let i = 0; i < g.fingertipGlowMeshes.length; i++) {
      g.fingertipGlowMeshes[i].scale.setScalar(tipScale);
    }
  };

  applyToGauntlet(fx.gauntletL, curlL, spreadL);
  applyToGauntlet(fx.gauntletR, curlR, spreadR);
}

/**
 * Equips an INDEPENDENT cloned KayKit `skeleton_mage` rig as **TITIRITERO**.
 * Male enigmatic puppet master — zero staffs/rods, 2 ornate articulated gauntlet claws
 * with finger rings, clockwork/arcane plates, glowing runes & fingertip thread anchors.
 */
export function attachPuppeteerEquipment(
  clone: THREE.Object3D,
  team: 'blue' | 'red',
  options?: { castShadow?: boolean; staffObject?: THREE.Object3D | null }
): PuppeteerEquipmentResult {
  const castShadow = options?.castShadow ?? true;
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const armorGroups: THREE.Group[] = [];
  const fingerThreadAnchors: THREE.Object3D[] = [];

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

  // 2. Enigmatic Palette: Obsidian Black, Dark Plum-Violet, Polished Silver, Glowing Violet Runes
  const skinMat = trackStdMat({
    color: 0xe2ced0,
    roughness: 0.54,
    metalness: 0.02,
    emissive: 0x201129,
    emissiveIntensity: 0.07
  });
  const mouthMat = trackStdMat({
    color: 0x6b3a4b,
    roughness: 0.48,
    metalness: 0.06
  });
  const eyeWhiteMat = trackStdMat({
    color: 0xf4e8ff,
    roughness: 0.20,
    metalness: 0.0,
    emissive: 0xc4b5fd,
    emissiveIntensity: 0.25,
    preserveOriginalEmissive: true
  });
  const eyeIrisMat = trackStdMat({
    color: 0xf0abfc,
    roughness: 0.14,
    metalness: 0.08,
    emissive: 0xd946ef,
    emissiveIntensity: 1.50,
    preserveOriginalEmissive: true
  });
  const sleekHairMat = trackStdMat({
    color: 0x0b0c14,
    roughness: 0.34,
    metalness: 0.26,
    emissive: 0x160c29,
    emissiveIntensity: 0.12
  });
  const obsidianCoatMat = trackStdMat({
    color: 0x11121c,
    roughness: 0.58,
    metalness: 0.16,
    emissive: 0x0e091a,
    emissiveIntensity: 0.10,
    side: THREE.DoubleSide
  });
  const darkPlumMat = trackStdMat({
    color: 0x2e124d,
    roughness: 0.54,
    metalness: 0.16,
    emissive: 0x1d0936,
    emissiveIntensity: 0.16,
    side: THREE.DoubleSide
  });
  const gunmetalPlateMat = trackStdMat({
    color: 0x2a2f42,
    roughness: 0.30,
    metalness: 0.78
  });
  const silverMetalMat = trackStdMat({
    color: 0xd8e0ec,
    roughness: 0.22,
    metalness: 0.86
  });
  const brassClockworkMat = trackStdMat({
    color: 0xd9a441,
    roughness: 0.26,
    metalness: 0.80
  });
  const darkLeatherMat = trackStdMat({
    color: 0x15121d,
    roughness: 0.72,
    metalness: 0.12
  });
  const chestCrystalMat = trackStdMat({
    color: 0xf5d0fe,
    roughness: 0.14,
    metalness: 0.12,
    emissive: 0xc026d3,
    emissiveIntensity: 1.30,
    preserveOriginalEmissive: true
  });

  const teamClothColors = {
    blue: 0x1d4ed8,
    red: 0xb91c1c,
    neutral: 0x7e22ce
  };
  const teamClothMat = trackStdMat({
    color: team === 'blue' ? teamClothColors.blue : teamClothColors.red,
    roughness: 0.50,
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
    roughness: 0.20,
    metalness: 0.32,
    emissive: team === 'blue' ? teamEmissiveColors.blue : teamEmissiveColors.red,
    emissiveIntensity: 0.82,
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
  // A. LONG COAT TORSO, SCULPTED CHESTPLATE, SHARP HIGH COLLAR & ANGULAR PAULDRONS
  // -------------------------------------------------------------------------
  if (chestBone) {
    const chestGroup = new THREE.Group();
    chestGroup.name = 'Puppeteer_Torso';
    chestGroup.position.set(0, chestCenterY * 0.82 + 0.04, 0);

    const shoulderW = Math.max(0.88, p.cuirassWidth * 0.96);
    const waistW = shoulderW * 0.44;
    const ch = Math.max(0.60, p.cuirassHeight * 0.86);
    const chestD = Math.max(0.33, p.cuirassDepth * 0.50);
    const waistD = chestD * 0.68;

    // Obsidian inner long coat
    const coatBodyGeo = trackGeo(createSleekCoatTorsoGeo(shoulderW * 0.95, waistW * 0.96, ch * 0.98, chestD * 0.90, waistD * 0.90));
    chestGroup.add(makeMesh(coatBodyGeo, obsidianCoatMat, 'PuppeteerCoatBody'));

    // Sculpted dark metallic chestplate armor harness
    const chestPlateGeo = trackGeo(createSleekCoatTorsoGeo(shoulderW * 0.88, waistW * 0.94, ch * 0.58, chestD * 0.98, waistD * 0.96));
    const chestPlate = makeMesh(chestPlateGeo, gunmetalPlateMat, 'PuppeteerChestplate');
    chestPlate.position.set(0, ch * 0.14, 0.015);
    chestGroup.add(chestPlate);

    // Aristocratic swept coat lapels & team-colored vertical tension straps
    const lapelGeo = trackGeo(new THREE.BoxGeometry(0.11, ch * 0.56, 0.045));
    for (const side of [-1, 1] as const) {
      const lapel = makeMesh(lapelGeo, darkPlumMat, `PuppeteerCoatLapel_${side < 0 ? 'R' : 'L'}`);
      lapel.position.set(side * shoulderW * 0.30, ch * 0.18, chestD * 0.39);
      lapel.rotation.z = side * -0.22;
      lapel.rotation.y = side * -0.18;
      chestGroup.add(lapel);

      const strap = makeMesh(trackGeo(new THREE.BoxGeometry(0.075, ch * 0.66, 0.048)), teamClothMat, `PuppeteerChestStrap_${side < 0 ? 'R' : 'L'}`);
      strap.position.set(side * shoulderW * 0.18, ch * 0.08, chestD * 0.44);
      strap.rotation.z = side * 0.14;
      chestGroup.add(strap);

      const rib = makeMesh(trackGeo(new THREE.BoxGeometry(0.032, ch * 0.58, 0.056)), silverMetalMat, `PuppeteerChestSilverRib_${side < 0 ? 'R' : 'L'}`);
      rib.position.set(side * shoulderW * 0.24, ch * 0.08, chestD * 0.42);
      rib.rotation.z = side * 0.14;
      chestGroup.add(rib);
    }

    // Center arcane tension-spool chest core with deep faceted silver bezel
    const chestSocket = makeMesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.096, 0.048, 8)), silverMetalMat, 'PuppeteerChestSocket');
    chestSocket.rotation.x = Math.PI * 0.5;
    chestSocket.position.set(0, ch * 0.18, chestD * 0.49);
    chestGroup.add(chestSocket);

    const chestBezelRing = makeMesh(trackGeo(new THREE.TorusGeometry(0.078, 0.013, 5, 8)), brassClockworkMat, 'PuppeteerChestBezelRing');
    chestBezelRing.position.set(0, ch * 0.18, chestD * 0.515);
    chestGroup.add(chestBezelRing);

    const chestCrystal = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.048, 0)), chestCrystalMat, 'PuppeteerChestCrystal', true);
    chestCrystal.scale.set(0.95, 1.32, 0.62);
    chestCrystal.position.set(0, ch * 0.18, chestD * 0.525);
    chestGroup.add(chestCrystal);

    // Tall winged dramatic dark high collar framing head silhouette sharply
    const wingedCollarGeo = trackGeo(
      new THREE.CylinderGeometry(shoulderW * 0.46, shoulderW * 0.34, 0.33, 10, 1, true, Math.PI * 0.62, Math.PI * 1.76)
    );
    const wingedCollar = makeMesh(wingedCollarGeo, darkPlumMat, 'PuppeteerHighCollar');
    wingedCollar.position.set(0, ch * 0.49, -0.02);
    chestGroup.add(wingedCollar);

    const collarSilverTrim = makeMesh(
      trackGeo(new THREE.TorusGeometry(shoulderW * 0.44, 0.020, 6, 12, Math.PI * 1.38)),
      silverMetalMat,
      'PuppeteerCollarSilverTrim'
    );
    collarSilverTrim.position.set(0, ch * 0.64, -0.02);
    collarSilverTrim.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.81);
    chestGroup.add(collarSilverTrim);

    // Angular tiered gunmetal & silver shoulder pauldrons with glowing rune slits
    const angularPlateGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.075, 0.36));
    const upperRidgeGeo = trackGeo(new THREE.ConeGeometry(0.15, 0.25, 4));

    for (const side of [-1, 1] as const) {
      const pGroup = new THREE.Group();
      pGroup.name = `Puppeteer_Pauldron_${side < 0 ? 'R' : 'L'}`;
      pGroup.position.set(side * (shoulderW * 0.52 + 0.04), ch * 0.30, 0);
      pGroup.rotation.z = side * -0.28;

      const basePlate = makeMesh(angularPlateGeo, gunmetalPlateMat, `PuppeteerPauldronBase_${side < 0 ? 'R' : 'L'}`);
      pGroup.add(basePlate);

      const ridge = makeMesh(upperRidgeGeo, silverMetalMat, `PuppeteerPauldronPeak_${side < 0 ? 'R' : 'L'}`);
      ridge.position.set(side * 0.06, 0.09, 0);
      ridge.rotation.z = side * -0.45;
      pGroup.add(ridge);

      const runeBar = makeMesh(trackGeo(new THREE.BoxGeometry(0.20, 0.024, 0.38)), teamAccentMat, `PuppeteerPauldronRune_${side < 0 ? 'R' : 'L'}`, true);
      runeBar.position.set(side * 0.02, 0.024, 0);
      pGroup.add(runeBar);

      chestGroup.add(pGroup);
    }

    chestBone.add(chestGroup);
    armorGroups.push(chestGroup);
  }

  // -------------------------------------------------------------------------
  // B. TRIM WAIST (spineBone)
  // -------------------------------------------------------------------------
  if (spineBone) {
    const waistGroup = new THREE.Group();
    waistGroup.name = 'Puppeteer_Waist';
    waistGroup.position.set(0, 0.06, 0);

    const ww = Math.max(0.38, p.beltWidth * 0.50);
    const wd = Math.max(0.22, p.beltDepth * 0.39);
    const waistGeo = trackGeo(createSculptedLimbGeo(ww * 0.50, wd * 0.50, ww * 0.48, wd * 0.48, 0.25, 12, 2));
    waistGroup.add(makeMesh(waistGeo, obsidianCoatMat, 'PuppeteerWaistCoat'));

    const plumBand = makeMesh(
      trackGeo(createSculptedLimbGeo(ww * 0.53, wd * 0.53, ww * 0.51, wd * 0.51, 0.14, 12, 1)),
      darkPlumMat,
      'PuppeteerWaistPlumWrap'
    );
    plumBand.position.y = -0.02;
    waistGroup.add(plumBand);

    spineBone.add(waistGroup);
    armorGroups.push(waistGroup);
  }

  // -------------------------------------------------------------------------
  // C. METALLIC-BUCKLED BELT WITH ARCANE SPOOLS & LONG SPLIT COAT PANELS
  // -------------------------------------------------------------------------
  const coatFlaps: PuppeteerCoatFlap[] = [];
  const beltSpools: PuppeteerBeltSpool[] = [];

  if (hipsBone) {
    const pelvisGroup = new THREE.Group();
    pelvisGroup.name = 'Puppeteer_Pelvis';
    pelvisGroup.position.set(0, 0.02, 0);

    const bw = Math.max(0.46, p.beltWidth * 0.64);
    const bd = Math.max(0.27, p.beltDepth * 0.45);

    pelvisGroup.add(makeMesh(trackGeo(createSculptedLimbGeo(bw * 0.50, bd * 0.50, bw * 0.44, bd * 0.44, 0.18, 12, 1)), obsidianCoatMat, 'PuppeteerHipBase'));

    const belt = makeMesh(
      trackGeo(createSculptedLimbGeo(bw * 0.56, bd * 0.56, bw * 0.57, bd * 0.57, 0.115, 14, 1)),
      darkLeatherMat,
      'Puppeteer_Belt'
    );
    belt.position.y = 0.05;
    pelvisGroup.add(belt);

    // Ornate Metallic Clockwork Buckle
    const buckle = makeMesh(trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.048)), silverMetalMat, 'PuppeteerBeltBuckle');
    buckle.position.set(0, 0.05, bd * 0.57);
    pelvisGroup.add(buckle);

    const buckleCore = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), chestCrystalMat, 'PuppeteerBeltCrystal', true);
    buckleCore.position.set(0, 0.05, bd * 0.60);
    pelvisGroup.add(buckleCore);

    // Hanging Arcane Thread Spools on Left & Right Hips
    const spoolDrumGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.095, 10));
    const spoolFlangeGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.016, 10));

    for (const cfg of [
      { side: 1, name: 'L', phase: 0.2 },
      { side: -1, name: 'R', phase: 2.4 }
    ] as const) {
      const spoolGroup = new THREE.Group();
      spoolGroup.name = `Puppeteer_BeltSpool_${cfg.name}`;
      spoolGroup.position.set(cfg.side * bw * 0.57, 0.02, 0.06);

      const drum = makeMesh(spoolDrumGeo, teamAccentMat, `PuppeteerBeltSpoolThread_${cfg.name}`, true);
      drum.position.set(0, -0.068, 0.01);
      spoolGroup.add(drum);

      const topFlange = makeMesh(spoolFlangeGeo, silverMetalMat, `PuppeteerBeltSpoolTop_${cfg.name}`, false);
      topFlange.position.set(0, -0.022, 0.01);
      spoolGroup.add(topFlange);

      const botFlange = makeMesh(spoolFlangeGeo, silverMetalMat, `PuppeteerBeltSpoolBot_${cfg.name}`, false);
      botFlange.position.set(0, -0.114, 0.01);
      spoolGroup.add(botFlange);

      pelvisGroup.add(spoolGroup);
      beltSpools.push({
        group: spoolGroup,
        spoolWheel: drum,
        baseRotX: 0,
        baseRotZ: cfg.side * 0.08,
        phase: cfg.phase
      });
    }

    // 4 Long Sleek Coat Panels (open front so boots move cleanly)
    const flapConfigs = [
      { name: 'SideL', yaw: Math.PI * 0.48, rx: -0.18, w: 0.18, h: 0.48, frontW: 0.28, sideW: 1.0, isBack: false },
      { name: 'SideR', yaw: -Math.PI * 0.48, rx: -0.18, w: 0.18, h: 0.48, frontW: 0.28, sideW: -1.0, isBack: false },
      { name: 'BackL', yaw: Math.PI - 0.36, rx: -0.22, w: 0.22, h: 0.62, frontW: -0.95, sideW: 0.40, isBack: true },
      { name: 'BackR', yaw: -Math.PI + 0.36, rx: -0.22, w: 0.22, h: 0.62, frontW: -0.95, sideW: -0.40, isBack: true }
    ];

    for (const fc of flapConfigs) {
      const flapAnchor = new THREE.Group();
      flapAnchor.name = `Puppeteer_CoatFlap_${fc.name}`;
      const radX = Math.sin(fc.yaw) * bw * 0.50;
      const radZ = Math.cos(fc.yaw) * bd * 0.50;
      flapAnchor.position.set(radX, 0.01, radZ);

      const flapPivot = new THREE.Group();
      flapPivot.rotation.set(fc.rx, fc.yaw, 0);

      const panelGeo = trackGeo(createLongCoatSkirtPanelGeo(fc.w * 0.78, fc.w * 1.12, fc.h, 0.022));
      const panelMesh = makeMesh(panelGeo, fc.isBack ? obsidianCoatMat : darkPlumMat, `PuppeteerCoatPanel_${fc.name}`);
      panelMesh.position.y = -fc.h * 0.5;
      flapPivot.add(panelMesh);

      const trimGeo = trackGeo(new THREE.BoxGeometry(fc.w * 1.08, 0.028, 0.026));
      const trimMesh = makeMesh(trimGeo, fc.isBack ? silverMetalMat : teamClothMat, `PuppeteerCoatTrim_${fc.name}`);
      trimMesh.position.set(0, -fc.h + 0.024, 0.036);
      flapPivot.add(trimMesh);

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
  // D. ENIGMATIC HANDSOME FACE, INTENSE GLOWING VIOLET EYES & SLEEK HAIR
  // -------------------------------------------------------------------------
  if (headBone) {
    const headGroup = new THREE.Group();
    headGroup.name = 'Puppeteer_Head';
    const hcY = Math.max(0.24, Math.min(0.42, headCenter.y * 0.72));
    headGroup.position.set(0, hcY, 0.01);

    const hr = Math.max(0.22, Math.min(0.28, headSize.x * 0.36));

    // Neck
    const neck = makeMesh(trackGeo(createSculptedLimbGeo(0.10, 0.10, 0.114, 0.114, 0.18, 10, 1)), skinMat, 'Puppeteer_Neck');
    neck.position.set(0, -hr * 0.88, -0.01);
    headGroup.add(neck);

    // Cranium + sharp handsome angular jaw
    const craniumGeo = trackGeo(new THREE.SphereGeometry(hr, 16, 14));
    craniumGeo.scale(0.92, 1.06, 0.95);
    headGroup.add(makeMesh(craniumGeo, skinMat, 'PuppeteerHeadCranium'));

    const jawGeo = trackGeo(new THREE.BoxGeometry(hr * 1.04, hr * 0.78, hr * 1.02));
    const jaw = makeMesh(jawGeo, skinMat, 'PuppeteerJaw');
    jaw.position.set(0, -hr * 0.45, hr * 0.25);
    jaw.rotation.x = 0.18;
    headGroup.add(jaw);

    // Intense glowing violet eyes with sharp narrowed brows
    const eyeWGeo = trackGeo(new THREE.SphereGeometry(hr * 0.18, 10, 8));
    const irisGeo = trackGeo(new THREE.SphereGeometry(hr * 0.128, 9, 8));
    const browGeo = trackGeo(new THREE.BoxGeometry(hr * 0.40, hr * 0.068, hr * 0.08));

    for (const side of [-1, 1] as const) {
      const eyeW = makeMesh(eyeWGeo, eyeWhiteMat, `PuppeteerEyeWhite_${side < 0 ? 'R' : 'L'}`, false);
      eyeW.scale.set(1.16, 0.76, 0.48);
      eyeW.position.set(side * hr * 0.36, hr * 0.05, hr * 0.84);
      headGroup.add(eyeW);

      const iris = makeMesh(irisGeo, eyeIrisMat, `PuppeteerEyeIris_${side < 0 ? 'R' : 'L'}`, false);
      iris.scale.set(0.95, 0.95, 0.52);
      iris.position.set(side * hr * 0.35, hr * 0.05, hr * 0.90);
      headGroup.add(iris);

      const brow = makeMesh(browGeo, sleekHairMat, `PuppeteerBrow_${side < 0 ? 'R' : 'L'}`, false);
      brow.position.set(side * hr * 0.36, hr * 0.21, hr * 0.88);
      brow.rotation.z = side * -0.26;
      brow.rotation.y = side * 0.14;
      headGroup.add(brow);
    }

    const nose = makeMesh(trackGeo(new THREE.BoxGeometry(hr * 0.14, hr * 0.32, hr * 0.18)), skinMat, 'PuppeteerNose', false);
    nose.position.set(0, -hr * 0.04, hr * 0.96);
    nose.rotation.x = -0.16;
    headGroup.add(nose);

    const mouth = makeMesh(trackGeo(new THREE.BoxGeometry(hr * 0.32, hr * 0.060, hr * 0.08)), mouthMat, 'PuppeteerMouth', false);
    mouth.position.set(0, -hr * 0.38, hr * 0.86);
    headGroup.add(mouth);

    // Sleek dark hair parted sharply over forehead + collar-length framing side locks
    const hairGroup = new THREE.Group();
    hairGroup.name = 'Puppeteer_Hair';

    const crownGeo = trackGeo(new THREE.SphereGeometry(hr * 1.09, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62));
    const crown = makeMesh(crownGeo, sleekHairMat, 'PuppeteerHairCrown');
    crown.position.set(0, hr * 0.09, -hr * 0.05);
    crown.rotation.x = -0.20;
    hairGroup.add(crown);

    const napeGeo = trackGeo(createSculptedLimbGeo(hr * 0.92, hr * 0.54, hr * 0.64, hr * 0.26, hr * 1.15, 10, 2));
    const nape = makeMesh(napeGeo, sleekHairMat, 'PuppeteerHairNape');
    nape.position.set(0, -hr * 0.22, -hr * 0.56);
    nape.rotation.x = 0.16;
    hairGroup.add(nape);

    // Sleek parted bangs partially framing left brow + sharp temple locks
    const bangStrands = [
      { x: 0.28, y: 0.48, z: 0.78, rx: 0.24, ry: -0.24, rz: 0.28, w: 0.26, l: 1.05 },
      { x: 0.50, y: 0.32, z: 0.68, rx: 0.22, ry: -0.35, rz: 0.18, w: 0.22, l: 1.18 },
      { x: -0.44, y: 0.66, z: 0.64, rx: 0.28, ry: 0.32, rz: 0.42, w: 0.32, l: 0.85 },
      { x: -0.78, y: 0.05, z: 0.36, rx: 0.16, ry: 0.24, rz: -0.10, w: 0.20, l: 1.25 },
      { x: 0.78, y: 0.05, z: 0.36, rx: 0.16, ry: -0.24, rz: 0.10, w: 0.20, l: 1.25 }
    ];
    for (let i = 0; i < bangStrands.length; i++) {
      const b = bangStrands[i];
      const strandGeo = trackGeo(createSculptedLimbGeo(hr * b.w, hr * 0.18, hr * 0.07, hr * 0.06, hr * b.l, 7, 2));
      const strand = makeMesh(strandGeo, sleekHairMat, `PuppeteerHairStrand_${i}`);
      strand.position.set(hr * b.x, hr * b.y, hr * b.z);
      strand.rotation.set(b.rx, b.ry, b.rz);
      hairGroup.add(strand);
    }

    headGroup.add(hairGroup);
    headBone.add(headGroup);
    armorGroups.push(headGroup);
  }

  // -------------------------------------------------------------------------
  // E. SIGNATURE WEAPON: 2 ORNATE MAGICAL PUPPETEER GAUNTLETS WITH ARTICULATED
  //    FINGERS, FINGER RINGS, CLOCKWORK PLATES & RUNES (NO STAFF OR ROD!)
  // -------------------------------------------------------------------------
  const buildGauntlet = (
    side: 'L' | 'R',
    uArm: THREE.Bone | null,
    lArm: THREE.Bone | null,
    wBone: THREE.Bone | null
  ): PuppeteerGauntletHandle | null => {
    const sign = side === 'L' ? 1 : -1;

    if (uArm) {
      const seg = getBoneSegmentVec(uArm, lArm, new THREE.Vector3(0, -0.24, 0));
      const len = Math.max(0.20, Math.min(0.42, seg.length() * 0.94));
      const sleeve = makeMesh(
        trackGeo(createSculptedLimbGeo(0.078, 0.078, 0.068, 0.068, len, 10, 2)),
        obsidianCoatMat,
        `Puppeteer_Sleeve_${side}`
      );
      sleeve.position.copy(seg).multiplyScalar(0.5);
      sleeve.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uArm.add(sleeve);
      armorGroups.push(sleeve as unknown as THREE.Group);
    }

    const runeMat = trackStdMat({
      color: 0xd8b4fe,
      roughness: 0.20,
      metalness: 0.42,
      emissive: 0xa855f7,
      emissiveIntensity: 0.90,
      preserveOriginalEmissive: true
    });
    const crystalMat = trackStdMat({
      color: 0xf5d0fe,
      roughness: 0.14,
      metalness: 0.16,
      emissive: 0xc026d3,
      emissiveIntensity: 1.05,
      preserveOriginalEmissive: true
    });

    const gearWheelGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.022, 8));
    gearWheelGeo.rotateX(Math.PI * 0.5);
    const gearWheel = makeMesh(gearWheelGeo, brassClockworkMat, `PuppeteerGauntletGear_${side}`, false);

    if (lArm) {
      const seg = getBoneSegmentVec(lArm, wBone, new THREE.Vector3(0, -0.22, 0));
      const len = Math.max(0.18, Math.min(0.40, seg.length() * 0.96));
      const bracerGroup = new THREE.Group();
      bracerGroup.name = `Puppeteer_Bracer_${side}`;
      bracerGroup.position.copy(seg).multiplyScalar(0.50);
      bracerGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      const cuff = makeMesh(
        trackGeo(createSculptedLimbGeo(0.088, 0.088, 0.074, 0.074, len, 10, 2)),
        gunmetalPlateMat,
        `PuppeteerGauntletCuff_${side}`
      );
      bracerGroup.add(cuff);

      // Clockwork mechanical outer plate + rotating tension gear wheel
      const plate = makeMesh(trackGeo(new THREE.BoxGeometry(0.065, len * 0.65, 0.085)), silverMetalMat, `PuppeteerClockPlate_${side}`);
      plate.position.set(sign * 0.068, 0, 0.01);
      bracerGroup.add(plate);

      gearWheel.position.set(sign * 0.098, 0.01, 0.01);
      gearWheel.rotation.y = sign * Math.PI * 0.5;
      bracerGroup.add(gearWheel);

      // Filigree wrist tensioner rings framing the bracer cuff
      const tensionRing = makeMesh(trackGeo(new THREE.TorusGeometry(0.088, 0.012, 5, 12)), brassClockworkMat, `PuppeteerBracerTensionRing_${side}`);
      tensionRing.rotation.x = Math.PI * 0.5;
      tensionRing.position.y = -len * 0.34;
      bracerGroup.add(tensionRing);

      // Glowing violet rune conduit strip + embedded micro-crystal
      const conduit = makeMesh(trackGeo(new THREE.BoxGeometry(0.028, len * 0.72, 0.028)), runeMat, `PuppeteerGauntletRune_${side}`, true);
      conduit.position.set(0, 0, 0.084);
      bracerGroup.add(conduit);

      const microCrystal = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.032, 0)), crystalMat, `PuppeteerBracerCrystal_${side}`, true);
      microCrystal.scale.set(0.85, 1.35, 0.65);
      microCrystal.position.set(0, 0.02, 0.102);
      bracerGroup.add(microCrystal);

      lArm.add(bracerGroup);
      armorGroups.push(bracerGroup);
    }

    if (!wBone) return null;

    const gauntletGroup = new THREE.Group();
    gauntletGroup.name = `Puppeteer_Gauntlet_${side}`;

    // Armored dorsal palm plate + articulated knuckle guard + embedded glowing micro-crystal
    const palmGeo = trackGeo(new THREE.BoxGeometry(0.155, 0.145, 0.115));
    const palmMesh = makeMesh(palmGeo, gunmetalPlateMat, `PuppeteerGauntletPalm_${side}`);
    palmMesh.position.set(0, -0.02, 0.01);
    gauntletGroup.add(palmMesh);

    const knuckleGuard = makeMesh(trackGeo(new THREE.BoxGeometry(0.165, 0.038, 0.068)), silverMetalMat, `PuppeteerKnuckleGuard_${side}`);
    knuckleGuard.position.set(0, -0.075, 0.048);
    gauntletGroup.add(knuckleGuard);

    const palmTrim = makeMesh(trackGeo(new THREE.TorusGeometry(0.088, 0.015, 5, 10)), silverMetalMat, `PuppeteerGauntletTrim_${side}`);
    palmTrim.rotation.x = Math.PI * 0.5;
    palmTrim.position.y = 0.045;
    gauntletGroup.add(palmTrim);

    const palmCrystal = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), crystalMat, `PuppeteerPalmCrystal_${side}`, true);
    palmCrystal.scale.set(0.92, 1.30, 0.58);
    palmCrystal.position.set(0, -0.02, 0.075);
    gauntletGroup.add(palmCrystal);

    // Articulated Elongated Fingers + Metallic Finger Rings + Fingertip Thread Anchors
    const fingertipGlowMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    materials.push(fingertipGlowMat);

    const proxGeo = trackGeo(createSculptedLimbGeo(0.023, 0.023, 0.019, 0.019, 0.125, 6, 1));
    const distGeo = trackGeo(createSculptedLimbGeo(0.018, 0.018, 0.008, 0.008, 0.115, 6, 1));
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.027, 0.007, 5, 8));
    ringGeo.rotateX(Math.PI * 0.5);
    const tipGlowGeo = trackGeo(new THREE.SphereGeometry(0.025, 7, 6));

    const fingers: PuppeteerFingerHandle[] = [];
    const fingertipGlowMeshes: THREE.Mesh[] = [];
    const fingerOffsets = [
      { x: sign * -0.052, spread: sign * -0.22, hasThread: true, hasRing: true, lenScale: 0.96, phase: 0.0 },
      { x: sign * -0.016, spread: sign * -0.07, hasThread: true, hasRing: true, lenScale: 1.08, phase: 0.9 },
      { x: sign * 0.020, spread: sign * 0.08, hasThread: true, hasRing: true, lenScale: 1.00, phase: 1.8 },
      { x: sign * 0.052, spread: sign * 0.24, hasThread: false, hasRing: false, lenScale: 0.86, phase: 2.7 }
    ];

    for (let i = 0; i < fingerOffsets.length; i++) {
      const fCfg = fingerOffsets[i];
      const fRoot = new THREE.Group();
      fRoot.name = `Puppeteer_Finger_${side}_${i}`;
      fRoot.position.set(fCfg.x, -0.085, 0.015);
      fRoot.scale.setScalar(fCfg.lenScale);

      const prox = makeMesh(proxGeo, gunmetalPlateMat, `PuppeteerFingerProx_${side}_${i}`);
      prox.position.y = -0.058;
      fRoot.add(prox);

      if (fCfg.hasRing) {
        const fingerRing = makeMesh(ringGeo, i === 1 ? brassClockworkMat : silverMetalMat, `PuppeteerFingerRing_${side}_${i}`, false);
        fingerRing.position.y = -0.058;
        fRoot.add(fingerRing);
      }

      const tipPivot = new THREE.Group();
      tipPivot.position.set(0, -0.112, 0);
      const dist = makeMesh(distGeo, silverMetalMat, `PuppeteerFingerDist_${side}_${i}`);
      dist.position.y = -0.052;
      tipPivot.add(dist);

      let tipAnchor: THREE.Object3D | null = null;
      if (fCfg.hasThread) {
        tipAnchor = new THREE.Object3D();
        tipAnchor.name = `Puppeteer_FingerThreadAnchor_${side}_${i}`;
        tipAnchor.position.set(0, -0.108, 0.01);
        tipPivot.add(tipAnchor);
        fingerThreadAnchors.push(tipAnchor);

        const glowMesh = new THREE.Mesh(tipGlowGeo, fingertipGlowMat);
        glowMesh.name = `PuppeteerFingerTipGlow_${side}_${i}`;
        glowMesh.position.set(0, -0.108, 0.01);
        glowMesh.renderOrder = 14;
        tipPivot.add(glowMesh);
        fingertipGlowMeshes.push(glowMesh);
      }

      fRoot.add(tipPivot);
      gauntletGroup.add(fRoot);
      fingers.push({
        root: fRoot,
        tipPivot,
        tipAnchor,
        baseSpreadZ: fCfg.spread,
        phaseOffset: fCfg.phase + (side === 'L' ? 1.5 : 0)
      });
    }

    // Articulated Thumb with metallic band
    const thumb = new THREE.Group();
    thumb.name = `Puppeteer_Thumb_${side}`;
    thumb.position.set(sign * -0.072, -0.032, 0.035);
    const thumbSeg = makeMesh(proxGeo, gunmetalPlateMat, `PuppeteerThumbMesh_${side}`);
    thumbSeg.position.y = -0.05;
    thumbSeg.scale.set(1.0, 0.82, 1.0);
    thumb.add(thumbSeg);
    const thumbRing = makeMesh(ringGeo, silverMetalMat, `PuppeteerThumbRing_${side}`, false);
    thumbRing.position.y = -0.05;
    thumb.add(thumbRing);
    gauntletGroup.add(thumb);

    wBone.add(gauntletGroup);
    armorGroups.push(gauntletGroup);

    return {
      side,
      group: gauntletGroup,
      gearWheel,
      runeMat,
      crystalMat,
      fingertipGlowMat,
      fingertipGlowMeshes,
      fingers,
      thumb
    };
  };

  const gauntletL = buildGauntlet('L', upperArmL, lowerArmL, wristL);
  const gauntletR = buildGauntlet('R', upperArmR, lowerArmR, wristR);

  // Focal anchor placed right ahead of poised gauntlet fingertips for ranged projectiles
  const castFocusAnchor = new THREE.Object3D();
  castFocusAnchor.name = 'Puppeteer_CastFocusAnchor';
  if (wristR) {
    castFocusAnchor.position.set(0, -0.22, 0.08);
    wristR.add(castFocusAnchor);
  } else if (chestBone) {
    castFocusAnchor.position.set(-0.22, 0.16, 0.52);
    chestBone.add(castFocusAnchor);
  } else {
    castFocusAnchor.position.set(0, 1.48, 0.65);
    clone.add(castFocusAnchor);
  }

  // -------------------------------------------------------------------------
  // F. SLEEK TROUSERS & ARMORED BOOTS (upperLeg, lowerLeg, foot)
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
      const thigh = makeMesh(
        trackGeo(createSculptedLimbGeo(0.118, 0.118, 0.092, 0.092, len, 10, 2)),
        obsidianCoatMat,
        `Puppeteer_Thigh_${side}`
      );
      thigh.position.copy(seg).multiplyScalar(0.5);
      thigh.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uLeg.add(thigh);
      armorGroups.push(thigh as unknown as THREE.Group);
    }

    if (lLeg) {
      const seg = getBoneSegmentVec(lLeg, fBone, new THREE.Vector3(0, -0.26, 0));
      const len = Math.max(0.22, Math.min(0.46, seg.length() * 1.02));
      const bootGroup = new THREE.Group();
      bootGroup.name = `Puppeteer_BootLeg_${side}`;
      bootGroup.position.copy(seg).multiplyScalar(0.5);
      bootGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      bootGroup.add(makeMesh(trackGeo(createSculptedLimbGeo(0.098, 0.100, 0.076, 0.078, len, 10, 2)), darkLeatherMat, `PuppeteerBootShaft_${side}`));

      const shinPlate = makeMesh(trackGeo(new THREE.BoxGeometry(0.105, len * 0.72, 0.058)), gunmetalPlateMat, `PuppeteerBootPlate_${side}`);
      shinPlate.position.set(0, 0, 0.062);
      bootGroup.add(shinPlate);

      const silverStrap = makeMesh(trackGeo(new THREE.TorusGeometry(0.092, 0.013, 5, 10)), silverMetalMat, `PuppeteerBootBand_${side}`);
      silverStrap.rotation.x = Math.PI * 0.5;
      silverStrap.position.y = len * 0.28;
      bootGroup.add(silverStrap);

      lLeg.add(bootGroup);
      armorGroups.push(bootGroup);
    }

    if (fBone) {
      const bootGroup = new THREE.Group();
      bootGroup.name = `Puppeteer_Boot_${side}`;
      const footMesh = makeMesh(trackGeo(new THREE.BoxGeometry(0.145, 0.10, 0.29)), darkLeatherMat, `PuppeteerBootFoot_${side}`);
      footMesh.position.set(0, 0.015, 0.05);
      bootGroup.add(footMesh);

      const toeCapGeo = trackGeo(new THREE.SphereGeometry(0.070, 8, 6));
      toeCapGeo.scale(0.88, 0.70, 1.22);
      const toeCap = makeMesh(toeCapGeo, gunmetalPlateMat, `PuppeteerBootToe_${side}`);
      toeCap.position.set(0, 0.013, 0.185);
      bootGroup.add(toeCap);

      fBone.add(bootGroup);
      armorGroups.push(bootGroup);
    }
  };

  equipLeg('L', upperLegL, lowerLegL, footL);
  equipLeg('R', upperLegR, lowerLegR, footR);

  const fxHandles: PuppeteerFxHandles = {
    gauntletL,
    gauntletR,
    fingerThreadAnchors,
    castFocusAnchor,
    coatFlaps,
    beltSpools,
    eyeIrisMat,
    chestCrystalMat,
    teamClothMat,
    teamAccentMat,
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

  updatePuppeteerGauntlets(fxHandles, 0, 0.34, 0.34, 0.18, 0.18, 0.35, false);

  applyWorldStyle(clone, team);

  return {
    rightWeaponObject: castFocusAnchor,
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
