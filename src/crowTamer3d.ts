import * as THREE from 'three';
import {
  computeKayKitArmorProportions,
  inspectKayKitBoneHierarchy,
  type KayKitArmorProportions,
  type KayKitBoneAnchorMap,
  type KayKitCharacterMeasurement
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

export type CrowFlightMode = 'hover' | 'flap' | 'glide' | 'circle' | 'dive' | 'takeoff' | 'land';

export const CROW_TAMER_HERO_SCALE_MULT = 1.50;
export const CROW_TAMER_AMBIENT_CROW_SCALE = 0.46;

/**
 * Computes the exact world-unit scale of Domadora's spawn/ambient crows
 * (`mageNormScale * 1.50 * 0.46`) so combat `crow_summon` units match
 * the spawn crows identically in size and proportions.
 */
export function computeUnifiedCrowScale(mageNormScale: number): number {
  return mageNormScale * CROW_TAMER_HERO_SCALE_MULT * CROW_TAMER_AMBIENT_CROW_SCALE;
}

export interface Crow3DHandles {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  wingL: THREE.Group;
  wingTipL: THREE.Group;
  wingR: THREE.Group;
  wingTipR: THREE.Group;
  tailGroup: THREE.Group;
  talonsGroup: THREE.Group;
  eyeMat: THREE.MeshStandardMaterial;
  featherMat: THREE.MeshStandardMaterial;
  teamRibbonMat: THREE.MeshStandardMaterial;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  phaseOffset: number;
}

export interface CrowTamerSkirtFlap {
  group: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
  sideWeight: number;
  frontWeight: number;
}

export interface CrowTamerCharm {
  group: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
}

export interface CrowTamerFxHandles {
  hairBackUpper: THREE.Group;
  hairBackLower: THREE.Group;
  skirtFlaps: CrowTamerSkirtFlap[];
  beltCharms: CrowTamerCharm[];
  staffGroup: THREE.Group;
  staffTipAnchor: THREE.Object3D;
  staffCrystalMesh: THREE.Mesh;
  staffCrystalMat: THREE.MeshStandardMaterial;
  staffAuraMesh: THREE.Mesh;
  staffAuraMat: THREE.MeshBasicMaterial;
  staffRuneRing: THREE.Mesh;
  staffRuneMat: THREE.MeshStandardMaterial;
  handEnergyOrb: THREE.Mesh;
  handEnergyMat: THREE.MeshBasicMaterial;
  eyeIrisMat: THREE.MeshStandardMaterial;
  teamClothMat: THREE.MeshStandardMaterial;
  teamAccentMat: THREE.MeshStandardMaterial;
  ambientFlockGroup: THREE.Group;
  ambientCrows: Array<{
    crow: Crow3DHandles;
    angleOffset: number;
    orbitRadius: number;
    heightBase: number;
    speedMult: number;
  }>;
  ambientElapsed: number;
  ambientDone: boolean;
  abilityCastGlow: number;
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

export interface CrowTamerEquipmentResult {
  rightWeaponObject: THREE.Object3D;
  staffGroup: THREE.Group;
  rightHandBone: THREE.Bone | null;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  armorGroups: THREE.Group[];
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>;
  proportions: KayKitArmorProportions;
  fxHandles: CrowTamerFxHandles;
  tamerArms: {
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

export interface CrowTamerWalkPose {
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
  hairSwingX: number;
  hairSwingZ: number;
  skirtFlare: number;
}

export interface CrowTamerActionPose {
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
  crystalGlow: number;
  handChargeScale: number;
  auraScale: number;
  hairFlareX: number;
  skirtFlare: number;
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

  let shoulderSpan = 0.54;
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
    waistWidth: torsoSize.x * 0.90,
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

function createFeminineTorsoGeo(
  shoulderW: number,
  waistW: number,
  height: number,
  chestD: number,
  waistD: number,
  bustBoost = 0.10
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, height, 14, 4);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5);
    const pinch = t < 0.36 ? 1 - 0.11 * Math.sin((t / 0.36) * Math.PI) : 1;
    const rx = lerp(waistW * 0.5, shoulderW * 0.5, Math.pow(t, 0.84)) * pinch;
    const rz = lerp(waistD * 0.5, chestD * 0.5, Math.pow(t, 0.90)) * pinch;
    let z = v.z * rz;
    if (v.z > 0.15 && t > 0.40 && t < 0.92) {
      const bustCurve = Math.sin(((t - 0.40) / 0.52) * Math.PI);
      const twinContour = 0.72 + 0.28 * Math.abs(Math.sin(v.x * 2.1));
      z += bustCurve * twinContour * chestD * bustBoost;
    }
    v.set(v.x * rx, v.y, z);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSplitSkirtPanelGeo(
  topW: number,
  botW: number,
  height: number,
  depth: number,
  archCurve = 0.045
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, height, depth, 4, 4, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5); // 0 bottom hem, 1 waist
    const w = lerp(botW, topW, Math.pow(t, 0.85));
    const featherTip = (1 - t) * (1 - Math.min(1, Math.abs(v.x) * 1.9)) * 0.048;
    const curveZ = (1 - t) * archCurve - Math.abs(v.x) * 0.048;
    v.set(v.x * w, v.y - featherTip, v.z + curveZ);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createStylizedFeatherGeo(length: number, width: number, thickness = 0.012): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, length, thickness, 2, 4, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfL = Math.max(1e-4, length * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfL) + 0.5); // 0 = base quill, 1 = tip
    const profile = Math.sin(Math.pow(t, 0.7) * Math.PI * 0.92);
    const w = Math.max(0.18, profile) * width;
    const curveZ = Math.pow(t, 1.8) * length * 0.14;
    v.set(v.x * w, v.y, v.z - curveZ);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createTwistedStaffShaftGeo(height: number): THREE.BufferGeometry {
  const radialSegs = 12;
  const heightSegs = 22;
  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = Math.max(1e-4, height * 0.5);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp01(v.y / (2 * halfH) + 0.5); // 0 bottom .. 1 top crown neck
    const baseR = lerp(0.032, 0.052, Math.pow(t, 0.85));
    const gripSwell = Math.exp(-Math.pow((t - 0.36) / 0.12, 2)) * 0.011;
    const crownFlare = t > 0.84 ? ((t - 0.84) / 0.16) * 0.018 : 0;
    const angle = Math.atan2(v.z, v.x);
    const spiralRib = Math.sin(angle * 3 + t * Math.PI * 6.5) * 0.0085 * (t > 0.15 ? 1 : 0.3);
    const bendX = Math.sin(t * Math.PI * 2.2) * 0.026 * Math.sin(t * Math.PI);
    const bendZ = Math.cos(t * Math.PI * 2.0) * 0.018 * Math.sin(t * Math.PI);
    const r = baseR + gripSwell + crownFlare + spiralRib;
    v.set(v.x * r + bendX, v.y, v.z * r + bendZ);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createWitchHoodGeo(rx: number, height: number, rz: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Open front visor face (-0.5..0.5 in x, > 0.35 in z, lower half) pushed slightly outward/rim-flared
    // Top-back forms distinctive tapered crooked witch-hood point (without exaggerated size)
    const upT = clamp01(v.y * 0.5 + 0.5);
    const topCone = upT > 0.55 ? Math.pow((upT - 0.55) / 0.45, 1.35) : 0;
    const widthScale = rx * (1 - topCone * 0.72);
    const depthScale = rz * (1 - topCone * 0.62);
    let x = v.x * widthScale;
    let y = v.y * height * 0.5 + topCone * height * 0.36;
    let z = v.z * depthScale - topCone * rz * 0.52;

    // Curve witch cowl brim gently forward at forehead & trim front face cutout back slightly
    if (v.z > 0.25 && v.y < 0.38 && v.y > -0.58 && Math.abs(v.x) < 0.78) {
      z -= (0.48 - Math.abs(v.x) * 0.5) * rz * 0.55;
    }
    if (v.y > 0.12 && v.y < 0.42 && v.z > 0.35) {
      z += 0.06;
      y -= 0.02;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a stylized, articulated 3D Crow (`Cuervo`) with distinct head & curved beak,
 * tiny glowing violet eyes, layered primary feathers, articulated wings & tail, and talons.
 * Used both for brief ambient presence around Domadora and for Bandada Voraz combat summons.
 */
export function createStylizedCrow3D(
  team: 'blue' | 'red',
  options?: { castShadow?: boolean; phaseOffset?: number; scale?: number }
): Crow3DHandles {
  const castShadow = options?.castShadow ?? false;
  const phaseOffset = options?.phaseOffset ?? Math.random() * Math.PI * 2;
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackStdMat = (
    params: THREE.MeshStandardMaterialParameters & {
      preserveOwnColor?: boolean;
      preserveOriginalEmissive?: boolean;
      preserveOwnPbr?: boolean;
      teamClothColors?: Partial<Record<'blue' | 'red' | 'neutral', number>>;
    }
  ): THREE.MeshStandardMaterial => {
    const {
      preserveOwnColor = true,
      preserveOriginalEmissive = false,
      preserveOwnPbr = true,
      teamClothColors,
      ...rest
    } = params;
    const mat = new THREE.MeshStandardMaterial(rest);
    mat.userData = {
      preserveOwnColor,
      preserveOriginalEmissive,
      preserveOwnPbr,
      baseColorHex: mat.color.getHex(),
      baseEmissiveHex: mat.emissive.getHex(),
      baseEmissiveIntensity: mat.emissiveIntensity,
      ...(teamClothColors ? { teamClothColors } : {})
    };
    materials.push(mat);
    return mat;
  };

  const makeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow = castShadow): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.renderOrder = 12;
    return m;
  };

  const featherMat = trackStdMat({
    color: 0x111524,
    roughness: 0.42,
    metalness: 0.22,
    emissive: 0x22103d,
    emissiveIntensity: 0.22,
    preserveOriginalEmissive: true
  });
  const sheenPlumeMat = trackStdMat({
    color: 0x3b1c69,
    roughness: 0.34,
    metalness: 0.30,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.28,
    preserveOriginalEmissive: true
  });
  const beakMat = trackStdMat({
    color: 0x303647,
    roughness: 0.32,
    metalness: 0.42
  });
  const talonMat = trackStdMat({
    color: 0xb08b43,
    roughness: 0.38,
    metalness: 0.65
  });
  const eyeMat = trackStdMat({
    color: 0xf5d0fe,
    roughness: 0.15,
    metalness: 0.05,
    emissive: 0xd946ef,
    emissiveIntensity: 1.45,
    preserveOriginalEmissive: true
  });
  const teamClothColors = {
    blue: 0x38bdf8,
    red: 0xf43f5e,
    neutral: 0xa855f7
  };
  const teamRibbonMat = trackStdMat({
    color: team === 'blue' ? teamClothColors.blue : teamClothColors.red,
    roughness: 0.32,
    metalness: 0.24,
    emissive: team === 'blue' ? 0x0284c7 : 0xe11d48,
    emissiveIntensity: 0.55,
    preserveOriginalEmissive: true,
    teamClothColors
  });

  const root = new THREE.Group();
  root.name = 'Crow_Root';
  if (typeof options?.scale === 'number') {
    root.scale.setScalar(options.scale);
  }

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Crow_BodyGroup';
  root.add(bodyGroup);

  // Sleek aerodynamic crow torso (+Z forward)
  const torsoGeo = trackGeo(new THREE.SphereGeometry(0.22, 12, 10));
  torsoGeo.scale(0.86, 0.82, 1.48);
  const torso = makeMesh(torsoGeo, featherMat, 'Crow_Body');
  bodyGroup.add(torso);

  // Iridescent deep-violet chest keel
  const chestGeo = trackGeo(new THREE.SphereGeometry(0.18, 10, 8));
  chestGeo.scale(0.74, 0.72, 1.05);
  const chest = makeMesh(chestGeo, sheenPlumeMat, 'Crow_ChestSheen');
  chest.position.set(0, -0.02, 0.08);
  bodyGroup.add(chest);

  // Feathered ruff around neck + subtle team crest band for immediate friend/foe readability
  const ruffGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.20, 7));
  ruffGeo.rotateX(-Math.PI * 0.5);
  const ruff = makeMesh(ruffGeo, sheenPlumeMat, 'Crow_NeckRuff');
  ruff.position.set(0, 0.05, 0.20);
  bodyGroup.add(ruff);

  const bandGeo = trackGeo(new THREE.TorusGeometry(0.115, 0.022, 6, 12));
  const band = makeMesh(bandGeo, teamRibbonMat, 'Crow_TeamBand', false);
  band.position.set(0, 0.05, 0.24);
  bodyGroup.add(band);

  // Distinct Head + Curved Beak + Glowing Violet Eyes
  const headGroup = new THREE.Group();
  headGroup.name = 'Crow_Head';
  headGroup.position.set(0, 0.12, 0.30);

  const headGeo = trackGeo(new THREE.SphereGeometry(0.145, 11, 9));
  headGeo.scale(0.90, 0.88, 1.08);
  const headMesh = makeMesh(headGeo, featherMat, 'Crow_HeadCranium');
  headGroup.add(headMesh);

  // Head crest feather plumes
  const crestGeo = trackGeo(createStylizedFeatherGeo(0.15, 0.055, 0.014));
  const crestA = makeMesh(crestGeo, sheenPlumeMat, 'Crow_CrestFeather');
  crestA.position.set(0, 0.11, -0.06);
  crestA.rotation.set(-0.98, 0, 0);
  headGroup.add(crestA);

  // Curved upper beak & sharp lower mandible
  const upperBeakGeo = trackGeo(new THREE.ConeGeometry(0.058, 0.25, 6));
  upperBeakGeo.rotateX(Math.PI * 0.52);
  const upperBeak = makeMesh(upperBeakGeo, beakMat, 'Crow_Beak_Upper');
  upperBeak.scale.set(0.75, 0.85, 1.0);
  upperBeak.position.set(0, -0.005, 0.22);
  headGroup.add(upperBeak);

  const lowerBeakGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.17, 5));
  lowerBeakGeo.rotateX(Math.PI * 0.47);
  const lowerBeak = makeMesh(lowerBeakGeo, beakMat, 'Crow_Beak_Lower');
  lowerBeak.scale.set(0.70, 0.65, 1.0);
  lowerBeak.position.set(0, -0.036, 0.17);
  headGroup.add(lowerBeak);

  // Glowing violet eyes with sharp brow ridge
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.033, 8, 6));
  const browGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.018, 0.075));
  for (const side of [-1, 1] as const) {
    const eye = makeMesh(eyeGeo, eyeMat, `Crow_Eye_${side < 0 ? 'R' : 'L'}`, false);
    eye.position.set(side * 0.098, 0.032, 0.076);
    headGroup.add(eye);

    const brow = makeMesh(browGeo, sheenPlumeMat, `Crow_Brow_${side < 0 ? 'R' : 'L'}`, false);
    brow.position.set(side * 0.096, 0.062, 0.072);
    brow.rotation.z = side * -0.22;
    headGroup.add(brow);
  }
  bodyGroup.add(headGroup);

  // Articulated Wings (inner wing + outer splayed flight feathers)
  const buildWing = (side: 1 | -1): { wing: THREE.Group; tip: THREE.Group } => {
    const wing = new THREE.Group();
    wing.name = `Crow_Wing_${side < 0 ? 'R' : 'L'}`;
    wing.position.set(side * 0.15, 0.06, 0.04);

    // Inner wing covert arm
    const innerGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.030, 0.22));
    const innerMesh = makeMesh(innerGeo, featherMat, `Crow_WingInner_${side < 0 ? 'R' : 'L'}`);
    innerMesh.position.set(side * 0.17, 0, -0.03);
    innerMesh.rotation.y = side * -0.14;
    wing.add(innerMesh);

    const covertStripGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.022, 0.09));
    const covertStrip = makeMesh(covertStripGeo, sheenPlumeMat, `Crow_WingCovert_${side < 0 ? 'R' : 'L'}`);
    covertStrip.position.set(side * 0.17, 0.014, 0.05);
    covertStrip.rotation.y = side * -0.10;
    wing.add(covertStrip);

    // Secondary trailing feathers
    const secGeo = trackGeo(createStylizedFeatherGeo(0.24, 0.068, 0.012));
    secGeo.rotateX(-Math.PI * 0.5);
    for (let f = 0; f < 3; f++) {
      const sf = makeMesh(secGeo, featherMat, `Crow_SecFeather_${side < 0 ? 'R' : 'L'}_${f}`);
      sf.position.set(side * (0.10 + f * 0.10), -0.004, -0.16);
      sf.rotation.y = side * (-0.12 - f * 0.08);
      wing.add(sf);
    }

    // Outer wingtip pivot with 4 splayed primary feathers
    const tip = new THREE.Group();
    tip.name = `Crow_WingTip_${side < 0 ? 'R' : 'L'}`;
    tip.position.set(side * 0.34, 0, -0.02);

    const primGeo = trackGeo(createStylizedFeatherGeo(0.34, 0.062, 0.012));
    primGeo.rotateZ(side * -Math.PI * 0.5);
    for (let p = 0; p < 4; p++) {
      const pf = makeMesh(
        primGeo,
        p === 0 ? sheenPlumeMat : featherMat,
        `Crow_PrimFeather_${side < 0 ? 'R' : 'L'}_${p}`
      );
      pf.position.set(side * (0.15 - p * 0.022), 0, 0.03 - p * 0.062);
      pf.rotation.y = side * (-0.16 - p * 0.18);
      pf.scale.set(1, 1.0 - p * 0.10, 1);
      tip.add(pf);
    }
    wing.add(tip);
    return { wing, tip };
  };

  const leftW = buildWing(1);
  const rightW = buildWing(-1);
  bodyGroup.add(leftW.wing, rightW.wing);

  // Articulated Fanned Tail
  const tailGroup = new THREE.Group();
  tailGroup.name = 'Crow_Tail';
  tailGroup.position.set(0, 0.02, -0.26);

  const tailGeo = trackGeo(createStylizedFeatherGeo(0.34, 0.085, 0.013));
  tailGeo.rotateX(-Math.PI * 0.5);
  for (let i = -1; i <= 1; i++) {
    const tf = makeMesh(tailGeo, i === 0 ? sheenPlumeMat : featherMat, `Crow_TailFeather_${i + 1}`);
    tf.position.set(i * 0.065, 0, -0.12);
    tf.rotation.y = i * -0.26;
    tailGroup.add(tf);
  }
  const tailTipGemGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
  const tailGem = makeMesh(tailTipGemGeo, teamRibbonMat, 'Crow_TailTeamPin', false);
  tailGem.position.set(0, 0.026, -0.05);
  tailGem.scale.set(1.2, 0.55, 1.3);
  tailGroup.add(tailGem);
  bodyGroup.add(tailGroup);

  // Articulated Talons
  const talonsGroup = new THREE.Group();
  talonsGroup.name = 'Crow_Talons';
  talonsGroup.position.set(0, -0.14, -0.05);
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.014, 0.14, 5));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.014, 0.065, 4));
  clawGeo.rotateX(Math.PI * 0.45);
  for (const side of [-1, 1] as const) {
    const leg = makeMesh(legGeo, talonMat, `Crow_Leg_${side < 0 ? 'R' : 'L'}`, false);
    leg.position.set(side * 0.065, -0.05, 0);
    leg.rotation.x = 0.45;
    talonsGroup.add(leg);
    const claw = makeMesh(clawGeo, talonMat, `Crow_Claw_${side < 0 ? 'R' : 'L'}`, false);
    claw.position.set(side * 0.065, -0.11, 0.055);
    talonsGroup.add(claw);
  }
  bodyGroup.add(talonsGroup);

  return {
    root,
    bodyGroup,
    headGroup,
    wingL: leftW.wing,
    wingTipL: leftW.tip,
    wingR: rightW.wing,
    wingTipR: rightW.tip,
    tailGroup,
    talonsGroup,
    eyeMat,
    featherMat,
    teamRibbonMat,
    materials,
    geometries,
    phaseOffset
  };
}

