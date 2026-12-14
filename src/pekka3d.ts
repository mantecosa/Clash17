import * as THREE from 'three';
import {
  computeKayKitArmorProportions,
  inspectKayKitBoneHierarchy,
  type KayKitArmorProportions,
  type KayKitBoneAnchorMap,
  type KayKitCharacterMeasurement
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

// Classic Clash Royale P.E.K.K.A visual container proportions: wide, squat, heavy armored tank
export const PEKKA_VISUAL_SCALE = {
  x: 1.55,
  y: 1.32,
  z: 1.50
} as const;

export const PEKKA_MODEL_SCALE_MULT = PEKKA_VISUAL_SCALE.y;
export const PEKKA_HP_BAR_CLEARANCE = 0.45;

export interface PekkaFxHandles {
  hornMainMat: THREE.MeshStandardMaterial;
  hornTipMat: THREE.MeshStandardMaterial;
  hornBaseGlowMat: THREE.MeshStandardMaterial;
  eyeGlowMat: THREE.MeshStandardMaterial;
  visorGlowMat: THREE.MeshStandardMaterial;
  bladeEdgeMat: THREE.MeshStandardMaterial;
  swordGroup: THREE.Group;
  swordTipAnchor: THREE.Object3D;
  pauldronL: THREE.Group | null;
  pauldronR: THREE.Group | null;
  hornMountL: THREE.Group | null;
  hornMountR: THREE.Group | null;
  helmetGroup: THREE.Group | null;
  legBones: {
    upperLegL: THREE.Bone | null;
    lowerLegL: THREE.Bone | null;
    footL: THREE.Bone | null;
    upperLegR: THREE.Bone | null;
    lowerLegR: THREE.Bone | null;
    footR: THREE.Bone | null;
    hips: THREE.Bone | null;
  };
  baseHitFlashTimer: number;
  lastStepHalf: number;
}

export interface PekkaEquipmentResult {
  rightWeaponObject: THREE.Object3D;
  rightHandBone: THREE.Bone | null;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  armorGroups: THREE.Group[];
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>;
  proportions: KayKitArmorProportions;
  fxHandles: PekkaFxHandles;
  pekkaArms: {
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

export interface PekkaWalkPose {
  hipsPitch: number;
  hipsRollZ: number;
  hipsYawY: number;
  hipsBobY: number;
  upperLegLPitch: number;
  lowerLegLPitch: number;
  footLPitch: number;
  upperLegRPitch: number;
  lowerLegRPitch: number;
  footRPitch: number;
  legSpreadZ: number;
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
}

export interface PekkaAttackPose {
  hipsPitch: number;
  hipsYaw: number;
  upperLegFlex: number;
  lowerLegFlex: number;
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
  eyeBoost: number;
}

export interface PekkaDeathPose {
  hipsPitch: number;
  hipsDropY: number;
  chestPitch: number;
  chestRoll: number;
  upperLegLPitch: number;
  lowerLegLPitch: number;
  upperLegRPitch: number;
  lowerLegRPitch: number;
  armRX: number;
  armRZ: number;
  armLX: number;
  armLZ: number;
  swordTiltX: number;
  swordTiltZ: number;
  swordDropY: number;
  eyeFade: number;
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

/**
 * Heavy, grounded armored march for P.E.K.K.A:
 * - Deliberate, weighty stride synchronized 1:1 with ground speed (`Walking_A` + extended armored leg sweep).
 * - Heavy pelvis counter-shift, moderate shoulder roll, and upright greatsword ready guard
 *   held safely forward and outward clear of armored legs and pauldrons.
 */
export function computePekkaWalkPose(
  walkPhase: number,
  isMoving: boolean
): PekkaWalkPose {
  if (!isMoving) {
    const breath = Math.sin(walkPhase * 0.75);
    return {
      hipsPitch: -0.012,
      hipsRollZ: 0,
      hipsYawY: 0,
      hipsBobY: breath * 0.004,
      upperLegLPitch: 0,
      lowerLegLPitch: 0,
      footLPitch: 0,
      upperLegRPitch: 0,
      lowerLegRPitch: 0,
      footRPitch: 0,
      legSpreadZ: 0.04,
      chestPitch: 0.04 + breath * 0.008,
      chestYaw: 0,
      chestRoll: 0,
      headPitch: -0.025 - breath * 0.005,
      headYaw: 0,
      armRX: -0.18 + breath * 0.012,
      armRY: -0.04,
      armRZ: -0.26,
      forearmRX: -0.34,
      wristRX: 0.10,
      wristRY: 0,
      wristRZ: -0.04,
      armLX: -0.14 - breath * 0.012,
      armLY: 0.06,
      armLZ: 0.26,
      forearmLX: -0.30,
      rigPitchX: 0.012,
      rigRollZ: 0,
      rigBobY: breath * 0.004
    };
  }

  const s = Math.sin(walkPhase);
  const c = Math.cos(walkPhase);
  const stomp = Math.abs(s);
  const absC = Math.abs(c);
  const swingL = Math.max(0, -s);
  const swingR = Math.max(0, s);

  return {
    hipsPitch: -0.010 + (1 - stomp) * 0.014,
    hipsRollZ: s * 0.024,
    hipsYawY: -c * 0.034,
    hipsBobY: 0.056 - absC * 0.012,
    // Sync leg stride extension cleanly to Walking_A foot-plant phase (0 and PI) with trailing-toe clearance
    upperLegLPitch: -c * 0.14,
    lowerLegLPitch: swingL * 0.24 + Math.max(0, c) * 0.08,
    footLPitch: -Math.max(0, -c) * 0.34,
    upperLegRPitch: c * 0.14,
    lowerLegRPitch: swingR * 0.24 + Math.max(0, -c) * 0.08,
    footRPitch: -Math.max(0, c) * 0.34,
    legSpreadZ: 0.045,
    chestPitch: 0.058 + stomp * 0.014,
    chestYaw: c * 0.048,
    chestRoll: -s * 0.016,
    headPitch: -0.032,
    headYaw: -c * 0.020,
    // Keep right sword arm angled outward (-armRZ) so broad greatsword clears thigh & pauldron
    armRX: -0.18 + c * 0.09,
    armRY: -0.04 + c * 0.03,
    armRZ: -0.28 - stomp * 0.02,
    forearmRX: -0.36 - Math.max(0, c) * 0.05,
    wristRX: 0.10 + s * 0.03,
    wristRY: 0,
    wristRZ: -0.04,
    armLX: -0.15 - c * 0.12,
    armLY: 0.06 - c * 0.03,
    armLZ: 0.26 + stomp * 0.02,
    forearmLX: -0.32 - Math.max(0, -c) * 0.06,
    rigPitchX: 0.018,
    rigRollZ: s * 0.014,
    rigBobY: 0.054 - absC * 0.010
  };
}

/**
 * 5-phase heavy vertical frontal greatsword cleave for P.E.K.K.A:
 * 1. 0.00 -> 0.16 (Anticipation): Raise greatsword upward above right shoulder, blade pointing up.
 * 2. 0.16 -> 0.34 (Preparation): Slight torso coil & two-arm brace hoisting sword high overhead.
 * 3. 0.34 -> 0.52 (Downward Cleave): Crushing vertical frontal slash aimed straight forward (+Z) at target (`hitThreshold = 0.52`).
 * 4. 0.52 -> 0.72 (Impact & Follow-Through): Heavy impact shock absorption in front (never underground or behind).
 * 5. 0.72 -> 1.00 (Recovery): Smooth controlled return to ready guard stance.
 */
export function computePekkaAttackPose(attackProgress: number): PekkaAttackPose {
  const p = clamp01(attackProgress);

  if (p < 0.16) {
    const e = smoothstep01(p / 0.16);
    return {
      hipsPitch: lerp(-0.012, 0.02, e),
      hipsYaw: lerp(0, -0.06, e),
      upperLegFlex: lerp(0, -0.06, e),
      lowerLegFlex: lerp(0, 0.10, e),
      chestPitch: lerp(0.04, -0.05, e),
      chestYaw: lerp(0, -0.08, e),
      chestRoll: lerp(0, -0.02, e),
      headPitch: lerp(-0.025, 0.01, e),
      headYaw: lerp(0, 0.07, e),
      armRX: lerp(-0.18, -1.08, e),
      armRY: lerp(-0.04, 0.18, e),
      armRZ: lerp(-0.26, 0.10, e),
      forearmRX: lerp(-0.34, -0.28, e),
      wristRX: lerp(0.10, 0.34, e),
      wristRY: lerp(0, 0.18, e),
      wristRZ: lerp(-0.04, -0.24, e),
      armLX: lerp(-0.14, -0.48, e),
      armLY: lerp(0.06, -0.20, e),
      armLZ: lerp(0.26, 0.08, e),
      forearmLX: lerp(-0.30, -0.48, e),
      rigPitchX: lerp(0.012, -0.02, e),
      rigYawY: lerp(0, -0.05, e),
      rigRollZ: lerp(0, -0.015, e),
      rigBobY: lerp(0, 0.02, e),
      rigLungeZ: lerp(0, -0.02, e),
      eyeBoost: lerp(0.06, 0.16, e)
    };
  }

  if (p < 0.34) {
    const e = smoothstep01((p - 0.16) / 0.18);
    return {
      hipsPitch: lerp(0.02, -0.02, e),
      hipsYaw: lerp(-0.06, -0.10, e),
      upperLegFlex: lerp(-0.06, -0.05, e),
      lowerLegFlex: lerp(0.10, 0.09, e),
      chestPitch: lerp(-0.05, -0.12, e),
      chestYaw: lerp(-0.08, -0.12, e),
      chestRoll: lerp(-0.02, -0.02, e),
      headPitch: lerp(0.01, 0.06, e),
      headYaw: lerp(0.07, 0.11, e),
      armRX: lerp(-1.08, -1.50, e),
      armRY: lerp(0.18, 0.24, e),
      armRZ: lerp(0.10, 0.28, e),
      forearmRX: lerp(-0.28, -0.22, e),
      wristRX: lerp(0.34, 0.56, e),
      wristRY: lerp(0.18, 0.24, e),
      wristRZ: lerp(-0.24, -0.34, e),
      armLX: lerp(-0.48, -0.92, e),
      armLY: lerp(-0.20, -0.32, e),
      armLZ: lerp(0.08, -0.06, e),
      forearmLX: lerp(-0.48, -0.56, e),
      rigPitchX: lerp(-0.02, -0.04, e),
      rigYawY: lerp(-0.05, -0.08, e),
      rigRollZ: lerp(-0.015, -0.02, e),
      rigBobY: lerp(0.02, 0.04, e),
      rigLungeZ: lerp(-0.02, -0.04, e),
      eyeBoost: lerp(0.16, 0.30, e)
    };
  }

  if (p < 0.52) {
    const raw = (p - 0.34) / 0.18;
    const e = raw * raw * (1.82 - 0.82 * raw);
    return {
      hipsPitch: lerp(-0.02, 0.04, e),
      hipsYaw: lerp(-0.10, 0.04, e),
      upperLegFlex: lerp(-0.05, -0.10, e),
      lowerLegFlex: lerp(0.09, 0.18, e),
      chestPitch: lerp(-0.12, 0.19, e),
      chestYaw: lerp(-0.12, 0.07, e),
      chestRoll: lerp(-0.02, 0.02, e),
      headPitch: lerp(0.06, -0.09, e),
      headYaw: lerp(0.11, -0.05, e),
      // Drive arm straight forward-down in front of torso (+Z) aiming greatsword cleanly into target
      armRX: lerp(-1.50, -0.64, e),
      armRY: lerp(0.24, 0.16, e),
      armRZ: lerp(0.28, 0.24, e),
      forearmRX: lerp(-0.22, -0.10, e),
      wristRX: lerp(0.56, 1.02, e),
      wristRY: lerp(0.24, 0.26, e),
      wristRZ: lerp(-0.34, -0.14, e),
      armLX: lerp(-0.92, -0.44, e),
      armLY: lerp(-0.32, -0.18, e),
      armLZ: lerp(-0.06, 0.08, e),
      forearmLX: lerp(-0.56, -0.42, e),
      rigPitchX: lerp(-0.04, 0.04, e),
      rigYawY: lerp(-0.08, 0.04, e),
      rigRollZ: lerp(-0.02, 0.02, e),
      rigBobY: lerp(0.04, 0.06, e) + Math.sin(raw * Math.PI) * 0.010,
      rigLungeZ: lerp(-0.04, 0.11, e),
      eyeBoost: lerp(0.30, 0.44, e)
    };
  }

  if (p < 0.72) {
    const e = smoothstep01((p - 0.52) / 0.20);
    const bounce = Math.sin(e * Math.PI);
    return {
      hipsPitch: lerp(0.04, 0.02, e),
      hipsYaw: lerp(0.04, 0.02, e),
      upperLegFlex: lerp(-0.10, -0.08, e),
      lowerLegFlex: lerp(0.18, 0.14, e),
      chestPitch: lerp(0.19, 0.13, e) - bounce * 0.025,
      chestYaw: lerp(0.07, 0.04, e),
      chestRoll: lerp(0.02, 0.01, e),
      headPitch: lerp(-0.09, -0.06, e),
      headYaw: lerp(-0.05, -0.03, e),
      armRX: lerp(-0.64, -0.52, e) - bounce * 0.05,
      armRY: lerp(0.16, 0.12, e),
      armRZ: lerp(0.24, 0.10, e),
      forearmRX: lerp(-0.10, -0.16, e),
      wristRX: lerp(1.02, 0.72, e),
      wristRY: lerp(0.26, 0.18, e),
      wristRZ: lerp(-0.14, -0.08, e),
      armLX: lerp(-0.44, -0.32, e),
      armLY: lerp(-0.18, -0.08, e),
      armLZ: lerp(0.08, 0.16, e),
      forearmLX: lerp(-0.42, -0.36, e),
      rigPitchX: lerp(0.04, 0.03, e),
      rigYawY: lerp(0.04, 0.02, e),
      rigRollZ: lerp(0.02, 0.01, e),
      rigBobY: lerp(0.06, 0.04, e) + bounce * 0.008,
      rigLungeZ: lerp(0.11, 0.07, e),
      eyeBoost: lerp(0.44, 0.18, e)
    };
  }

  const e = smoothstep01((p - 0.72) / 0.28);
  return {
    hipsPitch: lerp(0.02, -0.012, e),
    hipsYaw: lerp(0.02, 0, e),
    upperLegFlex: lerp(-0.08, 0, e),
    lowerLegFlex: lerp(0.14, 0, e),
    chestPitch: lerp(0.13, 0.04, e),
    chestYaw: lerp(0.04, 0, e),
    chestRoll: lerp(0.01, 0, e),
    headPitch: lerp(-0.06, -0.025, e),
    headYaw: lerp(-0.03, 0, e),
    armRX: lerp(-0.52, -0.18, e),
    armRY: lerp(0.12, -0.04, e),
    armRZ: lerp(0.10, -0.26, e),
    forearmRX: lerp(-0.16, -0.34, e),
    wristRX: lerp(0.72, 0.10, e),
    wristRY: lerp(0.18, 0, e),
    wristRZ: lerp(-0.08, -0.04, e),
    armLX: lerp(-0.32, -0.14, e),
    armLY: lerp(-0.08, 0.06, e),
    armLZ: lerp(0.16, 0.26, e),
    forearmLX: lerp(-0.36, -0.30, e),
    rigPitchX: lerp(0.03, 0.012, e),
    rigYawY: lerp(0.02, 0, e),
    rigRollZ: lerp(0.01, 0, e),
    rigBobY: lerp(0.04, 0, e),
    rigLungeZ: lerp(0.07, 0, e),
    eyeBoost: lerp(0.18, 0.06, e)
  };
}

/**
 * Heavy armored collapse for P.E.K.K.A death:
 * knees buckle, armored torso drops forward, broad greatsword drops beside body, glowing eyes dim out.
 */
export function computePekkaDeathPose(deathProgress: number): PekkaDeathPose {
  const p = clamp01(deathProgress);
  const buckle = smoothstep01(p / 0.44);
  const crash = smoothstep01((p - 0.16) / 0.56);
  return {
    hipsPitch: lerp(0, 0.30, crash),
    hipsDropY: lerp(0, -0.54, crash),
    chestPitch: lerp(0, 0.72, crash),
    chestRoll: lerp(0, 0.10, crash),
    upperLegLPitch: lerp(0, -0.72, buckle),
    lowerLegLPitch: lerp(0, 1.30, buckle),
    upperLegRPitch: lerp(0, -0.58, buckle),
    lowerLegRPitch: lerp(0, 1.18, buckle),
    armRX: lerp(-0.16, 0.50, crash),
    armRZ: lerp(-0.28, -0.50, crash),
    armLX: lerp(-0.14, 0.44, crash),
    armLZ: lerp(0.26, 0.48, crash),
    swordTiltX: lerp(0, 0.80, crash),
    swordTiltZ: lerp(0, 0.32, crash),
    swordDropY: lerp(0, -0.15, crash),
    eyeFade: 1 - smoothstep01((p - 0.22) / 0.65)
  };
}

/**
 * Pure helper computing P.E.K.K.A HP bar `barY` in 2D arena canvas coordinates
 * from the live projected horn top height above the ground anchor, preserving `+0.45` clearance.
 */
export function computePekkaHpBarY(
  hornTopArenaPx: number,
  arenaW: number,
  dropOffsetY = 0
): number {
  const clearancePx = PEKKA_HP_BAR_CLEARANCE * (arenaW * 0.155);
  return -(Math.max(0, hornTopArenaPx) + clearancePx) + dropOffsetY;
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

function measureGuardSkeletonMetrics(
  clone: THREE.Object3D,
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>
): {
  measurements: KayKitCharacterMeasurement;
  proportions: KayKitArmorProportions;
  headCenter: THREE.Vector3;
  headSize: THREE.Vector3;
  chestCenterY: number;
  cloneMinY: number;
} {
  clone.updateMatrixWorld(true);
  const allMeshes: THREE.Mesh[] = [];
  const headMeshes: THREE.Mesh[] = [];
  const torsoMeshes: THREE.Mesh[] = [];

  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      const nl = (m.name || '').toLowerCase();
      if (!m.visible) return;
      if (
        nl.includes('helmet') ||
        nl.includes('cape') ||
        nl.includes('cloak') ||
        nl.includes('axe') ||
        nl.includes('shield')
      ) {
        return;
      }
      allMeshes.push(m);
      if (nl.includes('head') || nl.includes('skull') || nl.includes('jaw')) {
        headMeshes.push(m);
      } else if (nl.includes('body') || nl.includes('rib') || nl.includes('chest') || nl.includes('torso')) {
        torsoMeshes.push(m);
      }
    }
  });

  const measureInBoneSpace = (meshes: THREE.Mesh[], targetObj: THREE.Object3D): THREE.Box3 | null => {
    if (meshes.length === 0) return null;
    targetObj.updateMatrixWorld(true);
    const invTarget = new THREE.Matrix4().copy(targetObj.matrixWorld).invert();
    const mat = new THREE.Matrix4();
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    let hasAny = false;
    for (const mesh of meshes) {
      const posAttr = mesh.geometry?.attributes?.position;
      if (!posAttr) continue;
      mesh.updateMatrixWorld(true);
      mat.multiplyMatrices(invTarget, mesh.matrixWorld);
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
        box.expandByPoint(v);
        hasAny = true;
      }
    }
    return hasAny ? box : null;
  };

  const fullBox = measureInBoneSpace(allMeshes, clone);
  const fullSize = new THREE.Vector3();
  if (fullBox) fullBox.getSize(fullSize);
  const totalHeight = fullSize.y > 0.25 ? fullSize.y : 2.18;
  const cloneMinY = fullBox ? fullBox.min.y : 0;

  const headBone = anchorMap.head?.bone || anchorMap.chest?.bone || clone;
  const headBox = measureInBoneSpace(headMeshes, headBone);
  const headSize = new THREE.Vector3(0.68, 0.72, 0.74);
  const headCenter = new THREE.Vector3(0, 0.44, 0);
  if (headBox) {
    headBox.getSize(headSize);
    headBox.getCenter(headCenter);
  }

  const chestBone = anchorMap.chest?.bone || anchorMap.spine?.bone || clone;
  const torsoBox = measureInBoneSpace(torsoMeshes.length > 0 ? torsoMeshes : allMeshes, chestBone);
  const torsoSize = new THREE.Vector3(0.84, 0.92, 0.72);
  const torsoCenter = new THREE.Vector3(0, -0.10, 0);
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
    waistWidth: torsoSize.x * 0.96,
    armRadius: 0.14
  };
  const proportions = computeKayKitArmorProportions(measurements);
  const chestCenterY = Math.max(0.02, Math.min(0.24, torsoBox ? torsoCenter.y + torsoSize.y * 0.16 : 0.12));

  return {
    measurements,
    proportions,
    headCenter,
    headSize,
    chestCenterY,
    cloneMinY
  };
}