/**
 * Updates a 3D stylized crow's wingbeats, body pitch/bank, head glance, tail spread,
 * and talon posture across flight, hover, circle, dive-bomb, takeoff, and landing modes.
 */
export function updateCrowFlightPose(
  crow: Crow3DHandles,
  timeSec: number,
  mode: CrowFlightMode = 'flap',
  diveProgress = 0
): void {
  const t = timeSec + crow.phaseOffset;

  if (mode === 'dive') {
    const dp = clamp01(diveProgress);
    const strikeCurve = dp < 0.5 ? smoothstep01(dp / 0.5) : 1 - smoothstep01((dp - 0.5) / 0.5);
    const rapidFlap = Math.sin(t * 22.0) * 0.25 * (1 - strikeCurve * 0.65);

    // Swept predatory dive angle + aggressive talon strike
    crow.bodyGroup.rotation.set(0.75 * strikeCurve - 0.10, 0, Math.sin(t * 9) * 0.14);
    crow.bodyGroup.position.y = -0.24 * strikeCurve;
    crow.wingL.rotation.set(0.18 * strikeCurve, -0.52 * strikeCurve, 0.42 * strikeCurve + rapidFlap);
    crow.wingR.rotation.set(0.18 * strikeCurve, 0.52 * strikeCurve, -0.42 * strikeCurve - rapidFlap);
    crow.wingTipL.rotation.z = -0.35 * strikeCurve;
    crow.wingTipR.rotation.z = 0.35 * strikeCurve;
    crow.headGroup.rotation.set(-0.42 * strikeCurve, 0, 0);
    crow.tailGroup.rotation.x = -0.30 * strikeCurve;
    crow.talonsGroup.rotation.x = -0.85 * strikeCurve;
    crow.eyeMat.emissiveIntensity = 1.45 + 1.15 * strikeCurve;
    return;
  }

  if (mode === 'glide') {
    const glideSway = Math.sin(t * 3.2);
    crow.bodyGroup.rotation.set(0.06, 0, glideSway * 0.16);
    crow.bodyGroup.position.y = Math.sin(t * 2.8) * 0.04;
    crow.wingL.rotation.set(0, -0.10, 0.14 + glideSway * 0.05);
    crow.wingR.rotation.set(0, 0.10, -0.14 + glideSway * 0.05);
    crow.wingTipL.rotation.z = 0.10;
    crow.wingTipR.rotation.z = -0.10;
    crow.headGroup.rotation.set(-0.08, Math.sin(t * 1.9) * 0.18, 0);
    crow.tailGroup.rotation.x = 0.08;
    crow.talonsGroup.rotation.x = 0.20;
    crow.eyeMat.emissiveIntensity = 1.45;
    return;
  }

  if (mode === 'takeoff' || mode === 'land') {
    const isLand = mode === 'land';
    const flap = Math.sin(t * 18.0);
    const flapLag = Math.sin(t * 18.0 - 0.72);
    crow.bodyGroup.rotation.set(isLand ? -0.46 : -0.32, 0, 0);
    crow.bodyGroup.position.y = -flap * 0.06;
    crow.wingL.rotation.set(0.14, 0, 0.16 + flap * 0.88);
    crow.wingR.rotation.set(0.14, 0, -0.16 - flap * 0.88);
    crow.wingTipL.rotation.z = flapLag * 0.50;
    crow.wingTipR.rotation.z = -flapLag * 0.50;
    crow.headGroup.rotation.set(isLand ? 0.34 : 0.12, 0, 0);
    crow.tailGroup.rotation.x = isLand ? -0.52 : -0.22;
    crow.talonsGroup.rotation.x = isLand ? -0.95 : -0.35;
    crow.eyeMat.emissiveIntensity = 1.55;
    return;
  }

  // Default 'flap' / 'hover' / 'circle'
  const freq = mode === 'circle' ? 13.5 : mode === 'hover' ? 15.0 : 12.2;
  const flap = Math.sin(t * freq);
  const flapLag = Math.sin(t * freq - 0.72);
  const amp = mode === 'circle' ? 0.74 : 0.82;
  const bank = mode === 'circle' ? 0.34 : Math.sin(t * 2.5) * 0.10;

  crow.bodyGroup.rotation.set(mode === 'hover' ? -0.16 : 0.08 + Math.cos(t * freq) * 0.04, 0, bank);
  crow.bodyGroup.position.y = -flap * 0.055;
  crow.wingL.rotation.set(0, -0.06, 0.10 + flap * amp);
  crow.wingR.rotation.set(0, 0.06, -0.10 - flap * amp);
  crow.wingTipL.rotation.z = flapLag * 0.48;
  crow.wingTipR.rotation.z = -flapLag * 0.48;
  crow.headGroup.rotation.set(-0.08, Math.sin(t * 2.1) * 0.16, -bank * 0.45);
  crow.tailGroup.rotation.x = 0.08 - flap * 0.15;
  crow.talonsGroup.rotation.x = mode === 'hover' ? -0.35 : 0.25;
  crow.eyeMat.emissiveIntensity = 1.40 + 0.20 * Math.sin(t * 4.5);
}

/**
 * Graceful, mysterious walk & idle posture for Domadora de Cuervos.
 * Keeps split skirts swaying cleanly with stride so boots/legs are visible while walking,
 * and holds her ornate raven staff poised diagonally clear of torso & skirt.
 */
export function computeCrowTamerWalkPose(walkPhase: number, isMoving: boolean): CrowTamerWalkPose {
  const s = Math.sin(walkPhase);
  const stride = Math.abs(s);

  if (!isMoving) {
    const breath = Math.sin(walkPhase * 0.45);
    return {
      hipsPitch: 0,
      hipsRollZ: 0,
      hipsYawY: 0,
      chestPitch: 0.016 + breath * 0.008,
      chestYaw: -0.05,
      chestRoll: 0,
      headPitch: -0.016 + breath * 0.006,
      headYaw: 0.04,
      armRX: -0.22 + breath * 0.018,
      armRY: -0.14,
      armRZ: -0.28,
      forearmRX: -0.34,
      wristRX: 0.14,
      wristRY: 0,
      wristRZ: -0.08,
      armLX: -0.14 - breath * 0.016,
      armLY: 0.14,
      armLZ: 0.22,
      forearmLX: -0.28,
      rigPitchX: 0.01,
      rigRollZ: 0,
      rigBobY: breath * 0.007,
      hairSwingX: 0.05 + breath * 0.025,
      hairSwingZ: Math.sin(walkPhase * 0.35) * 0.025,
      skirtFlare: 0.03 + breath * 0.012
    };
  }

  return {
    hipsPitch: 0.02,
    hipsRollZ: s * 0.018,
    hipsYawY: -s * 0.032,
    chestPitch: 0.042,
    chestYaw: s * 0.040,
    chestRoll: -s * 0.014,
    headPitch: -0.030,
    headYaw: -s * 0.016,
    armRX: -0.20 + s * 0.06,
    armRY: -0.12,
    armRZ: -0.30,
    forearmRX: -0.32,
    wristRX: 0.12,
    wristRY: 0,
    wristRZ: -0.08,
    armLX: -0.14 - s * 0.12,
    armLY: 0.12,
    armLZ: 0.24,
    forearmLX: -0.26,
    rigPitchX: 0.026,
    rigRollZ: s * 0.016,
    rigBobY: stride * 0.015,
    hairSwingX: 0.16 + stride * 0.07,
    hairSwingZ: -s * 0.09,
    skirtFlare: 0.08 + stride * 0.045
  };
}

/**
 * Staff Command Sequence ("Orden de Cuervos"):
 * 1. Maintains upright, authoritative posture (`chestPitch` near 0, `rigLungeZ: 0`, `handChargeScale: 0`).
 * 2. Lifts staff progressively & illuminates violet crystal (0.00 -> 0.34).
 * 3. Extends arm toward target direction with moderate torso twist (0.34 -> 0.50).
 * 4. Executes crisp wrist/arm command gesture directing the crow flock (0.50 -> 0.72).
 * 5. Smoothly recovers natural upright combat stance with cloth/hair follow-through (0.72 -> 1.00).
 */
export function computeCrowTamerBasicAttackPose(attackProgress: number): CrowTamerActionPose {
  const p = clamp01(attackProgress);

  if (p < 0.34) {
    const e = smoothstep01(p / 0.34);
    return {
      chestPitch: lerp(0.016, 0.008, e),
      chestYaw: lerp(-0.05, 0.14, e),
      chestRoll: lerp(0, -0.025, e),
      headPitch: lerp(-0.016, -0.02, e),
      headYaw: lerp(0.04, -0.10, e),
      armRX: lerp(-0.22, -0.88, e),
      armRY: lerp(-0.14, -0.18, e),
      armRZ: lerp(-0.28, -0.28, e),
      forearmRX: lerp(-0.34, -0.44, e),
      wristRX: lerp(0.14, 0.24, e),
      wristRY: lerp(0, 0.12, e),
      wristRZ: lerp(-0.08, -0.12, e),
      armLX: lerp(-0.14, -0.44, e),
      armLY: lerp(0.14, 0.24, e),
      armLZ: lerp(0.22, 0.24, e),
      forearmLX: lerp(-0.28, -0.34, e),
      rigPitchX: lerp(0.01, 0.004, e),
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.018, e),
      rigLungeZ: 0,
      crystalGlow: lerp(0.15, 0.95, e),
      handChargeScale: 0,
      auraScale: lerp(1.0, 1.35, e),
      hairFlareX: lerp(0.05, 0.14, e),
      skirtFlare: lerp(0.03, 0.09, e)
    };
  }

  if (p < 0.50) {
    const e = smoothstep01((p - 0.34) / 0.16);
    return {
      chestPitch: lerp(0.008, 0.004, e),
      chestYaw: lerp(0.14, 0.18, e),
      chestRoll: -0.025,
      headPitch: -0.02,
      headYaw: -0.10,
      armRX: lerp(-0.88, -1.16, e),
      armRY: lerp(-0.18, -0.08, e),
      armRZ: lerp(-0.28, -0.22, e),
      forearmRX: lerp(-0.44, -0.22, e),
      wristRX: lerp(0.24, 0.32, e),
      wristRY: lerp(0.12, 0.24, e),
      wristRZ: -0.12,
      armLX: lerp(-0.44, -0.56, e),
      armLY: lerp(0.24, 0.18, e),
      armLZ: lerp(0.24, 0.32, e),
      forearmLX: lerp(-0.34, -0.26, e),
      rigPitchX: 0.004,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.024,
      rigLungeZ: 0,
      crystalGlow: lerp(0.95, 1.60, e),
      handChargeScale: 0,
      auraScale: lerp(1.35, 1.72, e),
      hairFlareX: lerp(0.14, 0.22, e),
      skirtFlare: 0.10
    };
  }

  if (p < 0.72) {
    const e = smoothstep01((p - 0.50) / 0.22);
    const snap = Math.sin(e * Math.PI);
    return {
      chestPitch: lerp(0.004, 0.02, e),
      chestYaw: lerp(0.18, -0.16, e),
      chestRoll: lerp(-0.025, 0.02, e),
      headPitch: lerp(-0.02, -0.01, e),
      headYaw: lerp(-0.10, 0.08, e),
      armRX: lerp(-1.16, -0.68, e),
      armRY: lerp(-0.08, 0.12, e),
      armRZ: lerp(-0.22, -0.18, e),
      forearmRX: lerp(-0.22, -0.12, e),
      wristRX: lerp(0.32, -0.16, e),
      wristRY: lerp(0.24, -0.26, e) - 0.08 * snap,
      wristRZ: lerp(-0.12, 0.08, e),
      armLX: lerp(-0.56, -0.28, e),
      armLY: lerp(0.18, 0.14, e),
      armLZ: lerp(0.32, 0.24, e),
      forearmLX: lerp(-0.26, -0.24, e),
      rigPitchX: lerp(0.004, 0.01, e),
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.024 * (1 - e) + 0.012 * snap,
      rigLungeZ: 0,
      crystalGlow: lerp(1.60, 0.65, e),
      handChargeScale: 0,
      auraScale: lerp(1.72, 1.22, e),
      hairFlareX: lerp(0.22, 0.16, e),
      skirtFlare: lerp(0.10, 0.12, e)
    };
  }

  const e = smoothstep01((p - 0.72) / 0.28);
  return {
    chestPitch: lerp(0.02, 0.016, e),
    chestYaw: lerp(-0.16, -0.05, e),
    chestRoll: lerp(0.02, 0, e),
    headPitch: lerp(-0.01, -0.016, e),
    headYaw: lerp(0.08, 0.04, e),
    armRX: lerp(-0.68, -0.22, e),
    armRY: lerp(0.12, -0.14, e),
    armRZ: lerp(-0.18, -0.28, e),
    forearmRX: lerp(-0.12, -0.34, e),
    wristRX: lerp(-0.16, 0.14, e),
    wristRY: lerp(-0.26, 0, e),
    wristRZ: lerp(0.08, -0.08, e),
    armLX: lerp(-0.28, -0.14, e),
    armLY: lerp(0.14, 0.14, e),
    armLZ: lerp(0.24, 0.22, e),
    forearmLX: lerp(-0.24, -0.28, e),
    rigPitchX: 0.01,
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: 0,
    rigLungeZ: 0,
    crystalGlow: lerp(0.65, 0.15, e),
    handChargeScale: 0,
    auraScale: lerp(1.22, 1.0, e),
    hairFlareX: lerp(0.16, 0.05, e),
    skirtFlare: lerp(0.12, 0.03, e)
  };
}