/**
 * Faceted tapered armored plate / barrel shell with independent top & bottom X/Z widths.
 * Builds heavy forged steel armor forms with zero rectangular cube silhouettes.
 */
function createBeveledArmorGeo(
  topW: number,
  botW: number,
  height: number,
  topD: number,
  botD: number,
  options?: {
    radialSegs?: number;
    heightSegs?: number;
    frontBulge?: number;
    backBulge?: number;
    backSlope?: number;
    chestPeak?: number;
    midFlare?: number;
  }
): THREE.BufferGeometry {
  const radialSegs = options?.radialSegs ?? 10;
  const heightSegs = options?.heightSegs ?? 3;
  const frontBulge = options?.frontBulge ?? 0;
  const backBulge = options?.backBulge ?? 0;
  const backSlope = options?.backSlope ?? 0;
  const chestPeak = options?.chestPeak ?? 0;
  const midFlare = options?.midFlare ?? 0;

  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5); // 0 bottom .. 1 top
    const barrel = 1 + Math.sin(t * Math.PI) * midFlare;
    const wx = lerp(botW * 0.5, topW * 0.5, Math.pow(t, 0.85)) * barrel;
    const dz = lerp(botD * 0.5, topD * 0.5, Math.pow(t, 0.88)) * barrel;
    const x = v.x * wx;
    let z = v.z * dz;

    if (v.z > 0.05) {
      const arch = Math.sin(t * Math.PI);
      const centerRidge = Math.max(0, 1 - Math.abs(v.x) * 1.12);
      z += arch * frontBulge + centerRidge * chestPeak * Math.sin(t * Math.PI * 0.92);
    } else if (v.z < -0.05) {
      const arch = Math.sin(t * Math.PI);
      z -= arch * backBulge + (1 - t) * backSlope;
    }

    v.set(x, v.y, z);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved rounded-angular pauldron shell dome spanning over the shoulder socket and upper arm.
 */