export function computeCrowTamerCommandPose(commandProgress: number): CrowTamerActionPose {
  return computeCrowTamerBasicAttackPose(commandProgress);
}

/**
 * Special Ability Sequence ("Bandada Voraz"):
 * 1. 0.00 -> 0.36: Raises staff high overhead while staying upright, left hand sweeps out summoning dark feathers.
 * 2. 0.36 -> 0.64: Peak invocation — crystal surges brightly as the 3D crow flock erupts.
 * 3. 0.64 -> 1.00: Smooth authoritative settle back into ready pose.
 */
export function computeCrowTamerAbilityPose(abilityProgress: number): CrowTamerActionPose {
  const p = clamp01(abilityProgress);

  if (p < 0.36) {
    const e = smoothstep01(p / 0.36);
    return {
      chestPitch: lerp(0.016, 0.004, e),
      chestYaw: lerp(-0.05, 0.10, e),
      chestRoll: 0,
      headPitch: lerp(-0.016, -0.04, e),
      headYaw: 0,
      armRX: lerp(-0.22, -1.58, e),
      armRY: lerp(-0.14, -0.08, e),
      armRZ: lerp(-0.28, -0.32, e),
      forearmRX: lerp(-0.34, -0.18, e),
      wristRX: lerp(0.14, 0.28, e),
      wristRY: lerp(0, 0.16, e),
      wristRZ: lerp(-0.08, -0.06, e),
      armLX: lerp(-0.14, -1.04, e),
      armLY: lerp(0.14, -0.18, e),
      armLZ: lerp(0.22, 0.56, e),
      forearmLX: lerp(-0.28, -0.22, e),
      rigPitchX: lerp(0.01, 0.004, e),
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: lerp(0, 0.045, e),
      rigLungeZ: 0,
      crystalGlow: lerp(0.20, 1.95, e),
      handChargeScale: 0,
      auraScale: lerp(1.0, 2.05, e),
      hairFlareX: lerp(0.05, 0.34, e),
      skirtFlare: lerp(0.03, 0.20, e)
    };
  }

  if (p < 0.64) {
    const t = (p - 0.36) / 0.28;
    const pulse = Math.sin(t * Math.PI);
    return {
      chestPitch: 0.004 + pulse * 0.012,
      chestYaw: 0.10 * (1 - t),
      chestRoll: 0,
      headPitch: -0.04 + pulse * 0.02,
      headYaw: 0,
      armRX: -1.58 - pulse * 0.12,
      armRY: -0.08,
      armRZ: -0.32,
      forearmRX: -0.18,
      wristRX: 0.28 - pulse * 0.10,
      wristRY: 0.16 - pulse * 0.22,
      wristRZ: -0.06,
      armLX: -1.04 - pulse * 0.12,
      armLY: -0.18,
      armLZ: 0.56 + pulse * 0.10,
      forearmLX: -0.22,
      rigPitchX: 0.004,
      rigYawY: 0,
      rigRollZ: 0,
      rigBobY: 0.045 + pulse * 0.022,
      rigLungeZ: 0,
      crystalGlow: 1.95 + pulse * 0.55,
      handChargeScale: 0,
      auraScale: 2.05 + pulse * 0.35,
      hairFlareX: 0.34 + pulse * 0.12,
      skirtFlare: 0.20 + pulse * 0.08
    };
  }

  const e = smoothstep01((p - 0.64) / 0.36);
  return {
    chestPitch: lerp(0.004, 0.016, e),
    chestYaw: lerp(0, -0.05, e),
    chestRoll: 0,
    headPitch: lerp(-0.04, -0.016, e),
    headYaw: lerp(0, 0.04, e),
    armRX: lerp(-1.58, -0.22, e),
    armRY: lerp(-0.08, -0.14, e),
    armRZ: lerp(-0.32, -0.28, e),
    forearmRX: lerp(-0.18, -0.34, e),
    wristRX: lerp(0.28, 0.14, e),
    wristRY: lerp(0.16, 0, e),
    wristRZ: lerp(-0.06, -0.08, e),
    armLX: lerp(-1.04, -0.14, e),
    armLY: lerp(-0.18, 0.14, e),
    armLZ: lerp(0.56, 0.22, e),
    forearmLX: lerp(-0.22, -0.28, e),
    rigPitchX: lerp(0.004, 0.01, e),
    rigYawY: 0,
    rigRollZ: 0,
    rigBobY: lerp(0.045, 0, e),
    rigLungeZ: 0,
    crystalGlow: lerp(1.95, 0.20, e),
    handChargeScale: 0,
    auraScale: lerp(2.05, 1.0, e),
    hairFlareX: lerp(0.34, 0.05, e),
    skirtFlare: lerp(0.20, 0.03, e)
  };
}

/**
 * Equips an INDEPENDENT cloned KayKit `skeleton_mage` rig as **DOMADORA DE CUERVOS**.
 * Never mutates the original Guerrero Arcano (`skeleton_mage`) or Nigromante templates.
 */
export function attachCrowTamerEquipment(
  clone: THREE.Object3D,
  team: 'blue' | 'red',
  options?: { castShadow?: boolean; staffObject?: THREE.Object3D | null; includeAmbientCrows?: boolean }
): CrowTamerEquipmentResult {
  const castShadow = options?.castShadow ?? true;
  const includeAmbientCrows = options?.includeAmbientCrows ?? true;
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

  // 1. Inspect Skeleton_Mage bone hierarchy BEFORE hiding original skeleton meshes
  const anchorMap = inspectKayKitBoneHierarchy<THREE.Bone>(clone);
  const { proportions: p, headCenter, headSize, chestCenterY } = measureMageBaseMetrics(clone, anchorMap);

  // Hide inherited skeleton meshes & inherited wizard staff ONLY on Domadora's clone
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.SkinnedMesh).isSkinnedMesh) {
      child.visible = false;
    }
  });
  if (options?.staffObject) {
    options.staffObject.visible = false;
  }

  // 2. Stylized Dark-Fantasy Raven Witch Palette (Bluish Black, Deep Violet, Bright Purple, Silver & Gold)
  const skinMat = trackStdMat({
    color: 0xeed5c8,
    roughness: 0.58,
    metalness: 0.02,
    emissive: 0x2c1628,
    emissiveIntensity: 0.08
  });
  const lipMat = trackStdMat({
    color: 0x6d1b4b,
    roughness: 0.44,
    metalness: 0.08
  });
  const eyeWhiteMat = trackStdMat({
    color: 0xf5e9ff,
    roughness: 0.22,
    metalness: 0.0,
    emissive: 0xd8b4fe,
    emissiveIntensity: 0.25,
    preserveOriginalEmissive: true
  });
  const eyeIrisMat = trackStdMat({
    color: 0xf0abfc,
    roughness: 0.16,
    metalness: 0.08,
    emissive: 0xd946ef,
    emissiveIntensity: 1.35,
    preserveOriginalEmissive: true
  });
  const darkHairMat = trackStdMat({
    color: 0x121324,
    roughness: 0.44,
    metalness: 0.18,
    emissive: 0x231442,
    emissiveIntensity: 0.14
  });
  const hairHighlightMat = trackStdMat({
    color: 0x3b2166,
    roughness: 0.38,
    metalness: 0.22
  });
  const blueBlackClothMat = trackStdMat({
    color: 0x11172a,
    roughness: 0.68,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  const deepVioletClothMat = trackStdMat({
    color: 0x3c1669,
    roughness: 0.62,
    metalness: 0.12,
    emissive: 0x210b40,
    emissiveIntensity: 0.16,
    side: THREE.DoubleSide
  });
  const brightPurpleTrimMat = trackStdMat({
    color: 0xa855f7,
    roughness: 0.32,
    metalness: 0.26,
    emissive: 0x9333ea,
    emissiveIntensity: 0.62,
    preserveOriginalEmissive: true
  });
  const silverMetalMat = trackStdMat({
    color: 0xcbd5e1,
    roughness: 0.26,
    metalness: 0.78
  });
  const agedGoldMat = trackStdMat({
    color: 0xd8a642,
    roughness: 0.26,
    metalness: 0.80,
    emissive: 0x3b2606,
    emissiveIntensity: 0.12
  });
  const agedIronMat = trackStdMat({
    color: 0x333b4f,
    roughness: 0.38,
    metalness: 0.68
  });
  const twistedWoodMat = trackStdMat({
    color: 0x2a1a17,
    roughness: 0.78,
    metalness: 0.06
  });
  const darkLeatherMat = trackStdMat({
    color: 0x1a1426,
    roughness: 0.72,
    metalness: 0.10
  });
  const ravenFeatherMat = trackStdMat({
    color: 0x0f1423,
    roughness: 0.40,
    metalness: 0.26,
    emissive: 0x2e1065,
    emissiveIntensity: 0.24,
    preserveOriginalEmissive: true,
    side: THREE.DoubleSide
  });
  const staffCrystalMat = trackStdMat({
    color: 0xf5d0fe,
    roughness: 0.12,
    metalness: 0.10,
    emissive: 0xc026d3,
    emissiveIntensity: 1.55,
    preserveOriginalEmissive: true
  });
  const staffRuneMat = trackStdMat({
    color: 0xd8b4fe,
    roughness: 0.22,
    metalness: 0.45,
    emissive: 0xa855f7,
    emissiveIntensity: 0.92,
    preserveOriginalEmissive: true
  });

  // Team accent materials (sash, crest trim & charms) ensure Blue vs Red reads clearly in battle
  const teamClothColors = {
    blue: 0x2563eb,
    red: 0xdc2626,
    neutral: 0x7c3aed
  };
  const teamClothMat = trackStdMat({
    color: team === 'blue' ? teamClothColors.blue : teamClothColors.red,
    roughness: 0.60,
    metalness: 0.08,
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
    roughness: 0.24,
    metalness: 0.30,
    emissive: team === 'blue' ? teamEmissiveColors.blue : teamEmissiveColors.red,
    emissiveIntensity: 0.78,
    preserveOriginalEmissive: true,
    teamClothColors: { blue: 0x38bdf8, red: 0xf43f5e, neutral: 0xc084fc },
    teamEmissiveColors
  });

  // 3. Resolve KayKit bones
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
  // A. STYLIZED FEMININE TORSO, BODICE, TEAM SASH & ORNAMENTAL PAULDRONS
  // -------------------------------------------------------------------------
  if (chestBone) {
    const chestGroup = new THREE.Group();
    chestGroup.name = 'CrowTamer_Torso';
    chestGroup.position.set(0, chestCenterY * 0.80 + 0.04, 0);

    const shoulderW = Math.max(0.76, p.cuirassWidth * 0.84);
    const waistW = shoulderW * 0.48;
    const ch = Math.max(0.56, p.cuirassHeight * 0.80);
    const chestD = Math.max(0.30, p.cuirassDepth * 0.45);
    const waistD = chestD * 0.72;

    // Deep violet tunic bodice
    const bodiceGeo = trackGeo(
      createFeminineTorsoGeo(shoulderW * 0.94, waistW * 0.94, ch * 0.98, chestD * 0.90, waistD * 0.90, 0.10)
    );
    const bodiceMesh = makeMesh(bodiceGeo, deepVioletClothMat, 'CrowTamerBodice');
    chestGroup.add(bodiceMesh);

    // Sculpted dark bluish-black corset overlay
    const corsetGeo = trackGeo(
      createFeminineTorsoGeo(shoulderW * 0.90, waistW * 0.98, ch * 0.62, chestD * 0.95, waistD * 0.96, 0.09)
    );
    const corsetMesh = makeMesh(corsetGeo, blueBlackClothMat, 'CrowTamerBodiceCorset');
    corsetMesh.position.y = -ch * 0.16;
    chestGroup.add(corsetMesh);

    // Subtle team-colored diagonal chest sash + silver collar brooch & glowing violet talisman
    const sashGeo = trackGeo(new THREE.BoxGeometry(0.11, ch * 0.82, chestD * 0.96));
    const sash = makeMesh(sashGeo, teamClothMat, 'CrowTamerTeamSash');
    sash.position.set(-shoulderW * 0.06, 0.02, 0.01);
    sash.rotation.z = -0.34;
    chestGroup.add(sash);

    const collarArcGeo = trackGeo(new THREE.TorusGeometry(shoulderW * 0.30, 0.022, 6, 14, Math.PI));
    const collarArc = makeMesh(collarArcGeo, silverMetalMat, 'CrowTamerCollarFiligree');
    collarArc.position.set(0, ch * 0.25, chestD * 0.36);
    collarArc.rotation.set(0.30, 0, Math.PI);
    chestGroup.add(collarArc);

    // Feathered high collar mantle & layered shoulder plume trim (graceful curved contrast vs Nigromante/Titiritero)
    const mantleGeo = trackGeo(new THREE.CylinderGeometry(shoulderW * 0.45, shoulderW * 0.56, 0.18, 10, 1, true, Math.PI * 0.68, Math.PI * 1.64));
    const mantle = makeMesh(mantleGeo, ravenFeatherMat, 'CrowTamerFeatherMantle');
    mantle.position.set(0, ch * 0.35, -0.02);
    chestGroup.add(mantle);

    const mantleTrimGeo = trackGeo(new THREE.TorusGeometry(shoulderW * 0.47, 0.015, 5, 12, Math.PI * 1.32));
    const mantleTrim = makeMesh(mantleTrimGeo, silverMetalMat, 'CrowTamerMantleSilverTrim');
    mantleTrim.position.set(0, ch * 0.42, -0.02);
    mantleTrim.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.84);
    chestGroup.add(mantleTrim);

    const broochGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.028, 8));
    broochGeo.rotateX(Math.PI * 0.5);
    const brooch = makeMesh(broochGeo, agedGoldMat, 'CrowTamerChestBrooch');
    brooch.position.set(0, ch * 0.14, chestD * 0.49);
    chestGroup.add(brooch);

    const gemGeo = trackGeo(new THREE.OctahedronGeometry(0.038, 0));
    const gem = makeMesh(gemGeo, brightPurpleTrimMat, 'CrowTamerChestCrystal', true);
    gem.position.set(0, ch * 0.14, chestD * 0.52);
    gem.scale.set(0.95, 1.25, 0.55);
    chestGroup.add(gem);

    // Subtle skin collarbone window below neck
    const collarSkinGeo = trackGeo(
      createSculptedLimbGeo(shoulderW * 0.28, chestD * 0.28, shoulderW * 0.36, chestD * 0.34, ch * 0.14, 12, 1)
    );
    const collarSkin = makeMesh(collarSkinGeo, skinMat, 'CrowTamerCollarSkin');
    collarSkin.position.set(0, ch * 0.38, 0.01);
    chestGroup.add(collarSkin);

    // Ornamental raven shoulder pauldrons + black feathers sweeping gracefully back
    const pauldronGeo = trackGeo(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
    const trimRingGeo = trackGeo(new THREE.TorusGeometry(0.175, 0.018, 5, 12));
    const shoulderFeatherGeo = trackGeo(createStylizedFeatherGeo(0.32, 0.078, 0.014));
    for (const side of [-1, 1] as const) {
      const pGroup = new THREE.Group();
      pGroup.name = `CrowTamer_Pauldron_${side < 0 ? 'R' : 'L'}`;
      pGroup.position.set(side * (shoulderW * 0.50 + 0.04), ch * 0.28, 0.01);
      pGroup.rotation.z = side * -0.34;

      const shell = makeMesh(pauldronGeo, agedIronMat, `CrowTamerPauldronShell_${side < 0 ? 'R' : 'L'}`);
      shell.scale.set(1.06, 0.85, 1.05);
      pGroup.add(shell);

      const trim = makeMesh(trimRingGeo, agedGoldMat, `CrowTamerPauldronGoldTrim_${side < 0 ? 'R' : 'L'}`);
      trim.rotation.x = Math.PI * 0.5;
      pGroup.add(trim);

      const pin = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.032, 0)), teamAccentMat, `CrowTamerPauldronGem_${side < 0 ? 'R' : 'L'}`, true);
      pin.position.set(side * 0.08, 0.06, 0.12);
      pGroup.add(pin);

      for (let f = 0; f < 3; f++) {
        const pf = makeMesh(shoulderFeatherGeo, f === 1 ? deepVioletClothMat : ravenFeatherMat, `CrowTamerPauldronFeather_${side < 0 ? 'R' : 'L'}_${f}`);
        pf.position.set(side * (0.06 + f * 0.042), 0.05 - f * 0.032, -0.14 - f * 0.04);
        pf.rotation.set(-1.16 - f * 0.12, side * (0.32 + f * 0.12), side * -0.18);
        pGroup.add(pf);
      }
      chestGroup.add(pGroup);
    }

    chestBone.add(chestGroup);
    armorGroups.push(chestGroup);
  }

  // -------------------------------------------------------------------------
  // B. NARROW WAIST (spineBone)
  // -------------------------------------------------------------------------
  if (spineBone) {
    const waistGroup = new THREE.Group();
    waistGroup.name = 'CrowTamer_Waist';
    waistGroup.position.set(0, 0.06, 0);

    const ww = Math.max(0.37, p.beltWidth * 0.52);
    const wd = Math.max(0.22, p.beltDepth * 0.40);
    const waistGeo = trackGeo(createSculptedLimbGeo(ww * 0.50, wd * 0.50, ww * 0.48, wd * 0.48, 0.25, 12, 2));
    const waistMesh = makeMesh(waistGeo, deepVioletClothMat, 'CrowTamerWaistTunic');
    waistGroup.add(waistMesh);

    const lacingGeo = trackGeo(createSculptedLimbGeo(ww * 0.53, wd * 0.53, ww * 0.51, wd * 0.51, 0.17, 12, 1));
    const lacing = makeMesh(lacingGeo, darkLeatherMat, 'CrowTamerWaistCorset');
    lacing.position.y = -0.02;
    waistGroup.add(lacing);

    spineBone.add(waistGroup);
    armorGroups.push(waistGroup);
  }

  // -------------------------------------------------------------------------
  // C. ORNATE BELT WITH CHARMS, FEATHERS & VIALS + SPLIT TUNIC SKIRTS (hipsBone)
  // -------------------------------------------------------------------------
  const skirtFlaps: CrowTamerSkirtFlap[] = [];
  const beltCharms: CrowTamerCharm[] = [];

  if (hipsBone) {
    const pelvisGroup = new THREE.Group();
    pelvisGroup.name = 'CrowTamer_Pelvis';
    pelvisGroup.position.set(0, 0.02, 0);

    const bw = Math.max(0.48, p.beltWidth * 0.68);
    const bd = Math.max(0.28, p.beltDepth * 0.48);

    const hipBaseGeo = trackGeo(createSculptedLimbGeo(bw * 0.50, bd * 0.50, bw * 0.44, bd * 0.44, 0.18, 12, 1));
    const hipBase = makeMesh(hipBaseGeo, blueBlackClothMat, 'CrowTamerHipBase');
    hipBase.position.y = -0.03;
    pelvisGroup.add(hipBase);

    // Belt + Gold Raven Buckle
    const beltGeo = trackGeo(createSculptedLimbGeo(bw * 0.56, bd * 0.56, bw * 0.58, bd * 0.58, 0.105, 14, 1));
    const belt = makeMesh(beltGeo, darkLeatherMat, 'CrowTamer_Belt');
    belt.position.y = 0.05;
    pelvisGroup.add(belt);

    const buckleGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.036, 8));
    buckleGeo.rotateX(Math.PI * 0.5);
    const buckle = makeMesh(buckleGeo, agedGoldMat, 'CrowTamerBeltBuckle');
    buckle.position.set(0, 0.05, bd * 0.57);
    pelvisGroup.add(buckle);

    const beltGemGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
    const beltGem = makeMesh(beltGemGeo, brightPurpleTrimMat, 'CrowTamerBeltGem', true);
    beltGem.position.set(0, 0.05, bd * 0.60);
    beltGem.scale.set(0.95, 1.15, 0.55);
    pelvisGroup.add(beltGem);

    // Magic Potion Vials + Feather Charms + Silver Amulets hanging on hips
    const vialGlassGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 0.095, 8));
    const vialCapGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.020, 0.024, 6));
    const amuletGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
    const charmFeatherGeo = trackGeo(createStylizedFeatherGeo(0.18, 0.048, 0.010));

    // Left hip: Violet Elixir Vial + Feather Charm
    const charmGroupL = new THREE.Group();
    charmGroupL.name = 'CrowTamer_BeltCharm_L';
    charmGroupL.position.set(bw * 0.56, 0.02, 0.06);
    const vialL = makeMesh(vialGlassGeo, brightPurpleTrimMat, 'CrowTamerBeltVial_L', true);
    vialL.position.set(0, -0.055, 0.02);
    const capL = makeMesh(vialCapGeo, agedGoldMat, 'CrowTamerBeltVialCap_L', false);
    capL.position.set(0, -0.002, 0.02);
    const fCharmL = makeMesh(charmFeatherGeo, ravenFeatherMat, 'CrowTamerBeltFeather_L', false);
    fCharmL.position.set(0.02, -0.09, -0.03);
    fCharmL.rotation.set(0.18, 0, -0.14);
    charmGroupL.add(vialL, capL, fCharmL);
    pelvisGroup.add(charmGroupL);
    beltCharms.push({ group: charmGroupL, baseRotX: 0, baseRotZ: 0.08, phase: 0.4 });

    // Right hip: Silver Amulet Charm + Violet Vial + Feather
    const charmGroupR = new THREE.Group();
    charmGroupR.name = 'CrowTamer_BeltCharm_R';
    charmGroupR.position.set(-bw * 0.56, 0.02, 0.05);
    const amuletR = makeMesh(amuletGeo, silverMetalMat, 'CrowTamerBeltAmulet_R', false);
    amuletR.position.set(0, -0.055, 0.02);
    amuletR.scale.set(0.9, 1.3, 0.45);
    const fCharmR = makeMesh(charmFeatherGeo, ravenFeatherMat, 'CrowTamerBeltFeather_R', false);
    fCharmR.position.set(-0.02, -0.095, -0.02);
    fCharmR.rotation.set(0.20, 0, 0.14);
    charmGroupR.add(amuletR, fCharmR);
    pelvisGroup.add(charmGroupR);
    beltCharms.push({ group: charmGroupR, baseRotX: 0, baseRotZ: -0.08, phase: 2.1 });

    // 6 Split Dark-Tunic Skirt Panels (open front center & side slits so legs read clearly while walking!)
    const flapConfigs = [
      { name: 'FrontL', yaw: 0.52, rx: -0.22, rz: 0.10, w: 0.16, h: 0.28, frontW: 1, sideW: 0.45 },
      { name: 'FrontR', yaw: -0.52, rx: -0.22, rz: -0.10, w: 0.16, h: 0.28, frontW: 1, sideW: -0.45 },
      { name: 'SideL', yaw: Math.PI * 0.5, rx: -0.22, rz: 0.14, w: 0.18, h: 0.34, frontW: 0.25, sideW: 1 },
      { name: 'SideR', yaw: -Math.PI * 0.5, rx: -0.22, rz: -0.14, w: 0.18, h: 0.34, frontW: 0.25, sideW: -1 },
      { name: 'BackL', yaw: Math.PI - 0.38, rx: -0.25, rz: 0.06, w: 0.21, h: 0.40, frontW: -0.9, sideW: 0.35 },
      { name: 'BackR', yaw: -Math.PI + 0.38, rx: -0.25, rz: -0.06, w: 0.21, h: 0.40, frontW: -0.9, sideW: -0.35 }
    ];

    for (const fc of flapConfigs) {
      const flapAnchor = new THREE.Group();
      flapAnchor.name = `CrowTamer_SkirtFlap_${fc.name}`;
      const radX = Math.sin(fc.yaw) * bw * 0.50;
      const radZ = Math.cos(fc.yaw) * bd * 0.50;
      flapAnchor.position.set(radX, 0.01, radZ);

      const flapPivot = new THREE.Group();
      flapPivot.rotation.set(fc.rx, fc.yaw, 0);

      const panelGeo = trackGeo(createSplitSkirtPanelGeo(fc.w * 0.76, fc.w * 1.18, fc.h, 0.022));
      const panelMat = fc.frontW < 0 ? blueBlackClothMat : deepVioletClothMat;
      const panelMesh = makeMesh(panelGeo, panelMat, `CrowTamerSkirtMesh_${fc.name}`);
      panelMesh.position.y = -fc.h * 0.5;
      flapPivot.add(panelMesh);

      const borderGeo = trackGeo(new THREE.BoxGeometry(fc.w * 1.16, 0.028, 0.025));
      const borderMesh = makeMesh(
        borderGeo,
        fc.frontW > 0.5 ? teamClothMat : agedGoldMat,
        `CrowTamerSkirtTrim_${fc.name}`
      );
      borderMesh.position.set(0, -fc.h + 0.018, 0.036);
      flapPivot.add(borderMesh);

      flapAnchor.add(flapPivot);
      pelvisGroup.add(flapAnchor);
      skirtFlaps.push({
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
  // D. EXPRESSIVE FEMALE FACE, GLOWING VIOLET EYES, LONG DARK HAIR & WITCH HOOD
  // -------------------------------------------------------------------------
  const hairBackUpper = new THREE.Group();
  hairBackUpper.name = 'CrowTamer_HairBack_Upper';
  const hairBackLower = new THREE.Group();
  hairBackLower.name = 'CrowTamer_HairBack_Lower';

  if (headBone) {
    const headGroup = new THREE.Group();
    headGroup.name = 'CrowTamer_Head';
    const hcY = Math.max(0.24, Math.min(0.42, headCenter.y * 0.72));
    headGroup.position.set(0, hcY, 0.01);

    const hr = Math.max(0.22, Math.min(0.28, headSize.x * 0.36));

    // Slender neck
    const neckGeo = trackGeo(createSculptedLimbGeo(0.088, 0.088, 0.102, 0.102, 0.17, 10, 1));
    const neck = makeMesh(neckGeo, skinMat, 'CrowTamer_Neck');
    neck.position.set(0, -hr * 0.88, -0.01);
    headGroup.add(neck);

    // Sculpted stylized feminine face + chin contour
    const craniumGeo = trackGeo(new THREE.SphereGeometry(hr, 16, 14));
    craniumGeo.scale(0.92, 1.04, 0.96);
    const cranium = makeMesh(craniumGeo, skinMat, 'CrowTamerHeadCranium');
    headGroup.add(cranium);

    const chinGeo = trackGeo(new THREE.SphereGeometry(hr * 0.56, 10, 8));
    chinGeo.scale(0.84, 0.72, 0.86);
    const chin = makeMesh(chinGeo, skinMat, 'CrowTamerChin');
    chin.position.set(0, -hr * 0.52, hr * 0.34);
    headGroup.add(chin);

    // Expressive intense violet eyes (clearly readable behind open hood rim)
    const eyeWGeo = trackGeo(new THREE.SphereGeometry(hr * 0.21, 10, 8));
    const irisGeo = trackGeo(new THREE.SphereGeometry(hr * 0.145, 9, 8));
    const pupilGeo = trackGeo(new THREE.SphereGeometry(hr * 0.075, 7, 6));
    const browGeo = trackGeo(new THREE.BoxGeometry(hr * 0.34, hr * 0.068, hr * 0.07));
    for (const side of [-1, 1] as const) {
      const eyeW = makeMesh(eyeWGeo, eyeWhiteMat, `CrowTamerEyeWhite_${side < 0 ? 'R' : 'L'}`, false);
      eyeW.scale.set(1.06, 0.96, 0.50);
      eyeW.position.set(side * hr * 0.36, hr * 0.04, hr * 0.84);
      headGroup.add(eyeW);

      const iris = makeMesh(irisGeo, eyeIrisMat, `CrowTamerEyeIris_${side < 0 ? 'R' : 'L'}`, false);
      iris.scale.set(0.95, 0.98, 0.52);
      iris.position.set(side * hr * 0.35, hr * 0.04, hr * 0.90);
      headGroup.add(iris);

      const pupil = makeMesh(pupilGeo, eyeWhiteMat, `CrowTamerEyeGlint_${side < 0 ? 'R' : 'L'}`, false);
      pupil.scale.set(0.70, 0.70, 0.45);
      pupil.position.set(side * hr * 0.37, hr * 0.07, hr * 0.94);
      headGroup.add(pupil);

      const brow = makeMesh(browGeo, darkHairMat, `CrowTamerBrow_${side < 0 ? 'R' : 'L'}`, false);
      brow.position.set(side * hr * 0.36, hr * 0.24, hr * 0.87);
      brow.rotation.z = side * -0.18;
      brow.rotation.y = side * 0.14;
      headGroup.add(brow);
    }

    const noseGeo = trackGeo(new THREE.ConeGeometry(hr * 0.10, hr * 0.22, 6));
    const nose = makeMesh(noseGeo, skinMat, 'CrowTamerNose', false);
    nose.position.set(0, -hr * 0.06, hr * 0.96);
    nose.rotation.x = Math.PI * 0.42;
    headGroup.add(nose);

    const lipGeo = trackGeo(new THREE.BoxGeometry(hr * 0.32, hr * 0.085, hr * 0.09));
    const mouth = makeMesh(lipGeo, lipMat, 'CrowTamerMouth', false);
    mouth.position.set(0, -hr * 0.35, hr * 0.85);
    headGroup.add(mouth);

    // Long dark hair framing face & cascading down back
    const hairCrownGeo = trackGeo(new THREE.SphereGeometry(hr * 1.07, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62));
    const hairCrown = makeMesh(hairCrownGeo, darkHairMat, 'CrowTamerHairCrown');
    hairCrown.position.set(0, hr * 0.08, -hr * 0.06);
    hairCrown.rotation.x = -0.22;
    headGroup.add(hairCrown);

    const sideLockGeo = trackGeo(createSculptedLimbGeo(hr * 0.22, hr * 0.18, hr * 0.08, hr * 0.08, hr * 1.75, 8, 2));
    for (const side of [-1, 1] as const) {
      const lock = makeMesh(sideLockGeo, side > 0 ? darkHairMat : hairHighlightMat, `CrowTamerSideLock_${side < 0 ? 'R' : 'L'}`);
      lock.position.set(side * hr * 0.80, -hr * 0.38, hr * 0.32);
      lock.rotation.set(0.18, 0, side * 0.16);
      headGroup.add(lock);
    }

    // Flowing back hair out from under the hood
    hairBackUpper.position.set(0, -hr * 0.18, -hr * 0.82);
    hairBackUpper.rotation.x = 0.24;
    const upperHairGeo = trackGeo(createSculptedLimbGeo(hr * 0.68, hr * 0.26, hr * 0.78, hr * 0.28, 0.36, 10, 2));
    const upperHairMesh = makeMesh(upperHairGeo, darkHairMat, 'CrowTamerHairUpperMesh');
    upperHairMesh.position.y = -0.16;
    hairBackUpper.add(upperHairMesh);

    hairBackLower.position.set(0, -0.32, -0.02);
    hairBackLower.rotation.x = 0.12;
    const lowerHairGeo = trackGeo(createSculptedLimbGeo(hr * 0.76, hr * 0.26, hr * 0.34, hr * 0.14, 0.34, 10, 2));
    const lowerHairMesh = makeMesh(lowerHairGeo, hairHighlightMat, 'CrowTamerHairLowerMesh');
    lowerHairMesh.position.y = -0.15;
    hairBackLower.add(lowerHairMesh);
    hairBackUpper.add(hairBackLower);
    headGroup.add(hairBackUpper);

    // Distinctive Moderate-Sized Witch Hood (frames face clearly, never hides glowing eyes)
    const hoodGroup = new THREE.Group();
    hoodGroup.name = 'CrowTamer_Hood';
    hoodGroup.position.set(0, hr * 0.16, -hr * 0.10);

    const hoodOuterGeo = trackGeo(createWitchHoodGeo(hr * 1.28, hr * 2.55, hr * 1.32));
    const hoodOuter = makeMesh(hoodOuterGeo, blueBlackClothMat, 'CrowTamerHoodOuter');
    hoodGroup.add(hoodOuter);

    const hoodTrimGeo = trackGeo(new THREE.TorusGeometry(hr * 1.12, 0.026, 6, 16, Math.PI * 1.18));
    const hoodTrim = makeMesh(hoodTrimGeo, agedGoldMat, 'CrowTamerHoodGoldTrim');
    hoodTrim.position.set(0, -hr * 0.04, hr * 0.44);
    hoodTrim.rotation.set(-0.28, 0, -Math.PI * 0.09);
    hoodGroup.add(hoodTrim);

    const hoodGemGeo = trackGeo(new THREE.OctahedronGeometry(0.042, 0));
    const hoodGem = makeMesh(hoodGemGeo, teamAccentMat, 'CrowTamerHoodGem', true);
    hoodGem.position.set(0, hr * 0.96, hr * 0.38);
    hoodGem.scale.set(0.85, 1.25, 0.55);
    hoodGroup.add(hoodGem);

    // Decorative raven feathers pinned symmetrically at hood temples
    const hoodFeatherGeo = trackGeo(createStylizedFeatherGeo(0.26, 0.060, 0.012));
    const hFeather = makeMesh(hoodFeatherGeo, ravenFeatherMat, 'CrowTamerHoodFeather');
    hFeather.position.set(hr * 1.08, hr * 0.32, 0.08);
    hFeather.rotation.set(-0.78, 0.35, -0.45);
    hoodGroup.add(hFeather);

    const hFeatherR = makeMesh(hoodFeatherGeo, ravenFeatherMat, 'CrowTamerHoodFeather_R');
    hFeatherR.position.set(-hr * 1.05, hr * 0.28, 0.06);
    hFeatherR.rotation.set(-0.82, -0.35, 0.45);
    hoodGroup.add(hFeatherR);

    headGroup.add(hoodGroup);
    headBone.add(headGroup);
    armorGroups.push(headGroup);
  }

  // -------------------------------------------------------------------------
  // E. SLEEVES, GLOVES & ELABORATE BRACERS (upperArm, lowerArm, wrist)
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
      const sleeveGeo = trackGeo(createSculptedLimbGeo(0.072, 0.072, 0.064, 0.064, len, 10, 2));
      const sleeve = makeMesh(sleeveGeo, deepVioletClothMat, `CrowTamer_Sleeve_${side}`);
      sleeve.position.copy(seg).multiplyScalar(0.5);
      sleeve.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uArm.add(sleeve);
      armorGroups.push(sleeve as unknown as THREE.Group);
    }

    if (lArm) {
      const seg = getBoneSegmentVec(lArm, wBone, new THREE.Vector3(0, -0.22, 0));
      const len = Math.max(0.18, Math.min(0.40, seg.length() * 0.96));
      const bracerGroup = new THREE.Group();
      bracerGroup.name = `CrowTamer_Bracer_${side}`;
      bracerGroup.position.copy(seg).multiplyScalar(0.50);
      bracerGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      const cuffGeo = trackGeo(createSculptedLimbGeo(0.072, 0.072, 0.060, 0.060, len, 10, 2));
      const cuff = makeMesh(cuffGeo, darkLeatherMat, `CrowTamerGloveCuff_${side}`);
      bracerGroup.add(cuff);

      const trimGeo = trackGeo(new THREE.TorusGeometry(0.073, 0.014, 5, 10));
      trimGeo.rotateX(Math.PI * 0.5);
      const trim = makeMesh(trimGeo, silverMetalMat, `CrowTamerBracerTrim_${side}`);
      trim.position.y = len * 0.36;
      bracerGroup.add(trim);

      const runeStud = makeMesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), brightPurpleTrimMat, `CrowTamerBracerGem_${side}`, true);
      runeStud.position.set(sign * 0.045, 0.02, 0.055);
      bracerGroup.add(runeStud);

      lArm.add(bracerGroup);
      armorGroups.push(bracerGroup);
    }

    if (wBone) {
      const gloveGroup = new THREE.Group();
      gloveGroup.name = `CrowTamer_Glove_${side}`;
      const palmGeo = trackGeo(new THREE.SphereGeometry(0.078, 8, 8));
      palmGeo.scale(0.92, 1.08, 0.88);
      const palm = makeMesh(palmGeo, darkLeatherMat, `CrowTamerGlovePalm_${side}`);
      gloveGroup.add(palm);

      const cuffRing = makeMesh(trackGeo(new THREE.TorusGeometry(0.072, 0.013, 5, 10)), agedGoldMat, `CrowTamerGloveRing_${side}`);
      cuffRing.rotation.x = Math.PI * 0.5;
      cuffRing.position.y = 0.04;
      gloveGroup.add(cuffRing);

      wBone.add(gloveGroup);
      armorGroups.push(gloveGroup);
    }
  };

  equipArm('L', upperArmL, lowerArmL, wristL);
  equipArm('R', upperArmR, lowerArmR, wristR);

  // Dark energy orb anchored at left hand for basic attack & summon charging
  const handEnergyMat = trackMatSimple(new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  const handEnergyOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 10, 8)), handEnergyMat);
  handEnergyOrb.name = 'CrowTamer_HandChargeOrb';
  handEnergyOrb.visible = false;
  handEnergyOrb.renderOrder = 14;
  if (wristL) {
    handEnergyOrb.position.set(0, -0.10, 0.08);
    wristL.add(handEnergyOrb);
  } else if (chestBone) {
    handEnergyOrb.position.set(0.32, 0.16, 0.34);
    chestBone.add(handEnergyOrb);
  }

  function trackMatSimple<T extends THREE.Material>(m: T): T {
    materials.push(m);
    return m;
  }

  // -------------------------------------------------------------------------
  // F. VISIBLE LEGS & ELABORATE KNEE-HIGH WITCH BOOTS (upperLeg, lowerLeg, foot)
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
      const thighGeo = trackGeo(createSculptedLimbGeo(0.115, 0.115, 0.090, 0.090, len, 10, 2));
      const thigh = makeMesh(thighGeo, blueBlackClothMat, `CrowTamer_Thigh_${side}`);
      thigh.position.copy(seg).multiplyScalar(0.5);
      thigh.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());
      uLeg.add(thigh);
      armorGroups.push(thigh as unknown as THREE.Group);
    }

    if (lLeg) {
      const seg = getBoneSegmentVec(lLeg, fBone, new THREE.Vector3(0, -0.26, 0));
      const len = Math.max(0.22, Math.min(0.46, seg.length() * 1.02));
      const bootGroup = new THREE.Group();
      bootGroup.name = `CrowTamer_BootLeg_${side}`;
      bootGroup.position.copy(seg).multiplyScalar(0.5);
      bootGroup.quaternion.setFromUnitVectors(UP_Y, seg.clone().normalize());

      const shaftGeo = trackGeo(createSculptedLimbGeo(0.095, 0.098, 0.075, 0.078, len, 10, 2));
      const shaft = makeMesh(shaftGeo, darkLeatherMat, `CrowTamerBootShaft_${side}`);
      bootGroup.add(shaft);

      const cuffGeo = trackGeo(createSculptedLimbGeo(0.112, 0.114, 0.098, 0.100, 0.08, 10, 1));
      const cuff = makeMesh(cuffGeo, deepVioletClothMat, `CrowTamerBootCuff_${side}`);
      cuff.position.y = len * 0.36;
      bootGroup.add(cuff);

      const buckleRing = makeMesh(trackGeo(new THREE.TorusGeometry(0.102, 0.014, 5, 10)), agedGoldMat, `CrowTamerBootGoldBand_${side}`);
      buckleRing.rotation.x = Math.PI * 0.5;
      buckleRing.position.y = len * 0.28;
      bootGroup.add(buckleRing);

      lLeg.add(bootGroup);
      armorGroups.push(bootGroup);
    }

    if (fBone) {
      const bootGroup = new THREE.Group();
      bootGroup.name = `CrowTamer_Boot_${side}`;
      const footGeo = trackGeo(new THREE.BoxGeometry(0.145, 0.10, 0.28));
      const footMesh = makeMesh(footGeo, darkLeatherMat, `CrowTamerBootFoot_${side}`);
      footMesh.position.set(0, 0.015, 0.05);
      bootGroup.add(footMesh);

      const toeCapGeo = trackGeo(new THREE.SphereGeometry(0.072, 8, 6));
      toeCapGeo.scale(0.92, 0.72, 1.15);
      const toeCap = makeMesh(toeCapGeo, agedIronMat, `CrowTamerBootToe_${side}`);
      toeCap.position.set(0, 0.012, 0.18);
      bootGroup.add(toeCap);

      fBone.add(bootGroup);
      armorGroups.push(bootGroup);
    }
  };

  equipLeg('L', upperLegL, lowerLegL, footL);
  equipLeg('R', upperLegR, lowerLegR, footR);

  // -------------------------------------------------------------------------
  // G. WEAPON: BÁCULO DE LA DOMADORA (Twisted Wood, Raven Wings/Talons, Glowing Crystal)
  // -------------------------------------------------------------------------
  const staffGroup = new THREE.Group();
  staffGroup.name = 'CrowTamer_Staff';

  // HandSlot.R orientation on KayKit Rig_Medium places +Z / +Y along weapon axis:
  // Rotate slightly forward-up so staff points upright cleanly clear of body & shoulder!
  staffGroup.position.set(0, 0.02, 0.02);
  staffGroup.rotation.set(Math.PI * 0.44, 0, 0);

  // Long twisted dark-wood shaft (bottom ferrule at -0.58, top head neck at +1.48)
  const shaftLen = 2.06;
  const shaftGeo = trackGeo(createTwistedStaffShaftGeo(shaftLen));
  const shaftMesh = makeMesh(shaftGeo, twistedWoodMat, 'CrowTamerStaffShaft');
  shaftMesh.position.y = 0.45;
  staffGroup.add(shaftMesh);

  // Bottom pointed aged-metal ferrule
  const ferruleGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.22, 8));
  ferruleGeo.rotateX(Math.PI);
  const ferrule = makeMesh(ferruleGeo, agedIronMat, 'CrowTamerStaffFerrule');
  ferrule.position.y = -0.66;
  staffGroup.add(ferrule);

  // Ornate aged-metal grip with engraved arcane bands
  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.30, 10));
  const gripMesh = makeMesh(gripGeo, agedIronMat, 'CrowTamerStaffGrip');
  gripMesh.position.y = 0.02;
  staffGroup.add(gripMesh);

  for (const ry of [-0.12, 0.0, 0.12, 1.18, 1.38]) {
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.062, 0.014, 6, 12));
    ringGeo.rotateX(Math.PI * 0.5);
    const ring = makeMesh(ringGeo, ry > 1 ? agedGoldMat : silverMetalMat, `CrowTamerStaffBand_${ry.toFixed(2)}`);
    ring.position.y = ry;
    staffGroup.add(ring);
  }

  // Ornamental black feathers dangling below staff head collar
  const staffFeatherGeo = trackGeo(createStylizedFeatherGeo(0.32, 0.065, 0.012));
  for (let i = 0; i < 3; i++) {
    const ang = (i - 1) * 0.72 + Math.PI;
    const f = makeMesh(staffFeatherGeo, ravenFeatherMat, `CrowTamerStaffFeather_${i}`);
    f.position.set(Math.sin(ang) * 0.085, 1.24, Math.cos(ang) * 0.085);
    f.rotation.set(Math.PI * 0.92, ang, 0);
    staffGroup.add(f);
  }

  // Raven-Wing & Talon Crown Structure at the Staff Head (y ~ 1.48 -> 2.10)
  const headCrown = new THREE.Group();
  headCrown.name = 'CrowTamer_StaffHead';
  headCrown.position.set(0, 1.48, 0);

  const socketGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.065, 0.16, 8));
  const socket = makeMesh(socketGeo, agedGoldMat, 'CrowTamerStaffSocket');
  headCrown.add(socket);

  // Twin sweeping raven-wing arches framing the crystal
  const talonArcGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.028, 6, 12, Math.PI * 0.85));
  for (const side of [-1, 1] as const) {
    const clawArm = makeMesh(talonArcGeo, agedIronMat, `CrowTamerStaffTalon_${side < 0 ? 'R' : 'L'}`);
    clawArm.position.set(side * 0.06, 0.25, 0);
    clawArm.rotation.z = side > 0 ? -Math.PI * 0.42 : Math.PI * 0.58;
    headCrown.add(clawArm);

    // Sweeping twin-layered raven wing-feather crest outside each talon
    const wingBladeGeo = trackGeo(createStylizedFeatherGeo(0.42, 0.092, 0.018));
    const wingBlade = makeMesh(wingBladeGeo, ravenFeatherMat, `CrowTamerStaffWing_${side < 0 ? 'R' : 'L'}`);
    wingBlade.position.set(side * 0.25, 0.31, -0.02);
    wingBlade.rotation.z = side * -0.48;
    headCrown.add(wingBlade);

    const subWingGeo = trackGeo(createStylizedFeatherGeo(0.28, 0.064, 0.014));
    const subWing = makeMesh(subWingGeo, silverMetalMat, `CrowTamerStaffSubWing_${side < 0 ? 'R' : 'L'}`);
    subWing.position.set(side * 0.20, 0.19, 0.02);
    subWing.rotation.z = side * -0.66;
    headCrown.add(subWing);
  }

  // Sculpted stylized raven crest perched atop the staff crown
  const staffRavenGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.20, 6));
  const staffRavenHead = makeMesh(staffRavenGeo, agedIronMat, 'CrowTamerStaffRavenCrest');
  staffRavenHead.position.set(0, 0.56, 0.04);
  staffRavenHead.rotation.x = Math.PI * 0.38;
  headCrown.add(staffRavenHead);

  // Suspended faceted glowing violet crystal inside the raven crown!
  const crystalY = 0.28;
  const staffCrystalGeo = trackGeo(new THREE.OctahedronGeometry(0.145, 0));
  staffCrystalGeo.scale(0.84, 1.42, 0.84);
  const staffCrystalMesh = makeMesh(staffCrystalGeo, staffCrystalMat, 'CrowTamer_StaffCrystal', true);
  staffCrystalMesh.position.set(0, crystalY, 0);
  headCrown.add(staffCrystalMesh);

  // Orbiting arcane rune ring around crystal
  const runeRingGeo = trackGeo(new THREE.TorusGeometry(0.21, 0.012, 5, 16));
  const staffRuneRing = makeMesh(runeRingGeo, staffRuneMat, 'CrowTamer_StaffRuneRing', true);
  staffRuneRing.position.set(0, crystalY, 0);
  staffRuneRing.rotation.set(Math.PI * 0.34, 0, 0);
  headCrown.add(staffRuneRing);

  // Translucent additive violet halo around crystal
  const staffAuraMat = trackMatSimple(new THREE.MeshBasicMaterial({
    color: 0xc026d3,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  const staffAuraMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.26, 12, 10)), staffAuraMat);
  staffAuraMesh.name = 'CrowTamer_StaffAura';
  staffAuraMesh.position.set(0, crystalY, 0);
  staffAuraMesh.renderOrder = 13;
  headCrown.add(staffAuraMesh);

  // Projectile & VFX spawn anchor placed directly at crystal center
  const staffTipAnchor = new THREE.Object3D();
  staffTipAnchor.name = 'CrowTamer_StaffTipAnchor';
  staffTipAnchor.position.set(0, crystalY, 0);
  headCrown.add(staffTipAnchor);

  staffGroup.add(headCrown);

  const attachHand = wristR || lowerArmR || chestBone || clone;
  attachHand.add(staffGroup);
  armorGroups.push(staffGroup);

  // -------------------------------------------------------------------------
  // H. BRIEF AMBIENT CROW PRESENCE ON SPAWN (2-3 circling 3D crows that vanish cleanly)
  // -------------------------------------------------------------------------
  const ambientFlockGroup = new THREE.Group();
  ambientFlockGroup.name = 'CrowTamer_AmbientFlock';
  const ambientCrows: CrowTamerFxHandles['ambientCrows'] = [];

  if (includeAmbientCrows) {
    const crowConfigs = [
      { angleOffset: 0.0, orbitRadius: 1.05, heightBase: 1.65, speedMult: 1.05, scale: 0.62 },
      { angleOffset: 2.2, orbitRadius: 1.25, heightBase: 2.05, speedMult: 0.92, scale: 0.56 },
      { angleOffset: 4.3, orbitRadius: 0.92, heightBase: 1.35, speedMult: 1.18, scale: 0.52 }
    ];
    for (let i = 0; i < crowConfigs.length; i++) {
      const cfg = crowConfigs[i];
      const crow = createStylizedCrow3D(team, {
        castShadow: false,
        phaseOffset: i * 1.9,
        scale: cfg.scale
      });
      materials.push(...crow.materials);
      geometries.push(...crow.geometries);
      ambientFlockGroup.add(crow.root);
      ambientCrows.push({
        crow,
        angleOffset: cfg.angleOffset,
        orbitRadius: cfg.orbitRadius,
        heightBase: cfg.heightBase,
        speedMult: cfg.speedMult
      });
    }
    clone.add(ambientFlockGroup);
  }

  // Apply unified WorldStyle (respecting preserveOwnColor, preserveOriginalEmissive, teamClothColors)
  applyWorldStyle(clone, team);

  return {
    rightWeaponObject: staffTipAnchor,
    staffGroup,
    rightHandBone: wristR,
    materials,
    geometries,
    armorGroups,
    anchorMap,
    proportions: p,
    fxHandles: {
      hairBackUpper,
      hairBackLower,
      skirtFlaps,
      beltCharms,
      staffGroup,
      staffTipAnchor,
      staffCrystalMesh,
      staffCrystalMat,
      staffAuraMesh,
      staffAuraMat,
      staffRuneRing,
      staffRuneMat,
      handEnergyOrb,
      handEnergyMat,
      eyeIrisMat,
      teamClothMat,
      teamAccentMat,
      ambientFlockGroup,
      ambientCrows,
      ambientElapsed: 0,
      ambientDone: !includeAmbientCrows,
      abilityCastGlow: 0,
      legBones: {
        upperLegL,
        lowerLegL,
        footL,
        upperLegR,
        lowerLegR,
        footR,
        hips: hipsBone
      }
    },
    tamerArms: {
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