function createPauldronDomeGeo(
  width: number,
  height: number,
  depth: number
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Slightly squared angular bevel on front/back edges with heavy rounded dome top
    const x = v.x * width * 0.5;
    const y = (v.y - 0.16) * height;
    const z = v.z * depth * 0.5;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Classic Clash Royale P.E.K.K.A open V-silhouette horn:
 * Thick solid base protruding clearly outward and upward in a clean open V,
 * tapering progressively to crisp symmetric tips clearly readable from behind and above.
 */
function createPekkaHornGeo(sideSign: -1 | 1): THREE.BufferGeometry {
  // Side = +1 -> Left (+X), Side = -1 -> Right (-X)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(sideSign * 0.16, 0.04, 0.014),
    new THREE.Vector3(sideSign * 0.32, 0.14, 0.028),
    new THREE.Vector3(sideSign * 0.47, 0.29, 0.044),
    new THREE.Vector3(sideSign * 0.58, 0.45, 0.056),
    new THREE.Vector3(sideSign * 0.65, 0.58, 0.064)
  ]);

  const tubularSegs = 18;
  const radialSegs = 12;
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const points = curve.getPoints(tubularSegs);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const pt = points[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Thick armored base tapering smoothly to a crisp V-horn point
    const baseR = lerp(0.165, 0.020, Math.pow(t, 0.86));
    const rx = baseR * 1.06;
    const ry = baseR * 0.94;

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const vx = pt.x + (N.x * cos * rx + B.x * sin * ry);
      const vy = pt.y + (N.y * cos * rx + B.y * sin * ry);
      const vz = pt.z + (N.z * cos * rx + B.z * sin * ry);
      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, t);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  // Cap pointed apex cleanly along final curve tangent
  const tipCenterIdx = positions.length / 3;
  const lastPt = points[tubularSegs];
  const tipDir = curve.getTangent(1).normalize();
  positions.push(
    lastPt.x + tipDir.x * 0.032,
    lastPt.y + tipDir.y * 0.032,
    lastPt.z + tipDir.z * 0.032
  );
  uvs.push(0.5, 1);
  const tipRingStart = tubularSegs * ringStride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(tipRingStart + j, tipCenterIdx, tipRingStart + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sharp slanted triangular eye mesh (never round or boxy) for intimidating P.E.K.K.A visor glare.
 * side = +1 -> Left eye (+X), side = -1 -> Right eye (-X), slanting inward-down toward nose bridge.
 */
function createPekkaTriangularEyeGeo(
  side: -1 | 1,
  eyeW: number,
  eyeH: number,
  depth: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Outer top corner, inner bottom sharp point near nose bridge, outer lower corner
  const outerX = side * eyeW * 0.56;
  const innerX = -side * eyeW * 0.44;
  const topY = eyeH * 0.56;
  const innerLowY = -eyeH * 0.44;
  const outerMidY = -eyeH * 0.06;

  if (side > 0) {
    shape.moveTo(innerX, innerLowY);
    shape.lineTo(outerX, outerMidY);
    shape.lineTo(outerX * 0.92, topY);
  } else {
    shape.moveTo(innerX, innerLowY);
    shape.lineTo(outerX * 0.92, topY);
    shape.lineTo(outerX, outerMidY);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Heavy broad Clash Royale P.E.K.K.A greatsword blade with thick fuller spine,
 * crisp beveled cutting edges, and solid broadsword tip.
 */
function createPekkaGreatswordBladeGeo(
  baseWidth: number,
  midWidth: number,
  length: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw0 = baseWidth * 0.5;
  const hw1 = midWidth * 0.5;
  const shoulderY = length * 0.76;

  shape.moveTo(-hw0, 0);
  shape.lineTo(-hw1, shoulderY);
  shape.lineTo(0, length);
  shape.lineTo(hw1, shoulderY);
  shape.lineTo(hw0, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.44,
    bevelSize: baseWidth * 0.06,
    bevelSegments: 1,
    curveSegments: 2
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an independent, symmetric, compact & heavily armored classic Clash Royale **P.E.K.K.A**
 * on a cloned `skeleton_warrior` rig:
 * - Never mutates Guardián (`skeleton_warrior`), Valquiria, Demonio de Fuego, Nigromante, or Gólem de Piedra.
 * - Symmetric bone-aligned armor hierarchy (zero floating pauldrons, zero asymmetric back pieces).
 * - Wide, squat armored helm with slanted glowing triangular eyes (`emissiveIntensity: 0.95`) & open V-silhouette symmetric horns.
 * - Broad barrel cuirass (`#1b365d` / `#2f5a96` / `#9bb0ca` trim / `#8b5cf6` chest core) + giant spiked pauldrons.
 * - Heavy broad silver `#d8e2ef` greatsword cleanly anchored on `handslot.r`.
 */
export function attachPekkaEquipment(
  clone: THREE.Object3D,
  team: 'blue' | 'red',
  options?: { castShadow?: boolean }
): PekkaEquipmentResult {
  const castShadow = options?.castShadow ?? true;
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const armorGroups: THREE.Group[] = [];

  const trackStdMat = (
    params: THREE.MeshStandardMaterialParameters & {
      preserveOwnColor?: boolean;
      preserveOriginalEmissive?: boolean;
      preserveOwnPbr?: boolean;
      teamClothColors?: Record<'blue' | 'red' | 'neutral', number>;
      teamEmissiveColors?: Record<'blue' | 'red' | 'neutral', number>;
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
      baseEmissiveIntensity: mat.emissiveIntensity
    };
    if (teamClothColors) {
      mat.userData.teamClothColors = teamClothColors;
    }
    if (teamEmissiveColors) {
      mat.userData.teamEmissiveColors = teamEmissiveColors;
    }
    materials.push(mat);
    return mat;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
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

  // 1. Inspect base rig BEFORE hiding inherited Guardián meshes
  const anchorMap = inspectKayKitBoneHierarchy<THREE.Bone>(clone);
  const {
    proportions: p,
    headCenter,
    headSize,
    chestCenterY,
    cloneMinY
  } = measureGuardSkeletonMetrics(clone, anchorMap);

  // Hide 100% of inherited Guardián head/hair/body/weapon meshes on this P.E.K.K.A clone
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.SkinnedMesh).isSkinnedMesh) {
      child.visible = false;
    }
  });

  // 2. Clash Royale Saturated Steel-Blue & Silver-Trim P.E.K.K.A Palette
  const armorDarkMat = trackStdMat({
    color: 0x1b365d,
    roughness: 0.34,
    metalness: 0.74,
    envMapIntensity: 1.12,
    flatShading: true,
    emissive: 0x0b1a36,
    emissiveIntensity: 0.14,
    preserveOriginalEmissive: true
  });

  const armorMidMat = trackStdMat({
    color: 0x2f5a96,
    roughness: 0.29,
    metalness: 0.78,
    envMapIntensity: 1.18,
    flatShading: true,
    emissive: 0x122a4f,
    emissiveIntensity: 0.12,
    preserveOriginalEmissive: true
  });

  const steelTrimMat = trackStdMat({
    color: 0x9bb0ca,
    roughness: 0.25,
    metalness: 0.86,
    envMapIntensity: 1.24,
    flatShading: true,
    emissive: 0x1e2d44,
    emissiveIntensity: 0.08,
    preserveOriginalEmissive: true
  });

  const rivetSteelMat = trackStdMat({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.90,
    envMapIntensity: 1.25,
    flatShading: true,
    emissive: 0x24344d,
    emissiveIntensity: 0.06
  });

  const violetTrimMat = trackStdMat({
    color: 0x8b5cf6,
    roughness: 0.28,
    metalness: 0.42,
    envMapIntensity: 1.0,
    flatShading: true,
    emissive: 0x6d28d9,
    emissiveIntensity: 0.40,
    preserveOriginalEmissive: true
  });

  const jointBlackMat = trackStdMat({
    color: 0x0f172a,
    roughness: 0.72,
    metalness: 0.30,
    envMapIntensity: 0.75,
    flatShading: true,
    emissive: 0x060b16,
    emissiveIntensity: 0.08
  });

  const bladeSpineMat = trackStdMat({
    color: 0x334155,
    roughness: 0.28,
    metalness: 0.88,
    envMapIntensity: 1.15,
    flatShading: true,
    emissive: 0x0f172a,
    emissiveIntensity: 0.06
  });

  const bladeSteelMat = trackStdMat({
    color: 0xd8e2ef,
    roughness: 0.20,
    metalness: 0.90,
    envMapIntensity: 1.30,
    flatShading: true,
    emissive: 0x1e293b,
    emissiveIntensity: 0.08
  });

  const bladeEdgeMat = trackStdMat({
    color: 0xeef4fc,
    roughness: 0.14,
    metalness: 0.94,
    envMapIntensity: 1.35,
    flatShading: true,
    emissive: 0x3b4d66,
    emissiveIntensity: 0.14,
    preserveOriginalEmissive: true
  });

  // Team-reactive materials ONLY for horns, horn base glow, eyes & subtle visor slot spill
  const hornMainMat = trackStdMat({
    color: team === 'blue' ? 0x22b8ff : 0xef4444,
    roughness: 0.24,
    metalness: 0.48,
    envMapIntensity: 1.15,
    flatShading: true,
    emissive: team === 'blue' ? 0x0ea5e9 : 0xdc2626,
    emissiveIntensity: 0.44,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x22b8ff, red: 0xef4444, neutral: 0x22b8ff },
    teamEmissiveColors: { blue: 0x0ea5e9, red: 0xdc2626, neutral: 0x0ea5e9 }
  });

  const hornTipMat = trackStdMat({
    color: team === 'blue' ? 0x38bdf8 : 0xef4444,
    roughness: 0.20,
    metalness: 0.36,
    envMapIntensity: 1.10,
    flatShading: true,
    emissive: team === 'blue' ? 0x38bdf8 : 0xef4444,
    emissiveIntensity: 0.62,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 },
    teamEmissiveColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 }
  });

  const hornBaseGlowMat = trackStdMat({
    color: team === 'blue' ? 0x7dd3fc : 0xfca5a5,
    roughness: 0.22,
    metalness: 0.30,
    envMapIntensity: 1.0,
    emissive: team === 'blue' ? 0x38bdf8 : 0xef4444,
    emissiveIntensity: 0.56,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x7dd3fc, red: 0xfca5a5, neutral: 0x7dd3fc },
    teamEmissiveColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 }
  });

  const eyeGlowMat = trackStdMat({
    color: team === 'blue' ? 0x38bdf8 : 0xef4444,
    roughness: 0.16,
    metalness: 0.06,
    emissive: team === 'blue' ? 0x38bdf8 : 0xef4444,
    emissiveIntensity: 0.95,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 },
    teamEmissiveColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 }
  });

  const visorGlowMat = trackStdMat({
    color: team === 'blue' ? 0x38bdf8 : 0xef4444,
    roughness: 0.20,
    metalness: 0.0,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    emissive: team === 'blue' ? 0x38bdf8 : 0xef4444,
    emissiveIntensity: 0.82,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 },
    teamEmissiveColors: { blue: 0x38bdf8, red: 0xef4444, neutral: 0x38bdf8 }
  });

  // 3. Resolve canonical KayKit skeleton bones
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

  clone.updateMatrixWorld(true);
  const cloneWorldQuat = new THREE.Quaternion();
  clone.getWorldQuaternion(cloneWorldQuat);

  /**
   * Creates an armor socket aligned at rest-pose to character-space (+X=left, +Y=up, +Z=forward),
   * eliminating mirrored/twisted KayKit limb bone axes so L & R parts stay 100% symmetrical.
   */
  const createBoneAlignedSocket = (bone: THREE.Bone, name: string): THREE.Group => {
    const group = new THREE.Group();
    group.name = name;
    const boneQ = new THREE.Quaternion();
    bone.getWorldQuaternion(boneQ);
    group.quaternion.copy(boneQ.invert().multiply(cloneWorldQuat));
    bone.add(group);
    armorGroups.push(group);
    return group;
  };

  const getBoneSegmentInSocket = (
    parentBone: THREE.Bone,
    socketGroup: THREE.Group,
    childBone: THREE.Bone | null,
    fallbackVec: THREE.Vector3
  ): THREE.Vector3 => {
    if (!childBone || childBone === parentBone) return fallbackVec.clone();
    clone.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    childBone.getWorldPosition(wp);
    socketGroup.worldToLocal(wp);
    if (wp.lengthSq() < 1e-4) return fallbackVec.clone();
    return wp;
  };

  const UP_Y = new THREE.Vector3(0, 1, 0);

  // Measure actual shoulder span in chest space for seamless symmetric pauldron anchoring
  let shoulderJointX = 0.22;
  let shoulderJointY = 0.14;
  if (chestBone && upperArmL && upperArmR) {
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    upperArmL.getWorldPosition(pL);
    upperArmR.getWorldPosition(pR);
    chestBone.worldToLocal(pL);
    chestBone.worldToLocal(pR);
    shoulderJointX = Math.max(0.20, (Math.abs(pL.x) + Math.abs(pR.x)) * 0.5);
    shoulderJointY = (pL.y + pR.y) * 0.5;
  }

  // -------------------------------------------------------------------------
  // A. ARMORED BARREL CUIRASS + SYMMETRIC PLATED BACK + GIANT PAULDRONS
  // -------------------------------------------------------------------------
  let pauldronL: THREE.Group | null = null;
  let pauldronR: THREE.Group | null = null;

  if (chestBone) {
    const chestGroup = createBoneAlignedSocket(chestBone, 'Pekka_Torso');
    chestGroup.position.set(0, Math.max(0.05, chestCenterY * 0.85 + 0.04), 0.01);

    // Wide barrel-shaped cuirass proportions (broad across shoulders & chest, compact height)
    const cw = Math.max(1.06, p.cuirassWidth * 1.24);
    const ch = Math.max(0.56, p.cuirassHeight * 0.72);
    const cd = Math.max(0.76, p.cuirassDepth * 1.22);

    const chestCoreGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.96, cw * 0.72, ch * 0.96, cd * 0.92, cd * 0.76, {
        radialSegs: 12,
        heightSegs: 4,
        frontBulge: cd * 0.14,
        backBulge: cd * 0.11,
        backSlope: cd * 0.05,
        chestPeak: cd * 0.08,
        midFlare: 0.09
      })
    );
    const chestCore = makeMesh(chestCoreGeo, armorDarkMat, 'PekkaCuirassShell');
    chestGroup.add(chestCore);

    // Upper chest collar trim & gorget cradling helmet base cleanly
    const chestRimGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.88, cw * 0.98, ch * 0.14, cd * 0.86, cd * 0.94, {
        radialSegs: 12,
        heightSegs: 1,
        frontBulge: cd * 0.06,
        backBulge: cd * 0.05
      })
    );
    const chestRim = makeMesh(chestRimGeo, steelTrimMat, 'PekkaChestUpperTrim');
    chestRim.position.set(0, ch * 0.42, 0);
    chestGroup.add(chestRim);

    const gorgetGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.48, cw * 0.58, ch * 0.18, cd * 0.54, cd * 0.62, {
        radialSegs: 10,
        heightSegs: 1
      })
    );
    const gorget = makeMesh(gorgetGeo, steelTrimMat, 'PekkaGorgetCollar');
    gorget.position.set(0, ch * 0.52, 0.01);
    chestGroup.add(gorget);

    // Symmetrical heavy layered pectoral armor plates
    const pecGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.43, cw * 0.36, ch * 0.54, cd * 0.24, cd * 0.18, {
        radialSegs: 8,
        heightSegs: 2,
        frontBulge: cd * 0.06
      })
    );
    const pecTrimGeo = trackGeo(new THREE.BoxGeometry(cw * 0.40, ch * 0.06, cd * 0.10));
    const rivetGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 6));
    rivetGeo.rotateX(Math.PI * 0.5);

    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const pec = makeMesh(pecGeo, armorMidMat, `PekkaChestPlate_${label}`);
      pec.position.set(side * cw * 0.21, ch * 0.11, cd * 0.38);
      pec.rotation.set(-0.08, side * 0.24, side * -0.14);
      chestGroup.add(pec);

      const pecTrim = makeMesh(pecTrimGeo, steelTrimMat, `PekkaChestTrim_${label}`);
      pecTrim.position.set(side * cw * 0.21, ch * 0.30, cd * 0.46);
      pecTrim.rotation.set(-0.08, side * 0.24, side * -0.16);
      chestGroup.add(pecTrim);

      // Symmetric armor rivets on front chest plates
      for (const ry of [0.22, -0.02] as const) {
        const rivet = makeMesh(rivetGeo, rivetSteelMat, `PekkaChestRivet_${label}_${ry}`, true);
        rivet.position.set(side * cw * 0.34, ch * ry, cd * 0.45);
        rivet.rotation.y = side * 0.35;
        chestGroup.add(rivet);
      }
    }

    // Central armored sternum divider & dark recessed seam
    const sternumGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.17, cw * 0.12, ch * 0.78, cd * 0.18, cd * 0.14, {
        radialSegs: 6,
        heightSegs: 2,
        chestPeak: cd * 0.04
      })
    );
    const sternum = makeMesh(sternumGeo, steelTrimMat, 'PekkaChestCrest');
    sternum.position.set(0, ch * 0.02, cd * 0.47);
    chestGroup.add(sternum);

    // Dark violet #7c3aed chest emblem core & beveled frame
    const emblemFrameGeo = trackGeo(new THREE.OctahedronGeometry(cw * 0.105, 0));
    const emblemFrame = makeMesh(emblemFrameGeo, steelTrimMat, 'PekkaChestEmblemFrame');
    emblemFrame.position.set(0, ch * 0.14, cd * 0.54);
    emblemFrame.scale.set(1.12, 1.32, 0.42);
    chestGroup.add(emblemFrame);

    const chestStudGeo = trackGeo(new THREE.OctahedronGeometry(cw * 0.075, 0));
    const chestStud = makeMesh(chestStudGeo, violetTrimMat, 'PekkaChestCenterStud', true);
    chestStud.position.set(0, ch * 0.14, cd * 0.57);
    chestStud.scale.set(1.02, 1.24, 0.46);
    chestGroup.add(chestStud);

    // Symmetrical lower chest violet chevron bands
    const vTrimGeo = trackGeo(new THREE.BoxGeometry(cw * 0.34, ch * 0.055, cd * 0.08));
    for (const side of [-1, 1] as const) {
      const vt = makeMesh(vTrimGeo, violetTrimMat, `PekkaChestVioletTrim_${side < 0 ? 'R' : 'L'}`);
      vt.position.set(side * cw * 0.17, -ch * 0.08, cd * 0.46);
      vt.rotation.set(0, side * 0.22, side * 0.34);
      chestGroup.add(vt);
    }

    // -----------------------------------------------------------------------
    // COHESIVE SYMMETRIC ARMORED BACK (0% asymmetric or floating pieces)
    // -----------------------------------------------------------------------
    const backCarapaceGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.80, cw * 0.56, ch * 0.78, cd * 0.28, cd * 0.20, {
        radialSegs: 8,
        heightSegs: 2,
        backBulge: cd * 0.08
      })
    );
    const backCarapace = makeMesh(backCarapaceGeo, armorMidMat, 'PekkaBackPlate');
    backCarapace.position.set(0, ch * 0.06, -cd * 0.39);
    chestGroup.add(backCarapace);

    // 3 overlapping horizontal armored spinal carapace bands, strictly centered & symmetric
    for (let row = 0; row < 3; row++) {
      const wScale = 0.64 - row * 0.09;
      const bandGeo = trackGeo(
        createBeveledArmorGeo(cw * wScale, cw * (wScale - 0.06), ch * 0.20, cd * 0.20, cd * 0.18, {
          radialSegs: 8,
          heightSegs: 1,
          backBulge: cd * 0.04
        })
      );
      const band = makeMesh(
        bandGeo,
        row === 1 ? steelTrimMat : armorDarkMat,
        `PekkaBackSpineBand_${row}`
      );
      band.position.set(0, ch * (0.28 - row * 0.22), -cd * 0.47);
      band.rotation.x = 0.08;
      chestGroup.add(band);
    }

    // Symmetric left & right rear scapula plates + structural connectors + rivets
    const scapulaGeo = trackGeo(
      createBeveledArmorGeo(cw * 0.34, cw * 0.26, ch * 0.50, cd * 0.20, cd * 0.16, {
        radialSegs: 6,
        heightSegs: 2,
        backBulge: cd * 0.04
      })
    );
    const backStrapGeo = trackGeo(new THREE.BoxGeometry(cw * 0.28, ch * 0.10, cd * 0.14));
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const scap = makeMesh(scapulaGeo, armorDarkMat, `PekkaBackScapula_${label}`);
      scap.position.set(side * cw * 0.27, ch * 0.12, -cd * 0.38);
      scap.rotation.set(0.06, side * -0.26, side * 0.14);
      chestGroup.add(scap);

      const strap = makeMesh(backStrapGeo, steelTrimMat, `PekkaBackStrap_${label}`);
      strap.position.set(side * cw * 0.28, ch * 0.32, -cd * 0.34);
      strap.rotation.set(0, side * -0.28, side * 0.12);
      chestGroup.add(strap);

      const bRivet = makeMesh(rivetGeo, rivetSteelMat, `PekkaBackRivet_${label}`, true);
      bRivet.position.set(side * cw * 0.34, ch * 0.18, -cd * 0.49);
      bRivet.rotation.y = side * -0.24;
      chestGroup.add(bRivet);
    }

    // -----------------------------------------------------------------------
    // GIANT SYMMETRIC PAULDRONS (anchored cleanly on chest over shoulder sockets)
    // -----------------------------------------------------------------------
    const pDomeGeo = trackGeo(createPauldronDomeGeo(0.56, 0.44, 0.58));
    const pLowerTierGeo = trackGeo(
      createBeveledArmorGeo(0.52, 0.58, 0.15, 0.54, 0.60, {
        radialSegs: 10,
        heightSegs: 1
      })
    );
    const pTrimRimGeo = trackGeo(new THREE.TorusGeometry(0.275, 0.038, 6, 12));
    pTrimRimGeo.rotateX(Math.PI * 0.5);
    const pCrestGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.10, 0.48));
    const pSpikeGeo = trackGeo(new THREE.ConeGeometry(0.082, 0.22, 6));
    const pVioletStripGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.13, 0.34));

    const pauldronBaseY = shoulderJointY - (chestGroup.position.y) + 0.08;
    const pauldronOutX = Math.max(cw * 0.42, shoulderJointX + 0.20);

    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const pAnchor = new THREE.Group();
      pAnchor.name = `Pekka_Shoulder_${label}`;
      pAnchor.position.set(side * pauldronOutX, pauldronBaseY, 0.0);
      pAnchor.rotation.set(0, 0, side * -0.34);

      const pDome = makeMesh(pDomeGeo, armorDarkMat, `Pekka_Pauldron_${label}`);
      pDome.position.set(side * 0.04, 0.03, 0);
      pAnchor.add(pDome);

      const pTier = makeMesh(pLowerTierGeo, armorMidMat, `PekkaPauldronTier_${label}`);
      pTier.position.set(side * 0.05, -0.05, 0);
      pAnchor.add(pTier);

      const pRim = makeMesh(pTrimRimGeo, steelTrimMat, `PekkaPauldronRim_${label}`);
      pRim.position.set(side * 0.05, -0.10, 0);
      pRim.scale.set(1.0, 1.0, 1.04);
      pAnchor.add(pRim);

      const pCrest = makeMesh(pCrestGeo, steelTrimMat, `PekkaPauldronCrest_${label}`);
      pCrest.position.set(side * 0.04, 0.24, 0);
      pAnchor.add(pCrest);

      // Short sturdy armored shoulder spike ("una púa corta en cada hombro")
      const pSpike = makeMesh(pSpikeGeo, rivetSteelMat, `PekkaPauldronSpike_${label}`);
      pSpike.position.set(side * 0.10, 0.34, 0);
      pSpike.rotation.z = side * -0.26;
      pAnchor.add(pSpike);

      const pViolet = makeMesh(pVioletStripGeo, violetTrimMat, `PekkaPauldronViolet_${label}`);
      pViolet.position.set(side * 0.29, -0.02, 0);
      pAnchor.add(pViolet);

      chestGroup.add(pAnchor);
      if (side > 0) pauldronL = pAnchor;
      else pauldronR = pAnchor;
    }
  }

  // -------------------------------------------------------------------------
  // B. COMPACT MECHANICAL WAIST / ABDOMINAL PLATES (spineBone)
  // -------------------------------------------------------------------------
  if (spineBone) {
    const waistGroup = createBoneAlignedSocket(spineBone, 'Pekka_Waist');
    waistGroup.position.set(0, 0.06, 0);

    const ww = Math.max(0.68, p.beltWidth * 0.94);
    const wd = Math.max(0.54, p.beltDepth * 0.92);

    const coreGeo = trackGeo(
      createBeveledArmorGeo(ww * 0.84, ww * 0.78, 0.26, wd * 0.82, wd * 0.78, {
        radialSegs: 10,
        heightSegs: 1
      })
    );
    waistGroup.add(makeMesh(coreGeo, jointBlackMat, 'PekkaWaistJoint'));

    for (let row = 0; row < 2; row++) {
      const bandW = ww * (row === 0 ? 0.98 : 0.90);
      const bandGeo = trackGeo(
        createBeveledArmorGeo(bandW, bandW * 0.94, 0.115, wd * 0.92, wd * 0.88, {
          radialSegs: 10,
          heightSegs: 1,
          frontBulge: 0.04,
          backBulge: 0.03
        })
      );
      const band = makeMesh(bandGeo, row === 0 ? armorMidMat : armorDarkMat, `PekkaWaistPlate_${row}`);
      band.position.set(0, 0.055 - row * 0.105, 0.01);
      waistGroup.add(band);
    }
  }

  // -------------------------------------------------------------------------
  // C. HEAVY STEEL BELT & SYMMETRIC HIP TASSETS (hipsBone)
  // -------------------------------------------------------------------------
  if (hipsBone) {
    const pelvisGroup = createBoneAlignedSocket(hipsBone, 'Pekka_Pelvis');
    pelvisGroup.position.set(0, 0.02, 0);

    const bw = Math.max(0.74, p.beltWidth * 1.02);
    const bd = Math.max(0.56, p.beltDepth * 0.96);

    const beltGeo = trackGeo(
      createBeveledArmorGeo(bw * 1.02, bw * 0.88, 0.18, bd * 0.98, bd * 0.88, {
        radialSegs: 10,
        heightSegs: 1
      })
    );
    pelvisGroup.add(makeMesh(beltGeo, armorDarkMat, 'PekkaPelvisBelt'));

    const buckleGeo = trackGeo(new THREE.BoxGeometry(bw * 0.28, 0.14, bd * 0.18));
    const buckle = makeMesh(buckleGeo, steelTrimMat, 'PekkaBeltBuckle');
    buckle.position.set(0, 0.02, bd * 0.45);
    pelvisGroup.add(buckle);

    const buckleGemGeo = trackGeo(new THREE.OctahedronGeometry(0.052, 0));
    const buckleGem = makeMesh(buckleGemGeo, violetTrimMat, 'PekkaBeltVioletCore', true);
    buckleGem.position.set(0, 0.02, bd * 0.55);
    buckleGem.scale.set(1.15, 0.95, 0.48);
    pelvisGroup.add(buckleGem);

    // Front & back pelvic tassets (symmetric front & back)
    const tassetGeo = trackGeo(
      createBeveledArmorGeo(bw * 0.34, bw * 0.24, 0.19, bd * 0.16, bd * 0.11, {
        radialSegs: 6,
        heightSegs: 1
      })
    );
    const frontTasset = makeMesh(tassetGeo, armorMidMat, 'PekkaFrontTasset');
    frontTasset.position.set(0, -0.10, bd * 0.43);
    frontTasset.rotation.x = 0.08;
    pelvisGroup.add(frontTasset);

    const backTasset = makeMesh(tassetGeo, armorMidMat, 'PekkaBackTasset');
    backTasset.position.set(0, -0.10, -bd * 0.42);
    backTasset.rotation.x = -0.08;
    pelvisGroup.add(backTasset);

    const sideTassetGeo = trackGeo(
      createBeveledArmorGeo(0.20, 0.25, 0.20, 0.28, 0.32, {
        radialSegs: 6,
        heightSegs: 1
      })
    );
    for (const side of [-1, 1] as const) {
      const tasset = makeMesh(sideTassetGeo, armorDarkMat, `PekkaSideTasset_${side < 0 ? 'R' : 'L'}`);
      tasset.position.set(side * bw * 0.56, -0.04, 0.0);
      tasset.rotation.z = side * -0.24;
      pelvisGroup.add(tasset);
    }
  }

  // -------------------------------------------------------------------------
  // D. WIDE SQUAT P.E.K.K.A HELM, TRIANGULAR GLOWING EYES & CURVED HORNS
  // -------------------------------------------------------------------------
  let hornMountL: THREE.Group | null = null;
  let hornMountR: THREE.Group | null = null;
  let helmetGroup: THREE.Group | null = null;

  if (headBone) {
    const headGroup = createBoneAlignedSocket(headBone, 'Pekka_Helmet');
    helmetGroup = headGroup;

    // Wide, flattened proportions (much wider than tall — classic stocky P.E.K.K.A)
    const hx = Math.max(0.40, headSize.x * 0.56);
    const hy = Math.max(0.24, headSize.y * 0.31);
    const hz = Math.max(0.34, headSize.z * 0.46);
    const cy = Math.max(0.28, headCenter.y - headSize.y * 0.08);

    // Compact dark neck collar nestled cleanly inside gorget
    const neckGeo = trackGeo(
      createBeveledArmorGeo(hx * 1.15, hx * 1.28, 0.16, hz * 1.08, hz * 1.18, {
        radialSegs: 10,
        heightSegs: 1
      })
    );
    const neckMesh = makeMesh(neckGeo, jointBlackMat, 'PekkaNeckJoint');
    neckMesh.position.set(0, cy - hy * 0.72, 0);
    headGroup.add(neckMesh);

    // Broad, slightly flattened armored helmet shell
    const domeGeo = trackGeo(
      createBeveledArmorGeo(hx * 1.98, hx * 2.26, hy * 1.72, hz * 1.80, hz * 2.04, {
        radialSegs: 12,
        heightSegs: 3,
        frontBulge: hz * 0.10,
        backBulge: hz * 0.08,
        chestPeak: hz * 0.12
      })
    );
    const helmDome = makeMesh(domeGeo, armorDarkMat, 'PekkaHelmMainShell');
    helmDome.position.set(0, cy + hy * 0.04, 0.01);
    headGroup.add(helmDome);

    // Low wide armored crown cap (keeps helmet wide & squat)
    const crownCapGeo = trackGeo(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48));
    const crownCap = makeMesh(crownCapGeo, steelTrimMat, 'PekkaHelmCrown');
    crownCap.position.set(0, cy + hy * 0.74, 0.01);
    crownCap.scale.set(hx * 1.0, hy * 0.36, hz * 0.90);
    headGroup.add(crownCap);

    // Low steel center ridge front-to-back
    const crestGeo = trackGeo(new THREE.BoxGeometry(hx * 0.24, hy * 0.24, hz * 1.76));
    const crest = makeMesh(crestGeo, armorMidMat, 'PekkaHelmCenterCrest');
    crest.position.set(0, cy + hy * 0.92, -0.01);
    headGroup.add(crest);

    // Deep dark visor recess + soft contained ambient glow spilling from visor & outer brow openings
    const visorVoidGeo = trackGeo(new THREE.BoxGeometry(hx * 1.66, hy * 0.50, hz * 0.28));
    const visorVoid = makeMesh(visorVoidGeo, jointBlackMat, 'PekkaHelmVisorRecess', true);
    visorVoid.position.set(0, cy + hy * 0.06, hz * 0.92);
    headGroup.add(visorVoid);

    const visorSlotGlowGeo = trackGeo(new THREE.BoxGeometry(hx * 1.72, hy * 0.24, hz * 0.22));
    const visorSlotGlow = makeMesh(visorSlotGlowGeo, visorGlowMat, 'PekkaHelmVisorGlow', true);
    visorSlotGlow.position.set(0, cy + hy * 0.07, hz * 0.98);
    visorSlotGlow.renderOrder = 11;
    headGroup.add(visorSlotGlow);

    // Wide armored brow plates slanting sternly downward over the eyes + nose bridge
    const browPlateGeo = trackGeo(new THREE.BoxGeometry(hx * 1.18, hy * 0.48, hz * 0.34));
    for (const side of [-1, 1] as const) {
      const brow = makeMesh(browPlateGeo, steelTrimMat, `PekkaHelmBrow_${side < 0 ? 'R' : 'L'}`);
      brow.position.set(side * hx * 0.46, cy + hy * 0.46, hz * 0.94);
      brow.rotation.set(0.20, side * -0.22, side * 0.24);
      headGroup.add(brow);
    }

    const noseBridgeGeo = trackGeo(
      createBeveledArmorGeo(hx * 0.28, hx * 0.20, hy * 0.72, hz * 0.24, hz * 0.16, {
        radialSegs: 6,
        heightSegs: 1
      })
    );
    const noseBridge = makeMesh(noseBridgeGeo, steelTrimMat, 'PekkaHelmNoseBridge');
    noseBridge.position.set(0, cy + hy * 0.14, hz * 1.06);
    noseBridge.rotation.x = 0.08;
    headGroup.add(noseBridge);

    // Closed lower face mask & heavy armored jaw
    const jawGeo = trackGeo(
      createBeveledArmorGeo(hx * 1.88, hx * 1.48, hy * 0.74, hz * 0.70, hz * 0.56, {
        radialSegs: 8,
        heightSegs: 2,
        chestPeak: hz * 0.10
      })
    );
    const jawPlate = makeMesh(jawGeo, armorDarkMat, 'PekkaHelmFaceGuard');
    jawPlate.position.set(0, cy - hy * 0.44, hz * 0.66);
    headGroup.add(jawPlate);

    const chinTrimGeo = trackGeo(new THREE.BoxGeometry(hx * 0.54, hy * 0.44, hz * 0.22));
    const chinTrim = makeMesh(chinTrimGeo, steelTrimMat, 'PekkaHelmChinGuard');
    chinTrim.position.set(0, cy - hy * 0.46, hz * 1.02);
    chinTrim.rotation.x = -0.10;
    headGroup.add(chinTrim);

    // Symmetric face mask vents
    const ventGeo = trackGeo(new THREE.BoxGeometry(hx * 0.085, hy * 0.30, hz * 0.14));
    for (const side of [-1, 1] as const) {
      for (const offset of [0.42, 0.64] as const) {
        const vent = makeMesh(ventGeo, jointBlackMat, `PekkaHelmVent_${side < 0 ? 'R' : 'L'}_${offset}`, true);
        vent.position.set(side * hx * offset, cy - hy * 0.42, hz * 0.99);
        vent.rotation.y = side * 0.20;
        headGroup.add(vent);
      }
    }

    // Bulky symmetric side cheek plates & rear neck guard (framing subtle lateral visor light spill)
    const cheekGeo = trackGeo(new THREE.BoxGeometry(hx * 0.36, hy * 0.92, hz * 0.92));
    const sideVisorSpillGeo = trackGeo(new THREE.BoxGeometry(hx * 0.12, hy * 0.18, hz * 0.52));
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const cheek = makeMesh(cheekGeo, armorMidMat, `PekkaHelmCheekPlate_${label}`);
      cheek.position.set(side * hx * 1.02, cy - hy * 0.08, hz * 0.36);
      cheek.rotation.set(0, side * 0.18, side * -0.08);
      headGroup.add(cheek);

      const sideSpill = makeMesh(sideVisorSpillGeo, visorGlowMat, `PekkaHelmSideGlow_${label}`, true);
      sideSpill.position.set(side * hx * 0.92, cy + hy * 0.10, hz * 0.62);
      sideSpill.rotation.y = side * 0.18;
      sideSpill.renderOrder = 11;
      headGroup.add(sideSpill);
    }

    const helmBackGuardGeo = trackGeo(
      createBeveledArmorGeo(hx * 1.64, hx * 1.88, hy * 0.96, hz * 0.48, hz * 0.58, {
        radialSegs: 8,
        heightSegs: 1,
        backBulge: hz * 0.08
      })
    );
    const helmBackGuard = makeMesh(helmBackGuardGeo, steelTrimMat, 'PekkaHelmBackGuard');
    helmBackGuard.position.set(0, cy - hy * 0.16, -hz * 0.68);
    headGroup.add(helmBackGuard);

    // Slanted, sharp triangular team-colored eyes (visible cleanly from overhead arena camera)
    const eyeW = hx * 0.54;
    const eyeH = hy * 0.34;
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const eyeGeo = trackGeo(createPekkaTriangularEyeGeo(side, eyeW, eyeH, hz * 0.14));
      const eye = makeMesh(eyeGeo, eyeGlowMat, `PekkaEye_${label}`, true);
      eye.position.set(side * hx * 0.48, cy + hy * 0.08, hz * 1.04);
      // Slight upward pitch (-0.22) ensures crisp triangular silhouette from 48° arena camera
      eye.rotation.set(-0.22, side * 0.18, 0);
      eye.renderOrder = 12;
      headGroup.add(eye);
    }

    // Two bold, thick, symmetric V-silhouette horns flaring outward & upward (clearly visible from rear/overhead)
    const hornCollarGeo = trackGeo(new THREE.CylinderGeometry(hy * 0.50, hy * 0.58, hx * 0.24, 10));
    const hornBaseGlowGeo = trackGeo(new THREE.TorusGeometry(hy * 0.48, hy * 0.10, 6, 12));
    const hornAccentRingGeo = trackGeo(new THREE.TorusGeometry(hy * 0.42, hy * 0.075, 6, 12));

    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'R' : 'L';
      const hornMount = new THREE.Group();
      hornMount.name = `Pekka_Horn_${label}`;
      hornMount.position.set(side * hx * 0.94, cy + hy * 0.22, 0.02);

      const collar = makeMesh(hornCollarGeo, steelTrimMat, `PekkaHornCollar_${label}`);
      collar.rotation.z = side * -Math.PI * 0.44;
      hornMount.add(collar);

      const baseGlow = makeMesh(hornBaseGlowGeo, hornBaseGlowMat, `PekkaHornGlowBase_${label}`, true);
      baseGlow.position.set(side * hx * 0.10, 0.015, 0);
      baseGlow.rotation.y = Math.PI * 0.5;
      baseGlow.rotation.x = side * 0.12;
      hornMount.add(baseGlow);

      const violetBand = makeMesh(hornAccentRingGeo, violetTrimMat, `PekkaHornRing_${label}`);
      violetBand.position.set(side * hx * 0.04, 0.0, 0);
      violetBand.rotation.y = Math.PI * 0.5;
      hornMount.add(violetBand);

      const hornGeo = trackGeo(createPekkaHornGeo(side));
      const hornMesh = makeMesh(hornGeo, hornMainMat, `PekkaHornBlade_${label}`);
      const hScale = hx * 1.66;
      hornMesh.scale.setScalar(hScale);
      hornMount.add(hornMesh);

      // Crisp glowing tip spire aligned seamlessly onto V-horn endpoint (0.65, 0.58, 0.064) * hScale
      const tipSpireGeo = trackGeo(new THREE.ConeGeometry(hx * 0.095, hy * 0.44, 8));
      const tipSpire = makeMesh(tipSpireGeo, hornTipMat, `PekkaHornTip_${label}`, true);
      tipSpire.position.set(side * 0.655 * hScale, 0.59 * hScale, 0.065 * hScale);
      tipSpire.rotation.set(0.08, 0, side * -0.58);
      hornMount.add(tipSpire);

      headGroup.add(hornMount);
      if (side > 0) hornMountL = hornMount;
      else hornMountR = hornMount;
    }
  }

  // -------------------------------------------------------------------------
  // E. THICK ARMORED ARMS, ELBOW GUARDS, FLARED BRACERS & HEAVY GAUNTLETS
  // -------------------------------------------------------------------------
  const buildArmChain = (
    upperBone: THREE.Bone | null,
    lowerBone: THREE.Bone | null,
    handBone: THREE.Bone | null,
    side: -1 | 1,
    label: 'L' | 'R'
  ) => {
    if (upperBone) {
      const upperSocket = createBoneAlignedSocket(upperBone, `Pekka_UpperArmSocket_${label}`);
      const armSeg = getBoneSegmentInSocket(upperBone, upperSocket, lowerBone, new THREE.Vector3(side * 0.24, 0, 0));
      const armLen = Math.max(0.24, armSeg.length() * 1.06);
      const armDir = armSeg.clone().normalize();
      const armQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, armDir);

      // Black mechanical ball joint inside pauldron socket
      const shJointGeo = trackGeo(new THREE.SphereGeometry(0.145, 8, 6));
      upperSocket.add(makeMesh(shJointGeo, jointBlackMat, `PekkaShoulderJoint_${label}`));

      const bicepGroup = new THREE.Group();
      bicepGroup.name = `Pekka_UpperArm_${label}`;
      bicepGroup.position.copy(armSeg).multiplyScalar(0.52);
      bicepGroup.quaternion.copy(armQuat);

      const bicepGeo = trackGeo(
        createBeveledArmorGeo(0.28, 0.24, armLen * 0.96, 0.28, 0.24, {
          radialSegs: 8,
          heightSegs: 2
        })
      );
      bicepGroup.add(makeMesh(bicepGeo, armorDarkMat, `PekkaUpperArm_${label}`));
      upperSocket.add(bicepGroup);
    }

    if (lowerBone) {
      const lowerSocket = createBoneAlignedSocket(lowerBone, `Pekka_Forearm_${label}`);
      const foreSeg = getBoneSegmentInSocket(lowerBone, lowerSocket, handBone, new THREE.Vector3(side * 0.24, 0, 0));
      const foreLen = Math.max(0.24, foreSeg.length() * 1.06);
      const foreDir = foreSeg.clone().normalize();
      const foreQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, foreDir);

      // Black mechanical elbow ball joint
      const elbowGeo = trackGeo(new THREE.SphereGeometry(0.125, 8, 6));
      lowerSocket.add(makeMesh(elbowGeo, jointBlackMat, `PekkaElbowJoint_${label}`));

      // Symmetric elbow cop pointing strictly toward -Z (true back of elbow on both L & R!)
      const elbowCopGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.16, 4));
      const elbowCop = makeMesh(elbowCopGeo, steelTrimMat, `PekkaElbowGuard_${label}`);
      elbowCop.position.set(0, 0.02, -0.13);
      elbowCop.rotation.set(-Math.PI * 0.45, Math.PI * 0.25, 0);
      lowerSocket.add(elbowCop);

      const foreBody = new THREE.Group();
      foreBody.position.copy(foreSeg).multiplyScalar(0.52);
      foreBody.quaternion.copy(foreQuat);

      // Thick flared heavy steel bracer
      const bracerGeo = trackGeo(
        createBeveledArmorGeo(0.31, 0.25, foreLen * 0.96, 0.31, 0.25, {
          radialSegs: 8,
          heightSegs: 2
        })
      );
      foreBody.add(makeMesh(bracerGeo, armorMidMat, `PekkaForearmBracer_${label}`));

      const cuffGeo = trackGeo(
        createBeveledArmorGeo(0.34, 0.32, 0.08, 0.34, 0.32, {
          radialSegs: 8,
          heightSegs: 1
        })
      );
      const cuff = makeMesh(cuffGeo, steelTrimMat, `PekkaBracerCuff_${label}`);
      cuff.position.y = foreLen * 0.32;
      foreBody.add(cuff);

      lowerSocket.add(foreBody);
    }

    if (handBone) {
      const handGroup = createBoneAlignedSocket(handBone, `Pekka_Gauntlet_${label}`);

      // Large armored gauntlet palm & knuckle guard symmetric across L/R
      const palmGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.19, 0.20));
      const palm = makeMesh(palmGeo, armorDarkMat, `PekkaGauntletPalm_${label}`);
      palm.position.set(0, 0.02, 0.02);
      handGroup.add(palm);

      const knuckleGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.10, 0.13));
      const knuckle = makeMesh(knuckleGeo, steelTrimMat, `PekkaGauntletKnuckle_${label}`);
      knuckle.position.set(0, 0.02, 0.10);
      handGroup.add(knuckle);

      const fingerGeo = trackGeo(new THREE.BoxGeometry(0.056, 0.11, 0.062));
      for (let f = 0; f < 3; f++) {
        const finger = makeMesh(fingerGeo, jointBlackMat, `PekkaFinger_${label}_${f}`);
        finger.position.set((f - 1) * 0.062, -0.05, 0.10);
        finger.rotation.x = 0.55;
        handGroup.add(finger);
      }
    }
  };

  buildArmChain(upperArmL, lowerArmL, wristL, 1, 'L');
  buildArmChain(upperArmR, lowerArmR, wristR, -1, 'R');

  // -------------------------------------------------------------------------
  // F. SHORT STOCKY ARMORED LEGS, SYMMETRIC KNEE SHIELDS & WAR-BOOTS
  // -------------------------------------------------------------------------
  const buildLegChain = (
    thighBone: THREE.Bone | null,
    shinBone: THREE.Bone | null,
    footBone: THREE.Bone | null,
    side: -1 | 1,
    label: 'L' | 'R'
  ) => {
    const stanceX = side * 0.065;

    if (thighBone) {
      const thighSocket = createBoneAlignedSocket(thighBone, `Pekka_Thigh_${label}`);
      thighSocket.position.set(stanceX, 0, 0);

      const thighSeg = getBoneSegmentInSocket(thighBone, thighSocket, shinBone, new THREE.Vector3(0, -0.24, 0));
      const thighLen = Math.max(0.22, thighSeg.length());
      const thighDir = thighSeg.clone().normalize();
      const thighQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, thighDir);

      const hipJointGeo = trackGeo(new THREE.SphereGeometry(0.145, 8, 6));
      thighSocket.add(makeMesh(hipJointGeo, jointBlackMat, `PekkaHipJoint_${label}`));

      const thighBody = new THREE.Group();
      thighBody.position.copy(thighSeg).multiplyScalar(0.52);
      thighBody.quaternion.copy(thighQuat);

      const thighGeo = trackGeo(
        createBeveledArmorGeo(0.34, 0.38, thighLen * 0.96, 0.34, 0.38, {
          radialSegs: 8,
          heightSegs: 2
        })
      );
      thighBody.add(makeMesh(thighGeo, armorDarkMat, `PekkaThighArmor_${label}`));

      const cuisseTrimGeo = trackGeo(new THREE.BoxGeometry(0.14, thighLen * 0.58, 0.16));
      const cuisseTrim = makeMesh(cuisseTrimGeo, armorMidMat, `PekkaThighOuterPlate_${label}`);
      cuisseTrim.position.set(side * 0.13, 0.0, 0.02);
      thighBody.add(cuisseTrim);

      thighSocket.add(thighBody);
    }

    if (shinBone) {
      const shinSocket = createBoneAlignedSocket(shinBone, `Pekka_Shin_${label}`);
      shinSocket.position.set(stanceX, 0, 0);

      const shinSeg = getBoneSegmentInSocket(shinBone, shinSocket, footBone, new THREE.Vector3(0, -0.22, 0));
      const shinLen = Math.max(0.20, shinSeg.length());
      const shinDir = shinSeg.clone().normalize();
      const shinQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, shinDir);

      const kneeJointGeo = trackGeo(new THREE.SphereGeometry(0.135, 8, 6));
      shinSocket.add(makeMesh(kneeJointGeo, jointBlackMat, `PekkaKneeJoint_${label}`));

      // Symmetric forward-facing steel knee shield (+Z)
      const kneeShieldGeo = trackGeo(
        createBeveledArmorGeo(0.26, 0.20, 0.22, 0.16, 0.12, {
          radialSegs: 6,
          heightSegs: 1,
          chestPeak: 0.04
        })
      );
      const kneeShield = makeMesh(kneeShieldGeo, steelTrimMat, `PekkaKneeGuard_${label}`);
      kneeShield.position.set(0, -0.01, 0.15);
      shinSocket.add(kneeShield);

      const shinBody = new THREE.Group();
      shinBody.position.copy(shinSeg).multiplyScalar(0.52);
      shinBody.quaternion.copy(shinQuat);

      const greaveGeo = trackGeo(
        createBeveledArmorGeo(0.38, 0.34, shinLen * 0.96, 0.40, 0.36, {
          radialSegs: 8,
          heightSegs: 2,
          frontBulge: 0.04
        })
      );
      shinBody.add(makeMesh(greaveGeo, armorDarkMat, `PekkaGreave_${label}`));

      const shinRidgeGeo = trackGeo(new THREE.BoxGeometry(0.13, shinLen * 0.72, 0.10));
      const shinRidge = makeMesh(shinRidgeGeo, armorMidMat, `PekkaShinRidge_${label}`);
      shinRidge.position.set(0, 0, 0.155);
      shinBody.add(shinRidge);

      shinSocket.add(shinBody);
    }

    if (footBone) {
      clone.updateMatrixWorld(true);
      const footWorld = new THREE.Vector3();
      footBone.getWorldPosition(footWorld);
      const footInClone = clone.worldToLocal(footWorld.clone());
      const distToFloor = Math.max(0.09, footInClone.y - cloneMinY);

      const footGroup = createBoneAlignedSocket(footBone, `Pekka_Boot_${label}`);
      footGroup.position.set(stanceX, 0, 0);

      const footH = Math.min(0.15, Math.max(0.11, distToFloor * 0.94));
      const footCenterY = -distToFloor + footH * 0.52;

      const sabatonBaseGeo = trackGeo(
        createBeveledArmorGeo(0.34, 0.38, footH, 0.44, 0.48, {
          radialSegs: 8,
          heightSegs: 1
        })
      );
      const sabatonBase = makeMesh(sabatonBaseGeo, armorDarkMat, `PekkaBootBase_${label}`);
      sabatonBase.position.set(0, footCenterY, 0.075);
      footGroup.add(sabatonBase);

      const toePlateGeo = trackGeo(
        createBeveledArmorGeo(0.26, 0.30, footH * 0.78, 0.25, 0.28, {
          radialSegs: 6,
          heightSegs: 1
        })
      );
      const toePlate = makeMesh(toePlateGeo, steelTrimMat, `PekkaBootToe_${label}`);
      toePlate.position.set(0, footCenterY - footH * 0.08, 0.25);
      footGroup.add(toePlate);
    }
  };

  buildLegChain(upperLegL, lowerLegL, footL, 1, 'L');
  buildLegChain(upperLegR, lowerLegR, footR, -1, 'R');

  // -------------------------------------------------------------------------
  // G. BROAD SILVER P.E.K.K.A GREATSWORD (cleanly anchored on handslot.r)
  // -------------------------------------------------------------------------
  const swordHandBone =
    anchorMap.handSlotR?.bone ||
    anchorMap.handR?.bone ||
    anchorMap.wristR?.bone ||
    lowerArmR ||
    chestBone;

  const swordGroup = new THREE.Group();
  swordGroup.name = 'Pekka_Greatsword';

  // 1. Heavy faceted pommel & thick dark wrapped grip
  const pommelGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
  const pommel = makeMesh(pommelGeo, steelTrimMat, 'PekkaSwordPommel');
  pommel.position.y = -0.32;
  pommel.scale.set(1.08, 0.85, 0.88);
  swordGroup.add(pommel);

  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.064, 0.44, 8));
  const grip = makeMesh(gripGeo, jointBlackMat, 'PekkaSwordHilt');
  grip.position.y = -0.06;
  swordGroup.add(grip);

  const gripRingGeo = trackGeo(new THREE.TorusGeometry(0.064, 0.014, 5, 10));
  gripRingGeo.rotateX(Math.PI * 0.5);
  for (let r = 0; r < 3; r++) {
    const ring = makeMesh(gripRingGeo, steelTrimMat, `PekkaSwordGripRing_${r}`);
    ring.position.y = -0.19 + r * 0.13;
    swordGroup.add(ring);
  }

  // 2. Heavy dark rectangular crossguard + metallic bolster + violet seal
  const guardCoreGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.135, 0.175));
  const guardCore = makeMesh(guardCoreGeo, steelTrimMat, 'PekkaSwordCrossguard');
  guardCore.position.y = 0.21;
  swordGroup.add(guardCore);

  const guardCapGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.17, 0.19));
  for (const side of [-1, 1] as const) {
    const cap = makeMesh(guardCapGeo, armorDarkMat, `PekkaSwordGuardCap_${side < 0 ? 'R' : 'L'}`);
    cap.position.set(side * 0.28, 0.21, 0);
    swordGroup.add(cap);
  }

  const bolsterGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.13, 0.18));
  const bolster = makeMesh(bolsterGeo, armorMidMat, 'PekkaSwordBolster');
  bolster.position.y = 0.28;
  swordGroup.add(bolster);

  const guardGemGeo = trackGeo(new THREE.OctahedronGeometry(0.056, 0));
  for (const zDir of [-1, 1] as const) {
    const gem = makeMesh(guardGemGeo, violetTrimMat, `PekkaSwordGuardGem_${zDir > 0 ? 'F' : 'B'}`, true);
    gem.position.set(0, 0.215, zDir * 0.10);
    gem.scale.set(1.12, 1.0, 0.48);
    swordGroup.add(gem);
  }

  // 3. Broad, thick silver #cbd5e1 blade with honed bevel cutting edges & dark spine fuller
  const bladeLen = 1.24;
  const bladeBaseY = 0.31;

  const edgeGeo = trackGeo(createPekkaGreatswordBladeGeo(0.39, 0.34, bladeLen, 0.024));
  const bladeEdgeMesh = makeMesh(edgeGeo, bladeEdgeMat, 'PekkaSwordBladeEdge');
  bladeEdgeMesh.position.y = bladeBaseY;
  swordGroup.add(bladeEdgeMesh);

  const bodyGeo = trackGeo(createPekkaGreatswordBladeGeo(0.32, 0.27, bladeLen * 0.94, 0.050));
  const bladeBodyMesh = makeMesh(bodyGeo, bladeSteelMat, 'PekkaSwordBladeBody');
  bladeBodyMesh.position.y = bladeBaseY;
  swordGroup.add(bladeBodyMesh);

  const fullerGeo = trackGeo(createPekkaGreatswordBladeGeo(0.11, 0.065, bladeLen * 0.78, 0.074));
  const fullerMesh = makeMesh(fullerGeo, bladeSpineMat, 'PekkaSwordFuller');
  fullerMesh.position.y = bladeBaseY + 0.02;
  swordGroup.add(fullerMesh);

  const swordTipAnchor = new THREE.Object3D();
  swordTipAnchor.name = 'Pekka_SwordTipAnchor';
  swordTipAnchor.position.set(0, bladeBaseY + bladeLen * 0.88, 0);
  swordGroup.add(swordTipAnchor);

  // In handslot.r: +Y is forward (+Z), -X is up (+Y), +Z is outward (-X).
  // Orient cutting edge (+X of swordGroup) into the vertical cleave plane and lift tip cleanly forward-upward.
  swordGroup.position.set(-0.02, 0.04, 0.03);
  swordGroup.rotation.set(0.0, 0.28, 0.64);

  if (swordHandBone) {
    swordHandBone.add(swordGroup);
  } else {
    clone.add(swordGroup);
  }
  armorGroups.push(swordGroup);

  // 4. Sync ONLY horns, horn base glow & visor eyes with team colors via WorldStyle
  applyWorldStyle(clone, team, { force: true });

  const fxHandles: PekkaFxHandles = {
    hornMainMat,
    hornTipMat,
    hornBaseGlowMat,
    eyeGlowMat,
    visorGlowMat,
    bladeEdgeMat,
    swordGroup,
    swordTipAnchor,
    pauldronL,
    pauldronR,
    hornMountL,
    hornMountR,
    helmetGroup,
    legBones: {
      upperLegL,
      lowerLegL,
      footL,
      upperLegR,
      lowerLegR,
      footR,
      hips: hipsBone
    },
    baseHitFlashTimer: 0,
    lastStepHalf: -1
  };

  return {
    rightWeaponObject: swordGroup,
    rightHandBone: swordHandBone || null,
    materials,
    geometries,
    armorGroups,
    anchorMap,
    proportions: p,
    fxHandles,
    pekkaArms: {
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
