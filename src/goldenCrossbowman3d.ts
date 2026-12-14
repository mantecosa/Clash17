import * as THREE from 'three';
import {
  computeKayKitArmorProportions,
  inspectKayKitBoneHierarchy,
  type KayKitArmorProportions,
  type KayKitBoneAnchorMap,
  type KayKitCharacterMeasurement
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

export interface GoldenCrossbowmanFxHandles {
  ponytailRoot: THREE.Group;
  ponytailMid: THREE.Group;
  ponytailTip: THREE.Group;
}

export interface GoldenCrossbowmanEquipmentResult {
  weaponObject: THREE.Object3D;
  rightHandBone: THREE.Bone | null;
  materials: THREE.MeshStandardMaterial[];
  geometries: THREE.BufferGeometry[];
  armorGroups: THREE.Group[];
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>;
  proportions: KayKitArmorProportions;
  fxHandles: GoldenCrossbowmanFxHandles;
  rogueArms: {
    upperArmR: THREE.Bone | null;
    lowerArmR: THREE.Bone | null;
    wristR: THREE.Bone | null;
    upperArmL: THREE.Bone | null;
    lowerArmL: THREE.Bone | null;
    chest: THREE.Bone | null;
    head: THREE.Bone | null;
  };
}

/**
 * Generates a tapered, ribbed 3D horn geometry swept along a 3D curve using a
 * twist-free parallel-transport frame, thick muscular base, closed cap, and
 * pointed conical apex. Kept exported for KayKit geometry utility compatibility.
 */
export function createTaperedCurvedHornGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments = 20,
  radialSegments = 12,
  baseRadius = 0.18,
  tipRadius = 0.014,
  ridgeCount = 5,
  ridgeDepth = 0.09
): THREE.BufferGeometry {
  const segsT = Math.max(6, tubularSegments);
  const segsR = Math.max(6, radialSegments);
  const tangents: THREE.Vector3[] = [];
  const centers: THREE.Vector3[] = [];
  const radii: number[] = [];

  for (let i = 0; i <= segsT; i++) {
    const t = i / segsT;
    centers.push(curve.getPointAt(t));
    tangents.push(curve.getTangentAt(t).normalize());
    const smoothTaper = Math.pow(Math.max(0, 1 - t), 0.78);
    const baseBlend = tipRadius + (baseRadius - tipRadius) * smoothTaper;
    const ridgeFade = Math.max(0, 1 - t * 1.15);
    const ridgeWave =
      ridgeCount > 0 && ridgeDepth > 0
        ? 1 + ridgeDepth * ridgeFade * Math.sin(t * Math.PI * 2 * ridgeCount)
        : 1;
    radii.push(Math.max(0.002, baseBlend * ridgeWave));
  }

  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];
  const firstT = tangents[0];
  const refAxis =
    Math.abs(firstT.z) < 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const n0 = new THREE.Vector3().crossVectors(refAxis, firstT).normalize();
  const b0 = new THREE.Vector3().crossVectors(firstT, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const rotQ = new THREE.Quaternion();
  for (let i = 1; i <= segsT; i++) {
    rotQ.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const ni = normals[i - 1].clone().applyQuaternion(rotQ).normalize();
    const bi = new THREE.Vector3().crossVectors(tangents[i], ni).normalize();
    normals.push(ni);
    binormals.push(bi);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringStride = segsR + 1;

  for (let i = 0; i <= segsT; i++) {
    const c = centers[i];
    const n = normals[i];
    const b = binormals[i];
    const r = radii[i];
    const v = i / segsT;

    for (let j = 0; j <= segsR; j++) {
      const u = j / segsR;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const px = c.x + r * (cos * n.x + sin * b.x);
      const py = c.y + r * (cos * n.y + sin * b.y);
      const pz = c.z + r * (cos * n.z + sin * b.z);
      positions.push(px, py, pz);
      uvs.push(u, v);
    }
  }

  const idx00 = 0;
  const idx10 = ringStride;
  const idx01 = 1;
  const p00 = new THREE.Vector3(positions[idx00 * 3], positions[idx00 * 3 + 1], positions[idx00 * 3 + 2]);
  const p10 = new THREE.Vector3(positions[idx10 * 3], positions[idx10 * 3 + 1], positions[idx10 * 3 + 2]);
  const p01 = new THREE.Vector3(positions[idx01 * 3], positions[idx01 * 3 + 1], positions[idx01 * 3 + 2]);
  const e1 = new THREE.Vector3().subVectors(p10, p00);
  const e2 = new THREE.Vector3().subVectors(p01, p00);
  const triN = new THREE.Vector3().crossVectors(e1, e2);
  const radialOut = new THREE.Vector3().subVectors(p00, centers[0]);
  const flipWinding = triN.dot(radialOut) < 0;

  for (let i = 0; i < segsT; i++) {
    for (let j = 0; j < segsR; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      if (flipWinding) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const tipStart = centers[segsT];
  const tipApex = tipStart
    .clone()
    .addScaledVector(tangents[segsT], Math.max(tipRadius * 2.5, baseRadius * 0.22));
  const tipIndex = positions.length / 3;
  positions.push(tipApex.x, tipApex.y, tipApex.z);
  uvs.push(0.5, 1);

  const lastRingStart = segsT * ringStride;
  for (let j = 0; j < segsR; j++) {
    const a = lastRingStart + j;
    const d = lastRingStart + j + 1;
    if (flipWinding) {
      indices.push(a, d, tipIndex);
    } else {
      indices.push(a, tipIndex, d);
    }
  }

  const baseCenter = centers[0];
  const baseCenterIndex = positions.length / 3;
  positions.push(baseCenter.x, baseCenter.y, baseCenter.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < segsR; j++) {
    const a = j;
    const d = j + 1;
    if (flipWinding) {
      indices.push(baseCenterIndex, a, d);
    } else {
      indices.push(baseCenterIndex, d, a);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createSculptedLimbGeo(
  topRx: number,
  topRz: number,
  botRx: number,
  botRz: number,
  height: number,
  radialSegs = 10,
  heightSegs = 2,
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

function measureMeshBoundsInBoneSpace(
  meshes: THREE.Mesh[],
  bone: THREE.Object3D | null
): THREE.Box3 | null {
  if (meshes.length === 0 || !bone) return null;
  bone.updateMatrixWorld(true);
  const invBone = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  const out = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const corner = new THREE.Vector3();

  for (const m of meshes) {
    m.updateMatrixWorld(true);
    if (!m.geometry) continue;
    if (!m.geometry.boundingBox) {
      m.geometry.computeBoundingBox();
    }
    if (!m.geometry.boundingBox) continue;
    tmpBox.copy(m.geometry.boundingBox);
    const toBone = new THREE.Matrix4().multiplyMatrices(invBone, m.matrixWorld);
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          corner.set(
            ix === 0 ? tmpBox.min.x : tmpBox.max.x,
            iy === 0 ? tmpBox.min.y : tmpBox.max.y,
            iz === 0 ? tmpBox.min.z : tmpBox.max.z
          );
          corner.applyMatrix4(toBone);
          out.expandByPoint(corner);
        }
      }
    }
  }
  return out.isEmpty() ? null : out;
}

function measureCharacterProportions(
  clone: THREE.Object3D,
  anchorMap: KayKitBoneAnchorMap<THREE.Bone>
): {
  measurements: KayKitCharacterMeasurement;
  proportions: KayKitArmorProportions;
  armCenterYOffset: number;
  chestCenterY: number;
  hipsBeltY: number;
  cloneMinY: number;
} {
  clone.updateMatrixWorld(true);
  const allBodyMeshes: THREE.Mesh[] = [];
  const headMeshes: THREE.Mesh[] = [];
  const torsoMeshes: THREE.Mesh[] = [];
  const armMeshes: THREE.Mesh[] = [];

  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const nl = (mesh.name || '').toLowerCase();
    if (nl.includes('hood') || nl.includes('cape') || nl.includes('lod1') || nl.includes('lod2')) {
      return;
    }
    allBodyMeshes.push(mesh);
    if (nl.includes('head') || nl.includes('skull') || nl.includes('jaw')) {
      headMeshes.push(mesh);
    } else if (nl.includes('body') || nl.includes('torso') || nl.includes('chest')) {
      torsoMeshes.push(mesh);
    } else if (nl.includes('arm')) {
      armMeshes.push(mesh);
    }
  });

  const cloneFullBox = measureMeshBoundsInBoneSpace(allBodyMeshes, clone);
  const cloneMinY = cloneFullBox ? cloneFullBox.min.y : 0;

  const rootAnchor = anchorMap.root?.bone || clone;
  const fullBox = measureMeshBoundsInBoneSpace(allBodyMeshes, rootAnchor);
  const fullSize = new THREE.Vector3();
  if (fullBox) fullBox.getSize(fullSize);
  const totalHeight = fullSize.y > 0.25 ? fullSize.y : 2.17;

  const headBone = anchorMap.head?.bone || anchorMap.chest?.bone || clone;
  const headBox = measureMeshBoundsInBoneSpace(headMeshes, headBone);
  const headSize = new THREE.Vector3(0.87, 0.85, 0.91);
  const headCenter = new THREE.Vector3(0, 0.5, 0);
  if (headBox) {
    headBox.getSize(headSize);
    headBox.getCenter(headCenter);
  }

  const chestBone = anchorMap.chest?.bone || anchorMap.spine?.bone || clone;
  const torsoBox = measureMeshBoundsInBoneSpace(
    torsoMeshes.length > 0 ? torsoMeshes : allBodyMeshes,
    chestBone
  );
  const torsoSize = new THREE.Vector3(0.78, 1.04, 0.665);
  const torsoCenter = new THREE.Vector3(0, -0.06, 0);
  if (torsoBox) {
    torsoBox.getSize(torsoSize);
    torsoBox.getCenter(torsoCenter);
  }

  let shoulderSpan = 0.42;
  if (anchorMap.upperArmL && anchorMap.upperArmR) {
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    anchorMap.upperArmL.bone.getWorldPosition(pL);
    anchorMap.upperArmR.bone.getWorldPosition(pR);
    chestBone.worldToLocal(pL);
    chestBone.worldToLocal(pR);
    const span = pL.distanceTo(pR);
    if (span > 0.08 && span < totalHeight) {
      shoulderSpan = span;
    }
  }

  const armBone = anchorMap.upperArmR?.bone || anchorMap.upperArmL?.bone || chestBone;
  const armBox = measureMeshBoundsInBoneSpace(armMeshes.slice(0, 1), armBone);
  let armRadius = 0.118;
  let armCenterYOffset = 0;
  if (armBox) {
    const armSize = new THREE.Vector3();
    const armC = new THREE.Vector3();
    armBox.getSize(armSize);
    armBox.getCenter(armC);
    armRadius = Math.max(0.06, Math.min(0.24, Math.min(armSize.y, armSize.z) * 0.5));
    armCenterYOffset = armC.y;
  }

  const hipsBone = anchorMap.hips?.bone || anchorMap.spine?.bone || chestBone;
  const hipsTorsoBox = measureMeshBoundsInBoneSpace(
    torsoMeshes.length > 0 ? torsoMeshes : allBodyMeshes,
    hipsBone
  );
  let waistWidth = torsoSize.x * 0.96;
  let hipsBeltY = 0.06;
  if (hipsTorsoBox) {
    const hSize = new THREE.Vector3();
    hipsTorsoBox.getSize(hSize);
    waistWidth = Math.max(0.32, hSize.x * 0.96);
    hipsBeltY = Math.max(-0.04, Math.min(0.22, hipsTorsoBox.min.y + hSize.y * 0.16));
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
    waistWidth,
    armRadius
  };

  const proportions = computeKayKitArmorProportions(measurements);
  const chestCenterY = Math.max(
    -0.02,
    Math.min(0.24, torsoBox ? torsoCenter.y + torsoSize.y * 0.11 : 0.07)
  );

  return {
    measurements,
    proportions,
    armCenterYOffset,
    chestCenterY,
    hipsBeltY,
    cloneMinY
  };
}

function makeTrackers(
  materials: THREE.MeshStandardMaterial[],
  geometries: THREE.BufferGeometry[],
  castShadow: boolean
) {
  const trackMat = (
    params: THREE.MeshStandardMaterialParameters & {
      preserveOwnColor?: boolean;
      preserveOriginalEmissive?: boolean;
      preserveOwnPbr?: boolean;
    }
  ): THREE.MeshStandardMaterial => {
    const {
      preserveOwnColor = true,
      preserveOriginalEmissive,
      preserveOwnPbr = true,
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
    materials.push(mat);
    return mat;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial,
    name: string
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return mesh;
  };

  return { trackMat, trackGeo, makeMesh };
}

/**
 * Equips the cloned KayKit Skeleton Rogue via KayKitEquipmentSystem as the
 * Celestial Champion **Ballestero Dorado**:
 * - Balanced heroic proportions (+10% via GOLDEN_CROSSBOWMAN_SCALE_FACTOR) grounded at y = 0
 * - Celestial pearlescent white metallic helmet with gold/silver ornamentation, defined visor,
 *   compact swept temple wings (ZERO exaggerated horns), and articulated flowing ponytail
 * - Layered gold, pearlescent white, and bright silver armor (cuirass, sculpted pauldrons,
 *   forearm bracers, gauntlets, thigh cuisses, knee cops, shin greaves, and grounded boots)
 * - Heavy walnut & celestial gold/silver crossbow with gleaming silver-tipped golden bolt
 */
export function attachGoldenCrossbowmanEquipment(
  clone: THREE.Object3D,
  team: 'blue' | 'red',
  options?: { castShadow?: boolean }
): GoldenCrossbowmanEquipmentResult {
  const castShadow = options?.castShadow ?? true;
  const isRed = team === 'red';
  const materials: THREE.MeshStandardMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const armorGroups: THREE.Group[] = [];
  const { trackMat, trackGeo, makeMesh } = makeTrackers(materials, geometries, castShadow);

  // 1. Style cloned base meshes ONLY on this instance:
  //    - Hide hood & cape so celestial white helmet, flowing ponytail & ornate quiver read cleanly
  //    - Deep dark sapphire-navy (blue) / deep obsidian-crimson (red) under-tunic for crisp armor separation
  clone.traverse((child) => {
    const nl = (child.name || '').toLowerCase();
    if (nl.includes('hood') || nl.includes('cape')) {
      child.visible = false;
      return;
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const isEye = nl.includes('eye');
      const isSkull = nl.includes('head') || nl.includes('jaw') || nl.includes('skull');
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial | undefined;
        if (!std || !std.color) continue;

        if (isEye) {
          std.color.setHex(0xfef9c3);
          std.emissive.setHex(0xf59e0b);
          std.emissiveIntensity = 0.62;
          std.userData = {
            ...(std.userData || {}),
            preserveOwnColor: true,
            preserveOriginalEmissive: true,
            preserveOwnPbr: true,
            baseColorHex: 0xfef9c3,
            baseEmissiveHex: 0xf59e0b,
            baseEmissiveIntensity: 0.62
          };
        } else if (isSkull) {
          const boneHex = isRed ? 0xf7dfd6 : 0xf4ecd8;
          std.color.setHex(boneHex);
          std.roughness = 0.70;
          std.metalness = 0.04;
          std.userData = {
            ...(std.userData || {}),
            preserveOwnColor: true,
            preserveOriginalEmissive: false,
            preserveOwnPbr: true,
            baseColorHex: boneHex
          };
        } else {
          const darkTunicHex = isRed ? 0x241926 : 0x13223e;
          std.color.setHex(darkTunicHex);
          std.roughness = 0.82;
          std.metalness = 0.05;
          std.userData = {
            ...(std.userData || {}),
            preserveOwnColor: true,
            preserveOriginalEmissive: false,
            preserveOwnPbr: true,
            baseColorHex: darkTunicHex
          };
        }
      }
    }
  });

  // 2. Dynamic bone-anchor map & proportion measurements
  const anchorMap = inspectKayKitBoneHierarchy<THREE.Bone>(clone);
  const { proportions: p, armCenterYOffset, chestCenterY, hipsBeltY, cloneMinY } =
    measureCharacterProportions(clone, anchorMap);

  // 3. Celestial Gold + Pearlescent Metallic White + Bright Silver PBR Palette
  const pearlWhiteMat = trackMat({
    color: 0xf4f7fc,
    metalness: 0.46,
    roughness: 0.24,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const pearlIvoryPlateMat = trackMat({
    color: 0xe9eef6,
    metalness: 0.40,
    roughness: 0.28,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const goldAgedPrimaryMat = trackMat({
    color: 0xd49b34,
    metalness: 0.66,
    roughness: 0.30,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const goldWorkedTrimMat = trackMat({
    color: 0xedc458,
    metalness: 0.72,
    roughness: 0.24,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const silverTrimMat = trackMat({
    color: 0xdce4ef,
    metalness: 0.82,
    roughness: 0.19,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const darkBronzeMat = trackMat({
    color: 0x6b481b,
    metalness: 0.56,
    roughness: 0.44,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const darkLeatherMat = trackMat({
    color: 0x262936,
    metalness: 0.18,
    roughness: 0.68,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const darkWoodMat = trackMat({
    color: 0x452714,
    metalness: 0.04,
    roughness: 0.78,
    emissive: 0x000000,
    emissiveIntensity: 0,
    preserveOriginalEmissive: false
  });
  const hairMainMat = trackMat({
    color: 0xf4e3b8,
    metalness: 0.14,
    roughness: 0.46,
    emissive: 0x3b2c0c,
    emissiveIntensity: 0.08,
    preserveOriginalEmissive: false
  });
  const hairHighlightMat = trackMat({
    color: 0xfff7dc,
    metalness: 0.18,
    roughness: 0.40,
    emissive: 0x473812,
    emissiveIntensity: 0.10,
    preserveOriginalEmissive: false
  });
  const luminousSilverMat = trackMat({
    color: 0xf8fafc,
    metalness: 0.76,
    roughness: 0.14,
    emissive: 0xcbd5e1,
    emissiveIntensity: 0.44,
    preserveOriginalEmissive: true
  });
  const teamAccentMat = trackMat({
    color: isRed ? 0xc81e1e : 0x1d4ed8,
    metalness: 0.16,
    roughness: 0.60,
    emissive: isRed ? 0x5c0b0b : 0x0f2768,
    emissiveIntensity: 0.16,
    preserveOriginalEmissive: true
  });

  const getBoneSegmentVec = (
    parentBone: THREE.Bone,
    childBone: THREE.Bone | null,
    fallbackVec: THREE.Vector3
  ): THREE.Vector3 => {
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
  // A. CELESTIAL WHITE METALLIC HELMET + GOLD/SILVER TRIM + FLOWING PONYTAIL
  // -------------------------------------------------------------------------
  const ponytailRoot = new THREE.Group();
  ponytailRoot.name = 'GoldenCrossbowman_Ponytail_Root';
  const ponytailMid = new THREE.Group();
  ponytailMid.name = 'GoldenCrossbowman_Ponytail_Mid';
  const ponytailTip = new THREE.Group();
  ponytailTip.name = 'GoldenCrossbowman_Ponytail_Tip';

  const headBone = anchorMap.head?.bone || anchorMap.chest?.bone || anchorMap.hips?.bone;
  if (headBone) {
    const helmetGroup = new THREE.Group();
    helmetGroup.name = 'GoldenHelmet';
    helmetGroup.position.set(0, p.helmetOffsetY, 0);

    // Pearlescent metallic white rounded helmet crown
    const crownGeo = trackGeo(
      new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    const crown = makeMesh(crownGeo, pearlWhiteMat, 'HelmetCrown');
    crown.scale.set(p.helmetRadiusX * 1.04, p.helmetRadiusY * 0.96, p.helmetRadiusZ * 1.05);
    crown.position.y = p.helmetRadiusY * 0.08;
    helmetGroup.add(crown);

    // Silver-bordered pearlescent cheek guards & lower nape guard
    const napeGeo = trackGeo(
      new THREE.CylinderGeometry(
        1,
        1.08,
        p.helmetRadiusY * 0.52,
        16,
        1,
        true,
        Math.PI * 0.54,
        Math.PI * 0.92
      )
    );
    const napeGuard = makeMesh(napeGeo, pearlIvoryPlateMat, 'HelmetNeckGuard');
    napeGuard.scale.set(p.helmetRadiusX * 1.03, 1, p.helmetRadiusZ * 1.04);
    napeGuard.position.y = -p.helmetRadiusY * 0.16;
    helmetGroup.add(napeGuard);

    const napeRimGeo = trackGeo(
      new THREE.TorusGeometry(1.06, 0.036, 6, 16, Math.PI * 0.94)
    );
    const napeRim = makeMesh(napeRimGeo, silverTrimMat, 'HelmetNeckSilverRim');
    napeRim.rotation.set(Math.PI / 2, 0, Math.PI * 0.03);
    napeRim.scale.set(p.helmetRadiusX * 1.02, p.helmetRadiusZ * 1.03, 1);
    napeRim.position.y = -p.helmetRadiusY * 0.40;
    helmetGroup.add(napeRim);

    const cheekGeo = trackGeo(
      new THREE.BoxGeometry(p.helmetRadiusX * 0.21, p.helmetRadiusY * 0.52, p.helmetRadiusZ * 0.42)
    );
    const cheekTrimGeo = trackGeo(
      new THREE.BoxGeometry(p.helmetRadiusX * 0.06, p.helmetRadiusY * 0.50, p.helmetRadiusZ * 0.44)
    );
    for (const side of [-1, 1] as const) {
      const cheek = makeMesh(cheekGeo, pearlWhiteMat, side < 0 ? 'HelmetCheekR' : 'HelmetCheekL');
      cheek.position.set(
        side * p.helmetRadiusX * 0.92,
        -p.helmetRadiusY * 0.20,
        p.helmetRadiusZ * 0.26
      );
      cheek.rotation.y = side * -0.24;
      cheek.rotation.z = side * -0.08;
      helmetGroup.add(cheek);

      const cTrim = makeMesh(cheekTrimGeo, goldWorkedTrimMat, side < 0 ? 'HelmetCheekTrimR' : 'HelmetCheekTrimL');
      cTrim.position.set(
        side * p.helmetRadiusX * 0.99,
        -p.helmetRadiusY * 0.20,
        p.helmetRadiusZ * 0.26
      );
      cTrim.rotation.y = side * -0.24;
      cTrim.rotation.z = side * -0.08;
      helmetGroup.add(cTrim);
    }

    // Recessed bronze seam + ornate radiant gold brow band + silver forehead diamond
    const shadowRimGeo = trackGeo(
      new THREE.TorusGeometry(1, 0.068, 7, 20, Math.PI * 1.42)
    );
    const shadowRim = makeMesh(shadowRimGeo, darkBronzeMat, 'HelmetBrowShadowRim');
    shadowRim.rotation.set(Math.PI / 2, 0, -Math.PI * 0.21);
    shadowRim.scale.set(p.helmetRadiusX * 1.04, p.helmetRadiusZ * 1.055, p.helmetRadiusY * 0.88);
    shadowRim.position.y = p.helmetRadiusY * 0.07;
    helmetGroup.add(shadowRim);

    const browBandGeo = trackGeo(
      new THREE.TorusGeometry(1, 0.062, 8, 22, Math.PI * 1.38)
    );
    const browBand = makeMesh(browBandGeo, goldWorkedTrimMat, 'HelmetBrowBand');
    browBand.rotation.set(Math.PI / 2, 0, -Math.PI * 0.19);
    browBand.scale.set(p.helmetRadiusX * 1.055, p.helmetRadiusZ * 1.07, p.helmetRadiusY * 0.90);
    browBand.position.y = p.helmetRadiusY * 0.13;
    helmetGroup.add(browBand);

    const browDiamondGeo = trackGeo(new THREE.OctahedronGeometry(p.helmetRadiusX * 0.11, 0));
    const browDiamond = makeMesh(browDiamondGeo, silverTrimMat, 'HelmetBrowDiamond');
    browDiamond.scale.set(0.85, 1.35, 0.45);
    browDiamond.position.set(0, p.helmetRadiusY * 0.26, p.helmetRadiusZ * 1.05);
    helmetGroup.add(browDiamond);

    // Defined sculpted celestial white & gold visor with silver edge trim
    const visorShape = new THREE.Shape();
    const vw = p.visorWidth * 0.46;
    const vd = p.visorDepth * 0.72;
    visorShape.moveTo(-vw, 0);
    visorShape.quadraticCurveTo(-vw * 0.44, vd * 0.36, 0, vd * 0.66);
    visorShape.quadraticCurveTo(vw * 0.44, vd * 0.36, vw, 0);
    visorShape.quadraticCurveTo(vw * 0.45, -vd * 0.08, 0, vd * 0.15);
    visorShape.quadraticCurveTo(-vw * 0.45, -vd * 0.08, -vw, 0);

    const visorGeo = trackGeo(
      new THREE.ExtrudeGeometry(visorShape, {
        depth: p.helmetRadiusY * 0.10,
        bevelEnabled: true,
        bevelThickness: p.helmetRadiusY * 0.022,
        bevelSize: p.helmetRadiusX * 0.024,
        bevelSegments: 2
      })
    );
    visorGeo.rotateX(Math.PI * 0.44);
    const visor = makeMesh(visorGeo, pearlWhiteMat, 'HelmetVisor');
    visor.position.set(0, p.helmetRadiusY * 0.17, p.helmetRadiusZ * 0.84);
    helmetGroup.add(visor);

    const visorEdgeGeo = trackGeo(
      new THREE.TorusGeometry(p.visorWidth * 0.44, p.helmetRadiusX * 0.028, 6, 16, Math.PI * 0.86)
    );
    const visorEdge = makeMesh(visorEdgeGeo, goldWorkedTrimMat, 'HelmetVisorGoldEdge');
    visorEdge.rotation.set(Math.PI * 0.48, 0, Math.PI * 0.07);
    visorEdge.position.set(0, p.helmetRadiusY * 0.14, p.helmetRadiusZ * 0.82);
    helmetGroup.add(visorEdge);

    // Sculpted bright silver nasal ridge
    const nasalGeo = trackGeo(
      new THREE.BoxGeometry(p.helmetRadiusX * 0.12, p.helmetRadiusY * 0.36, p.helmetRadiusZ * 0.11)
    );
    const nasal = makeMesh(nasalGeo, silverTrimMat, 'HelmetNasalGuard');
    nasal.position.set(0, p.helmetRadiusY * 0.01, p.helmetRadiusZ * 1.05);
    nasal.rotation.x = -0.10;
    helmetGroup.add(nasal);

    // Compact swept celestial temple wing ornaments (silver + gold inlay — NOT horns!)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -p.helmetRadiusY * 0.06);
    wingShape.quadraticCurveTo(p.helmetRadiusZ * 0.30, p.helmetRadiusY * 0.08, p.helmetRadiusZ * 0.62, p.helmetRadiusY * 0.30);
    wingShape.lineTo(p.helmetRadiusZ * 0.44, p.helmetRadiusY * 0.04);
    wingShape.lineTo(p.helmetRadiusZ * 0.56, p.helmetRadiusY * 0.02);
    wingShape.quadraticCurveTo(p.helmetRadiusZ * 0.25, -p.helmetRadiusY * 0.12, 0, -p.helmetRadiusY * 0.12);
    wingShape.closePath();

    const wingGeo = trackGeo(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: p.helmetRadiusX * 0.055,
        bevelEnabled: true,
        bevelThickness: p.helmetRadiusX * 0.014,
        bevelSize: p.helmetRadiusX * 0.014,
        bevelSegments: 1
      })
    );
    wingGeo.translate(0, 0, -p.helmetRadiusX * 0.0275);
    wingGeo.rotateY(Math.PI * 0.5);

    for (const side of [-1, 1] as const) {
      const wing = makeMesh(wingGeo, silverTrimMat, `HelmetWingOrnament_${side < 0 ? 'R' : 'L'}`);
      wing.position.set(side * p.helmetRadiusX * 0.99, p.helmetRadiusY * 0.22, p.helmetRadiusZ * 0.06);
      wing.rotation.set(0.10, side * 0.30, side * -0.14);
      helmetGroup.add(wing);

      const wingGoldRib = makeMesh(
        trackGeo(new THREE.BoxGeometry(p.helmetRadiusX * 0.06, p.helmetRadiusY * 0.07, p.helmetRadiusZ * 0.42)),
        goldWorkedTrimMat,
        `HelmetWingGoldRib_${side < 0 ? 'R' : 'L'}`
      );
      wingGoldRib.position.set(side * p.helmetRadiusX * 1.03, p.helmetRadiusY * 0.22, -p.helmetRadiusZ * 0.08);
      wingGoldRib.rotation.set(0.28, side * 0.26, side * -0.14);
      helmetGroup.add(wingGoldRib);
    }

    // Ornate Dorsal Crest (silver base mount + sculpted gold crest fin + celestial team inlay)
    const crestBaseGeo = trackGeo(
      new THREE.BoxGeometry(p.helmetRadiusX * 0.20, p.helmetRadiusY * 0.14, p.helmetRadiusZ * 1.12)
    );
    const crestBase = makeMesh(crestBaseGeo, silverTrimMat, 'HelmetCrestBase');
    crestBase.position.set(0, p.helmetRadiusY * 0.95, -p.helmetRadiusZ * 0.04);
    helmetGroup.add(crestBase);

    const crestShape = new THREE.Shape();
    crestShape.moveTo(-p.helmetRadiusZ * 0.62, 0);
    crestShape.quadraticCurveTo(
      -p.helmetRadiusZ * 0.06,
      p.helmetRadiusY * 0.46,
      p.helmetRadiusZ * 0.56,
      p.helmetRadiusY * 0.22
    );
    crestShape.lineTo(p.helmetRadiusZ * 0.58, -p.helmetRadiusY * 0.02);
    crestShape.quadraticCurveTo(0, p.helmetRadiusY * 0.10, -p.helmetRadiusZ * 0.56, -p.helmetRadiusY * 0.08);
    crestShape.closePath();

    const crestGeo = trackGeo(
      new THREE.ExtrudeGeometry(crestShape, {
        depth: p.helmetRadiusX * 0.12,
        bevelEnabled: true,
        bevelThickness: p.helmetRadiusX * 0.022,
        bevelSize: p.helmetRadiusX * 0.022,
        bevelSegments: 2
      })
    );
    crestGeo.translate(0, 0, -p.helmetRadiusX * 0.06);
    crestGeo.rotateY(Math.PI / 2);
    const crestFin = makeMesh(crestGeo, goldWorkedTrimMat, 'HelmetCrestFin');
    crestFin.position.set(0, p.helmetRadiusY * 0.98, -p.helmetRadiusZ * 0.04);
    helmetGroup.add(crestFin);

    const plumeGeo = trackGeo(
      new THREE.BoxGeometry(p.helmetRadiusX * 0.13, p.helmetRadiusY * 0.14, p.helmetRadiusZ * 0.66)
    );
    const plume = makeMesh(plumeGeo, teamAccentMat, 'HelmetTeamPlume');
    plume.position.set(0, p.helmetRadiusY * 1.16, -p.helmetRadiusZ * 0.10);
    plume.rotation.x = -0.16;
    helmetGroup.add(plume);

    // Stylized Articulated Ponytail flowing from the back of the celestial helmet (-Z)
    ponytailRoot.position.set(0, p.helmetRadiusY * 0.26, -p.helmetRadiusZ * 0.94);
    ponytailRoot.rotation.x = 0.24;

    const claspRingGeo = trackGeo(new THREE.CylinderGeometry(p.helmetRadiusX * 0.20, p.helmetRadiusX * 0.23, 0.075, 10));
    const claspRing = makeMesh(claspRingGeo, goldWorkedTrimMat, 'HelmetPonytailClasp');
    claspRing.rotation.x = Math.PI * 0.42;
    ponytailRoot.add(claspRing);

    const silverBandGeo = trackGeo(new THREE.TorusGeometry(p.helmetRadiusX * 0.21, 0.020, 6, 12));
    const silverBand = makeMesh(silverBandGeo, silverTrimMat, 'HelmetPonytailSilverRing');
    silverBand.rotation.x = -0.10;
    silverBand.position.set(0, -0.02, -0.02);
    ponytailRoot.add(silverBand);

    const tail0Len = p.helmetRadiusY * 0.92;
    const tail0Geo = trackGeo(
      createSculptedLimbGeo(
        p.helmetRadiusX * 0.21,
        p.helmetRadiusZ * 0.20,
        p.helmetRadiusX * 0.30,
        p.helmetRadiusZ * 0.26,
        tail0Len,
        10,
        2,
        0.18
      )
    );
    const tail0 = makeMesh(tail0Geo, hairMainMat, 'GoldenCrossbowman_PonytailSeg0');
    tail0.position.set(0, -tail0Len * 0.44, -p.helmetRadiusZ * 0.24);
    tail0.rotation.x = -0.46;
    ponytailRoot.add(tail0);

    // Side highlight strand for richer hair volume from overhead camera
    const sideHairGeo = trackGeo(
      createSculptedLimbGeo(
        p.helmetRadiusX * 0.11,
        p.helmetRadiusZ * 0.10,
        p.helmetRadiusX * 0.16,
        p.helmetRadiusZ * 0.14,
        tail0Len * 0.85,
        8,
        1,
        0.12
      )
    );
    for (const side of [-1, 1] as const) {
      const sh = makeMesh(sideHairGeo, hairHighlightMat, `GoldenCrossbowman_PonytailStrand_${side < 0 ? 'R' : 'L'}`);
      sh.position.set(side * p.helmetRadiusX * 0.15, -tail0Len * 0.42, -p.helmetRadiusZ * 0.22);
      sh.rotation.set(-0.46, 0, side * -0.14);
      ponytailRoot.add(sh);
    }

    ponytailMid.position.set(0, -tail0Len * 0.82, -p.helmetRadiusZ * 0.42);
    const midTieGeo = trackGeo(new THREE.TorusGeometry(p.helmetRadiusX * 0.24, 0.018, 5, 10));
    midTieGeo.rotateX(Math.PI * 0.5);
    const midTie = makeMesh(midTieGeo, goldWorkedTrimMat, 'GoldenCrossbowman_PonytailMidTie');
    midTie.position.set(0, 0.01, 0);
    ponytailMid.add(midTie);

    const tail1Len = p.helmetRadiusY * 0.88;
    const tail1Geo = trackGeo(
      createSculptedLimbGeo(
        p.helmetRadiusX * 0.27,
        p.helmetRadiusZ * 0.24,
        p.helmetRadiusX * 0.19,
        p.helmetRadiusZ * 0.17,
        tail1Len,
        10,
        2,
        0.12
      )
    );
    const tail1 = makeMesh(tail1Geo, hairHighlightMat, 'GoldenCrossbowman_PonytailSeg1');
    tail1.position.set(0, -tail1Len * 0.46, -p.helmetRadiusZ * 0.10);
    tail1.rotation.x = -0.22;
    ponytailMid.add(tail1);

    ponytailTip.position.set(0, -tail1Len * 0.86, -p.helmetRadiusZ * 0.16);
    const tail2Geo = trackGeo(new THREE.ConeGeometry(p.helmetRadiusX * 0.20, p.helmetRadiusY * 0.68, 8));
    tail2Geo.rotateX(Math.PI);
    const tail2 = makeMesh(tail2Geo, hairMainMat, 'GoldenCrossbowman_PonytailTipMesh');
    tail2.position.set(0, -p.helmetRadiusY * 0.30, -p.helmetRadiusZ * 0.04);
    ponytailTip.add(tail2);

    ponytailMid.add(ponytailTip);
    ponytailRoot.add(ponytailMid);
    helmetGroup.add(ponytailRoot);

    headBone.add(helmetGroup);
    armorGroups.push(helmetGroup);
  }

  // -------------------------------------------------------------------------
  // B. CELESTIAL CUIRASS (GOLD + PEARLESCENT WHITE + SILVER TRIM & ENGRAVINGS)
  // -------------------------------------------------------------------------
  const chestBone = anchorMap.chest?.bone || anchorMap.spine?.bone || anchorMap.hips?.bone;
  if (chestBone) {
    const cuirassGroup = new THREE.Group();
    cuirassGroup.name = 'GoldenCuirass';
    cuirassGroup.position.set(0, chestCenterY, 0);

    // Primary worked-gold breastplate shell (CuirassShell stays non-emissive worked metal!)
    const coreGeo = trackGeo(new THREE.CylinderGeometry(0.50, 0.43, p.cuirassHeight * 0.94, 14));
    const core = makeMesh(coreGeo, goldAgedPrimaryMat, 'CuirassShell');
    core.scale.set(p.cuirassWidth * 0.96, 1, p.cuirassDepth * 0.96);
    cuirassGroup.add(core);

    // Pearlescent white upper collar armor & bright silver gorget rim
    const collarGeo = trackGeo(new THREE.TorusGeometry(0.46, 0.072, 8, 18));
    const collar = makeMesh(collarGeo, pearlWhiteMat, 'CuirassCollar');
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(p.cuirassWidth * 0.86, p.cuirassDepth * 0.88, 1);
    collar.position.y = p.cuirassHeight * 0.45;
    cuirassGroup.add(collar);

    const collarSilverGeo = trackGeo(new THREE.TorusGeometry(0.475, 0.032, 6, 18));
    const collarSilver = makeMesh(collarSilverGeo, silverTrimMat, 'CuirassCollarTrim');
    collarSilver.rotation.x = Math.PI / 2;
    collarSilver.scale.set(p.cuirassWidth * 0.88, p.cuirassDepth * 0.90, 1);
    collarSilver.position.y = p.cuirassHeight * 0.40;
    cuirassGroup.add(collarSilver);

    const lowerRimGeo = trackGeo(new THREE.TorusGeometry(0.44, 0.048, 8, 16));
    const lowerRim = makeMesh(lowerRimGeo, silverTrimMat, 'CuirassLowerRim');
    lowerRim.rotation.x = Math.PI / 2;
    lowerRim.scale.set(p.cuirassWidth * 0.93, p.cuirassDepth * 0.94, 1);
    lowerRim.position.y = -p.cuirassHeight * 0.44;
    cuirassGroup.add(lowerRim);

    // Layered pectoral plates: bronze recess -> gold outer frame -> pearlescent white inner shield
    const pecBackGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.45, p.cuirassHeight * 0.47, p.cuirassDepth * 0.21)
    );
    const pecGoldGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.40, p.cuirassHeight * 0.41, p.cuirassDepth * 0.18)
    );
    const pecWhiteGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.30, p.cuirassHeight * 0.30, p.cuirassDepth * 0.14)
    );
    for (const side of [-1, 1] as const) {
      const pecBack = makeMesh(pecBackGeo, darkBronzeMat, side < 0 ? 'CuirassPecBackR' : 'CuirassPecBackL');
      pecBack.position.set(
        side * p.cuirassWidth * 0.21,
        p.cuirassHeight * 0.13,
        p.cuirassDepth * 0.42
      );
      pecBack.rotation.y = side * -0.22;
      cuirassGroup.add(pecBack);

      const pec = makeMesh(pecGoldGeo, goldWorkedTrimMat, side < 0 ? 'CuirassPecR' : 'CuirassPecL');
      pec.position.set(
        side * p.cuirassWidth * 0.21,
        p.cuirassHeight * 0.13,
        p.cuirassDepth * 0.465
      );
      pec.rotation.y = side * -0.22;
      cuirassGroup.add(pec);

      const pecWhite = makeMesh(pecWhiteGeo, pearlWhiteMat, side < 0 ? 'CuirassWhitePecR' : 'CuirassWhitePecL');
      pecWhite.position.set(
        side * p.cuirassWidth * 0.21,
        p.cuirassHeight * 0.14,
        p.cuirassDepth * 0.505
      );
      pecWhite.rotation.y = side * -0.22;
      cuirassGroup.add(pecWhite);
    }

    // Center silver engraved keel & lower abdominal pearl-white/gold chevrons
    const keelGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.10, p.cuirassHeight * 0.80, p.cuirassDepth * 0.19)
    );
    const keel = makeMesh(keelGeo, silverTrimMat, 'CuirassCenterKeel');
    keel.position.set(0, p.cuirassHeight * 0.01, p.cuirassDepth * 0.50);
    cuirassGroup.add(keel);

    const abPlateGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.56, p.cuirassHeight * 0.14, p.cuirassDepth * 0.16)
    );
    const abPlate = makeMesh(abPlateGeo, pearlIvoryPlateMat, 'CuirassAbPlate');
    abPlate.position.set(0, -p.cuirassHeight * 0.24, p.cuirassDepth * 0.45);
    cuirassGroup.add(abPlate);

    // Shoulder straps & silver rivets
    const strapGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.13, p.cuirassHeight * 0.24, p.cuirassDepth * 0.72)
    );
    const rivetGeo = trackGeo(new THREE.SphereGeometry(p.cuirassWidth * 0.04, 8, 6));
    for (const side of [-1, 1] as const) {
      const strap = makeMesh(strapGeo, goldWorkedTrimMat, side < 0 ? 'CuirassStrapR' : 'CuirassStrapL');
      strap.position.set(side * p.cuirassWidth * 0.34, p.cuirassHeight * 0.40, 0);
      cuirassGroup.add(strap);

      const rivet = makeMesh(rivetGeo, silverTrimMat, side < 0 ? 'CuirassRivetR' : 'CuirassRivetL');
      rivet.position.set(side * p.cuirassWidth * 0.34, p.cuirassHeight * 0.33, p.cuirassDepth * 0.40);
      cuirassGroup.add(rivet);
    }

    // Ornate celestial octagonal medallion (silver frame + gold starburst ring + team gem core)
    const insigniaBezelGeo = trackGeo(
      new THREE.CylinderGeometry(p.cuirassWidth * 0.14, p.cuirassWidth * 0.14, p.cuirassDepth * 0.09, 8)
    );
    insigniaBezelGeo.rotateX(Math.PI / 2);
    const insigniaBezel = makeMesh(insigniaBezelGeo, silverTrimMat, 'CuirassInsigniaBezel');
    insigniaBezel.position.set(0, p.cuirassHeight * 0.13, p.cuirassDepth * 0.56);
    cuirassGroup.add(insigniaBezel);

    const insigniaRingGeo = trackGeo(
      new THREE.TorusGeometry(p.cuirassWidth * 0.105, p.cuirassWidth * 0.024, 6, 12)
    );
    const insigniaRing = makeMesh(insigniaRingGeo, goldWorkedTrimMat, 'CuirassInsigniaRing');
    insigniaRing.position.set(0, p.cuirassHeight * 0.13, p.cuirassDepth * 0.60);
    cuirassGroup.add(insigniaRing);

    const insigniaCoreGeo = trackGeo(new THREE.OctahedronGeometry(p.cuirassWidth * 0.064, 0));
    const insigniaCore = makeMesh(insigniaCoreGeo, teamAccentMat, 'CuirassEmblemCore');
    insigniaCore.scale.set(1, 1.25, 0.52);
    insigniaCore.position.set(0, p.cuirassHeight * 0.13, p.cuirassDepth * 0.62);
    cuirassGroup.add(insigniaCore);

    // Back heraldic tabard + pearlescent white/gold celestial quiver with silver-tipped golden bolts
    const tabardGeo = trackGeo(
      new THREE.BoxGeometry(p.cuirassWidth * 0.40, p.cuirassHeight * 0.80, p.cuirassDepth * 0.07)
    );
    const tabard = makeMesh(tabardGeo, teamAccentMat, 'CuirassTeamTabard');
    tabard.position.set(0, -p.cuirassHeight * 0.25, -p.cuirassDepth * 0.53);
    tabard.rotation.x = -0.07;
    cuirassGroup.add(tabard);

    const quiverGroup = new THREE.Group();
    quiverGroup.name = 'GoldenArmor_Quiver';
    quiverGroup.position.set(p.cuirassWidth * 0.20, p.cuirassHeight * 0.06, -p.cuirassDepth * 0.57);
    quiverGroup.rotation.set(0.08, 0, -0.34);

    const quiverBodyGeo = trackGeo(
      new THREE.CylinderGeometry(
        p.cuirassWidth * 0.115,
        p.cuirassWidth * 0.082,
        p.cuirassHeight * 0.86,
        8
      )
    );
    const quiverBody = makeMesh(quiverBodyGeo, pearlIvoryPlateMat, 'QuiverBody');
    quiverGroup.add(quiverBody);

    const quiverRimGeo = trackGeo(
      new THREE.CylinderGeometry(p.cuirassWidth * 0.13, p.cuirassWidth * 0.13, p.cuirassHeight * 0.12, 8)
    );
    const quiverRim = makeMesh(quiverRimGeo, goldWorkedTrimMat, 'QuiverRim');
    quiverRim.position.y = p.cuirassHeight * 0.39;
    quiverGroup.add(quiverRim);

    const quiverBandGeo = trackGeo(
      new THREE.CylinderGeometry(p.cuirassWidth * 0.105, p.cuirassWidth * 0.102, p.cuirassHeight * 0.09, 8)
    );
    const quiverBand = makeMesh(quiverBandGeo, silverTrimMat, 'QuiverSilverBand');
    quiverBand.position.y = -p.cuirassHeight * 0.12;
    quiverGroup.add(quiverBand);

    const qShaftGeo = trackGeo(
      new THREE.CylinderGeometry(p.cuirassWidth * 0.016, p.cuirassWidth * 0.016, p.cuirassHeight * 0.18, 5)
    );
    const qBoltGeo = trackGeo(
      new THREE.ConeGeometry(p.cuirassWidth * 0.036, p.cuirassHeight * 0.16, 5)
    );
    for (const bx of [-0.045, 0, 0.045]) {
      const qs = makeMesh(qShaftGeo, goldWorkedTrimMat, 'QuiverBoltShaft');
      qs.position.set(bx * p.cuirassWidth, p.cuirassHeight * 0.48, 0);
      const qb = makeMesh(qBoltGeo, luminousSilverMat, 'QuiverBoltTip');
      qb.position.set(bx * p.cuirassWidth, p.cuirassHeight * 0.60, 0);
      quiverGroup.add(qs, qb);
    }
    cuirassGroup.add(quiverGroup);

    chestBone.add(cuirassGroup);
    armorGroups.push(cuirassGroup);
  }

  // -------------------------------------------------------------------------
  // C. BELT, ORNATE BUCKLE & CELESTIAL TASSETS (Hips / Spine Anchor)
  // -------------------------------------------------------------------------
  const hipsBone = anchorMap.hips?.bone || anchorMap.spine?.bone || chestBone;
  if (hipsBone) {
    const beltGroup = new THREE.Group();
    beltGroup.name = 'GoldenArmorBelt';
    beltGroup.position.set(0, hipsBeltY, 0);

    const beltBandGeo = trackGeo(new THREE.CylinderGeometry(0.51, 0.52, p.beltHeight, 14));
    const beltBand = makeMesh(beltBandGeo, darkLeatherMat, 'BeltBand');
    beltBand.scale.set(p.beltWidth, 1, p.beltDepth);
    beltGroup.add(beltBand);

    const trimRingGeo = trackGeo(new THREE.TorusGeometry(0.51, 0.042, 6, 16));
    const trimRing = makeMesh(trimRingGeo, goldWorkedTrimMat, 'BeltGoldRim');
    trimRing.rotation.x = Math.PI / 2;
    trimRing.scale.set(p.beltWidth, p.beltDepth, 1);
    trimRing.position.y = p.beltHeight * 0.36;
    beltGroup.add(trimRing);

    const silverBeltRim = makeMesh(trimRingGeo, silverTrimMat, 'BeltSilverRim');
    silverBeltRim.rotation.x = Math.PI / 2;
    silverBeltRim.scale.set(p.beltWidth * 1.01, p.beltDepth * 1.01, 0.72);
    silverBeltRim.position.y = -p.beltHeight * 0.32;
    beltGroup.add(silverBeltRim);

    const buckleFrameGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.32, p.beltHeight * 1.26, p.beltDepth * 0.14)
    );
    const buckleFrame = makeMesh(buckleFrameGeo, silverTrimMat, 'BeltBuckleFrame');
    buckleFrame.position.set(0, 0, p.beltDepth * 0.50);
    beltGroup.add(buckleFrame);

    const buckleGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.24, p.beltHeight * 1.02, p.beltDepth * 0.16)
    );
    const buckle = makeMesh(buckleGeo, goldWorkedTrimMat, 'BeltBuckle');
    buckle.position.set(0, 0, p.beltDepth * 0.53);
    beltGroup.add(buckle);

    const prongGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.055, p.beltHeight * 0.65, p.beltDepth * 0.08)
    );
    const prong = makeMesh(prongGeo, pearlWhiteMat, 'BeltBuckleProng');
    prong.position.set(0, 0, p.beltDepth * 0.59);
    beltGroup.add(prong);

    const sideTassetGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.11, p.beltHeight * 1.48, p.beltDepth * 0.54)
    );
    const sideTassetTrimGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.04, p.beltHeight * 1.50, p.beltDepth * 0.56)
    );
    const frontTassetGeo = trackGeo(
      new THREE.BoxGeometry(p.beltWidth * 0.20, p.beltHeight * 1.05, p.beltDepth * 0.10)
    );
    for (const side of [-1, 1] as const) {
      const sideTasset = makeMesh(sideTassetGeo, pearlWhiteMat, side < 0 ? 'BeltTassetR' : 'BeltTassetL');
      sideTasset.position.set(side * p.beltWidth * 0.54, -p.beltHeight * 0.52, 0);
      sideTasset.rotation.z = side * 0.24;
      beltGroup.add(sideTasset);

      const tTrim = makeMesh(sideTassetTrimGeo, goldWorkedTrimMat, side < 0 ? 'BeltTassetTrimR' : 'BeltTassetTrimL');
      tTrim.position.set(side * p.beltWidth * 0.57, -p.beltHeight * 0.52, 0);
      tTrim.rotation.z = side * 0.24;
      beltGroup.add(tTrim);

      const frontTasset = makeMesh(frontTassetGeo, goldAgedPrimaryMat, side < 0 ? 'BeltFrontTassetR' : 'BeltFrontTassetL');
      frontTasset.position.set(side * p.beltWidth * 0.25, -p.beltHeight * 0.48, p.beltDepth * 0.48);
      frontTasset.rotation.x = -0.16;
      frontTasset.rotation.y = side * -0.16;
      beltGroup.add(frontTasset);
    }

    hipsBone.add(beltGroup);
    armorGroups.push(beltGroup);
  }

  // -------------------------------------------------------------------------
  // D. LAYERED CELESTIAL PAULDRONS + BRACERS + GAUNTLETS (Arms)
  // -------------------------------------------------------------------------
  const attachArmArmor = (
    upperBone: THREE.Bone | null,
    lowerBone: THREE.Bone | null,
    handBone: THREE.Bone | null,
    sideSign: -1 | 1,
    label: 'L' | 'R'
  ) => {
    if (upperBone) {
      const pauldronGroup = new THREE.Group();
      pauldronGroup.name = `GoldenPauldron_${label}`;
      pauldronGroup.position.set(
        sideSign * p.pauldronOutwardOffset * 0.84,
        armCenterYOffset + p.pauldronHeight * 0.25,
        0
      );
      pauldronGroup.rotation.z = -sideSign * 0.26;

      // Pearlescent white celestial dome shell
      const shellGeo = trackGeo(
        new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)
      );
      const shell = makeMesh(shellGeo, pearlWhiteMat, `PauldronPlate_${label}`);
      shell.scale.set(p.pauldronWidth * 0.62, p.pauldronHeight * 0.60, p.pauldronDepth * 0.62);
      pauldronGroup.add(shell);

      // Dark bronze shadow recess + radiant gold outer rim + silver inner ridge
      const bronzeRimGeo = trackGeo(new THREE.TorusGeometry(1.0, 0.10, 6, 16));
      const bronzeRim = makeMesh(bronzeRimGeo, darkBronzeMat, `PauldronShadowTrim_${label}`);
      bronzeRim.rotation.x = Math.PI / 2;
      bronzeRim.scale.set(p.pauldronWidth * 0.63, p.pauldronDepth * 0.63, 1);
      bronzeRim.position.y = -p.pauldronHeight * 0.02;
      pauldronGroup.add(bronzeRim);

      const ridgeGeo = trackGeo(new THREE.TorusGeometry(1.0, 0.088, 7, 16));
      const ridge = makeMesh(ridgeGeo, goldWorkedTrimMat, `PauldronTrim_${label}`);
      ridge.rotation.x = Math.PI / 2;
      ridge.scale.set(p.pauldronWidth * 0.62, p.pauldronDepth * 0.62, 1);
      ridge.position.y = p.pauldronHeight * 0.05;
      pauldronGroup.add(ridge);

      const silverEdgeGeo = trackGeo(new THREE.TorusGeometry(1.0, 0.052, 6, 16));
      const silverEdge = makeMesh(silverEdgeGeo, silverTrimMat, `PauldronSilverEdge_${label}`);
      silverEdge.rotation.x = Math.PI / 2;
      silverEdge.scale.set(p.pauldronWidth * 0.51, p.pauldronDepth * 0.51, 1);
      silverEdge.position.y = p.pauldronHeight * 0.25;
      pauldronGroup.add(silverEdge);

      // Stepped lower arm lame in worked gold with silver edge
      const lowerLameGeo = trackGeo(
        new THREE.CylinderGeometry(
          p.pauldronWidth * 0.43,
          p.pauldronWidth * 0.37,
          p.pauldronHeight * 0.30,
          12,
          1,
          false,
          0,
          Math.PI * 1.4
        )
      );
      const lowerLame = makeMesh(lowerLameGeo, goldAgedPrimaryMat, `PauldronLowerLame_${label}`);
      lowerLame.position.set(sideSign * p.pauldronWidth * 0.24, -p.pauldronHeight * 0.15, 0);
      lowerLame.rotation.y = sideSign < 0 ? Math.PI * 0.8 : -Math.PI * 0.2;
      lowerLame.rotation.z = sideSign * -0.28;
      pauldronGroup.add(lowerLame);

      // Compact sculpted gold + silver crest ridge on top of shoulder
      const crestGeo = trackGeo(
        new THREE.BoxGeometry(p.pauldronWidth * 0.20, p.pauldronHeight * 0.17, p.pauldronDepth * 0.56)
      );
      const crest = makeMesh(crestGeo, goldWorkedTrimMat, `PauldronCrest_${label}`);
      crest.position.set(sideSign * -p.pauldronWidth * 0.05, p.pauldronHeight * 0.49, 0);
      pauldronGroup.add(crest);

      upperBone.add(pauldronGroup);
      armorGroups.push(pauldronGroup);
    }

    // Detailed Forearm Bracer aligned accurately along bone segment
    if (lowerBone) {
      const foreSeg = getBoneSegmentVec(lowerBone, handBone, new THREE.Vector3(0, 0.25, 0));
      const foreLen = Math.max(0.20, foreSeg.length() * 0.86);
      const foreDir = foreSeg.clone().normalize();
      const foreQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, foreDir);

      const bracerGroup = new THREE.Group();
      bracerGroup.name = `GoldenBracer_${label}`;
      bracerGroup.position.copy(foreSeg).multiplyScalar(0.52);
      bracerGroup.quaternion.copy(foreQuat);

      const vambraceGeo = trackGeo(
        createSculptedLimbGeo(0.118, 0.122, 0.098, 0.102, foreLen, 10, 2)
      );
      const vambrace = makeMesh(vambraceGeo, pearlWhiteMat, `BracerShell_${label}`);
      bracerGroup.add(vambrace);

      const cuffTrimGeo = trackGeo(
        createSculptedLimbGeo(0.126, 0.128, 0.122, 0.124, foreLen * 0.22, 10, 1)
      );
      const topCuff = makeMesh(cuffTrimGeo, goldWorkedTrimMat, `BracerGoldCuff_${label}`);
      topCuff.position.y = foreLen * 0.34;
      const midBand = makeMesh(cuffTrimGeo, silverTrimMat, `BracerSilverBand_${label}`);
      midBand.scale.set(0.94, 0.72, 0.94);
      midBand.position.y = -foreLen * 0.04;
      bracerGroup.add(topCuff, midBand);

      const ridgeFinGeo = trackGeo(new THREE.BoxGeometry(0.036, foreLen * 0.78, 0.046));
      const ridgeFin = makeMesh(ridgeFinGeo, goldAgedPrimaryMat, `BracerOuterFin_${label}`);
      ridgeFin.position.set(sideSign * 0.11, 0, 0);
      bracerGroup.add(ridgeFin);

      lowerBone.add(bracerGroup);
      armorGroups.push(bracerGroup);
    }

    // Detailed Gauntlets on wrist/hand
    if (handBone) {
      const gauntletGroup = new THREE.Group();
      gauntletGroup.name = `GoldenGauntlet_${label}`;

      const cuffGeo = trackGeo(createSculptedLimbGeo(0.102, 0.096, 0.092, 0.088, 0.11, 8, 1));
      const cuff = makeMesh(cuffGeo, goldAgedPrimaryMat, `GauntletCuff_${label}`);
      cuff.position.set(0, 0.02, 0);
      gauntletGroup.add(cuff);

      const knuckleGeo = trackGeo(new THREE.BoxGeometry(0.145, 0.065, 0.082));
      const knuckle = makeMesh(knuckleGeo, silverTrimMat, `GauntletKnuckle_${label}`);
      knuckle.position.set(0, 0.08, 0.028);
      gauntletGroup.add(knuckle);

      const knuckleGoldGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.038, 0.045));
      const knuckleGold = makeMesh(knuckleGoldGeo, goldWorkedTrimMat, `GauntletTrim_${label}`);
      knuckleGold.position.set(0, 0.08, 0.062);
      gauntletGroup.add(knuckleGold);

      handBone.add(gauntletGroup);
      armorGroups.push(gauntletGroup);
    }
  };

  attachArmArmor(
    anchorMap.upperArmR?.bone || anchorMap.shoulderR?.bone || null,
    anchorMap.lowerArmR?.bone || null,
    anchorMap.wristR?.bone || anchorMap.handR?.bone || null,
    -1,
    'R'
  );
  attachArmArmor(
    anchorMap.upperArmL?.bone || anchorMap.shoulderL?.bone || null,
    anchorMap.lowerArmL?.bone || null,
    anchorMap.wristL?.bone || anchorMap.handL?.bone || null,
    1,
    'L'
  );

  // -------------------------------------------------------------------------
  // E. LEG PROTECTION (CUISSES, KNEE COPS, WHITE/GOLD GREAVES) & GROUNDED BOOTS
  // -------------------------------------------------------------------------
  const upperLegL = findBoneByNames(clone, ['upperleg.l', 'upperlegl', 'thigh.l', 'thighl']);
  const lowerLegL = findBoneByNames(clone, ['lowerleg.l', 'lowerlegl', 'shin.l', 'calf.l']);
  const footL = findBoneByNames(clone, ['foot.l', 'footl', 'ankle.l']);
  const upperLegR = findBoneByNames(clone, ['upperleg.r', 'upperlegr', 'thigh.r', 'thighr']);
  const lowerLegR = findBoneByNames(clone, ['lowerleg.r', 'lowerlegr', 'shin.r', 'calf.r']);
  const footR = findBoneByNames(clone, ['foot.r', 'footr', 'ankle.r']);

  const attachLegArmor = (
    thighBone: THREE.Bone | null,
    shinBone: THREE.Bone | null,
    footBone: THREE.Bone | null,
    sideSign: -1 | 1,
    label: 'L' | 'R'
  ) => {
    if (thighBone) {
      const thighSeg = getBoneSegmentVec(thighBone, shinBone, new THREE.Vector3(0, 0.22, 0));
      const thighLen = Math.max(0.18, thighSeg.length() * 0.84);
      const thighDir = thighSeg.clone().normalize();
      const thighQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, thighDir);

      const thighGroup = new THREE.Group();
      thighGroup.name = `GoldenLeg_Thigh_${label}`;
      thighGroup.position.copy(thighSeg).multiplyScalar(0.52);
      thighGroup.quaternion.copy(thighQuat);

      const cuisseGeo = trackGeo(new THREE.BoxGeometry(0.175, thighLen * 0.78, 0.055));
      const cuisse = makeMesh(cuisseGeo, goldAgedPrimaryMat, `LegCuisse_${label}`);
      cuisse.position.set(sideSign * 0.04, 0, 0.115);
      cuisse.rotation.y = sideSign * 0.28;
      thighGroup.add(cuisse);

      const cuisseTrimGeo = trackGeo(new THREE.BoxGeometry(0.140, thighLen * 0.56, 0.036));
      const cuisseTrim = makeMesh(cuisseTrimGeo, pearlWhiteMat, `LegCuissePlate_${label}`);
      cuisseTrim.position.set(sideSign * 0.04, 0, 0.135);
      cuisseTrim.rotation.y = sideSign * 0.28;
      thighGroup.add(cuisseTrim);

      thighBone.add(thighGroup);
      armorGroups.push(thighGroup);
    }

    if (shinBone) {
      const shinSeg = getBoneSegmentVec(shinBone, footBone, new THREE.Vector3(0, 0.16, 0));
      const shinLen = Math.max(0.14, shinSeg.length() * 0.90);
      const shinDir = shinSeg.clone().normalize();
      const shinQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, shinDir);

      const greaveGroup = new THREE.Group();
      greaveGroup.name = `GoldenLeg_Greave_${label}`;

      // Sculpted silver + gold knee cop right over the knee pivot
      const kneeGeo = trackGeo(new THREE.OctahedronGeometry(0.102, 0));
      const knee = makeMesh(kneeGeo, silverTrimMat, `GoldenKneeCop_${label}`);
      knee.scale.set(1.05, 0.96, 0.68);
      knee.position.set(0, 0.015, 0.118);
      greaveGroup.add(knee);

      const kneeBossGeo = trackGeo(new THREE.OctahedronGeometry(0.052, 0));
      const kneeBoss = makeMesh(kneeBossGeo, goldWorkedTrimMat, `GoldenKneeBoss_${label}`);
      kneeBoss.scale.set(1.0, 1.1, 0.6);
      kneeBoss.position.set(0, 0.015, 0.165);
      greaveGroup.add(kneeBoss);

      const shinBody = new THREE.Group();
      shinBody.position.copy(shinSeg).multiplyScalar(0.52);
      shinBody.quaternion.copy(shinQuat);

      const greaveShellGeo = trackGeo(
        createSculptedLimbGeo(0.125, 0.132, 0.104, 0.108, shinLen, 10, 1)
      );
      const greaveShell = makeMesh(greaveShellGeo, pearlWhiteMat, `GoldenGreave_${label}`);
      shinBody.add(greaveShell);

      const shinRidgeGeo = trackGeo(new THREE.BoxGeometry(0.050, shinLen * 0.88, 0.048));
      const shinRidge = makeMesh(shinRidgeGeo, goldWorkedTrimMat, `GoldenGreaveRidge_${label}`);
      shinRidge.position.set(0, 0, 0.118);
      shinBody.add(shinRidge);

      const ankleTrimGeo = trackGeo(createSculptedLimbGeo(0.116, 0.118, 0.124, 0.128, 0.048, 10, 1));
      const ankleTrim = makeMesh(ankleTrimGeo, silverTrimMat, `GoldenAnkleTrim_${label}`);
      ankleTrim.position.y = -shinLen * 0.38;
      shinBody.add(ankleTrim);

      greaveGroup.add(shinBody);
      shinBone.add(greaveGroup);
      armorGroups.push(greaveGroup);
    }

    if (footBone) {
      clone.updateMatrixWorld(true);
      const footWorld = new THREE.Vector3();
      footBone.getWorldPosition(footWorld);
      const footInClone = clone.worldToLocal(footWorld.clone());
      const distToFloor = Math.max(0.08, footInClone.y - cloneMinY);

      const bootGroup = new THREE.Group();
      bootGroup.name = `GoldenBoot_${label}`;
      const cloneQuat = new THREE.Quaternion();
      clone.getWorldQuaternion(cloneQuat);
      const footQuat = new THREE.Quaternion();
      footBone.getWorldQuaternion(footQuat);
      bootGroup.quaternion.copy(footQuat.invert().multiply(cloneQuat));

      const bootH = Math.min(0.14, Math.max(0.09, distToFloor * 0.90));
      const bootCenterY = -distToFloor + bootH * 0.52;

      const soleGeo = trackGeo(createSculptedLimbGeo(0.116, 0.168, 0.128, 0.184, bootH, 10, 1));
      const sole = makeMesh(soleGeo, darkLeatherMat, `GoldenBootSole_${label}`);
      sole.position.set(0, bootCenterY, 0.056);
      bootGroup.add(sole);

      const toeCapGeo = trackGeo(new THREE.SphereGeometry(0.098, 9, 7));
      const toeCap = makeMesh(toeCapGeo, silverTrimMat, `GoldenBootToeCap_${label}`);
      toeCap.position.set(0, bootCenterY + bootH * 0.05, 0.198);
      toeCap.scale.set(1.04, 0.68, 1.18);
      bootGroup.add(toeCap);

      const bootStrapGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.032, 0.07));
      const bootStrap = makeMesh(bootStrapGeo, goldWorkedTrimMat, `GoldenBootStrap_${label}`);
      bootStrap.position.set(0, bootCenterY + bootH * 0.42, 0.10);
      bootGroup.add(bootStrap);

      footBone.add(bootGroup);
      armorGroups.push(bootGroup);
    }
  };

  attachLegArmor(upperLegL, lowerLegL, footL, 1, 'L');
  attachLegArmor(upperLegR, lowerLegR, footR, -1, 'R');

  // -------------------------------------------------------------------------
  // F. HEAVY CELESTIAL CROSSBOW: WALNUT STOCK + GOLD/WHITE/SILVER + SILVER-TIPPED BOLT
  // -------------------------------------------------------------------------
  const weaponAnchor =
    anchorMap.handSlotR ||
    anchorMap.handR ||
    anchorMap.wristR ||
    anchorMap.lowerArmR;
  const rightHandBone = weaponAnchor?.bone || null;

  const crossbowWrapper = new THREE.Group();
  crossbowWrapper.name = 'GoldenCrossbow';
  crossbowWrapper.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  crossbowWrapper.scale.setScalar(p.crossbowScale * 1.08);

  // Dark walnut heavy wooden stock & body (roughness >= 0.7, metalness <= 0.1)
  const stockGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.16, 1.04));
  const stock = makeMesh(stockGeo, darkWoodMat, 'GoldenCrossbow_WoodFrame');
  stock.position.set(0, 0.04, 0.27);
  crossbowWrapper.add(stock);

  const foreEndGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.38));
  const foreEnd = makeMesh(foreEndGeo, darkWoodMat, 'GoldenCrossbow_WoodForeEnd');
  foreEnd.position.set(0, 0.04, 0.62);
  crossbowWrapper.add(foreEnd);

  const gripGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.26, 0.13));
  const grip = makeMesh(gripGeo, darkWoodMat, 'GoldenCrossbow_Grip');
  grip.position.set(0, -0.11, -0.06);
  grip.rotation.x = 0.24;
  crossbowWrapper.add(grip);

  // Pearlescent white celestial flank inlays on crossbow body
  const inlayGeo = trackGeo(new THREE.BoxGeometry(0.176, 0.075, 0.62));
  const inlay = makeMesh(inlayGeo, pearlWhiteMat, 'GoldenCrossbow_PearlInlay');
  inlay.position.set(0, 0.055, 0.28);
  crossbowWrapper.add(inlay);

  // Golden & silver guide rail, lock plate & reinforced butt plate
  const topRailGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.055, 0.94));
  const topRail = makeMesh(topRailGeo, goldAgedPrimaryMat, 'GoldenCrossbow_TopRail');
  topRail.position.set(0, 0.13, 0.30);
  crossbowWrapper.add(topRail);

  const lockSideGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.10, 0.34));
  const lockSide = makeMesh(lockSideGeo, silverTrimMat, 'GoldenCrossbow_LockPlate');
  lockSide.position.set(0, 0.05, 0.06);
  crossbowWrapper.add(lockSide);

  const buttGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.20, 0.22));
  const butt = makeMesh(buttGeo, goldWorkedTrimMat, 'GoldenCrossbow_Butt');
  butt.position.set(0, 0.03, -0.30);
  crossbowWrapper.add(butt);

  // Heavy yoke + silver-and-gold stirrup + dual prods
  const yokeGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.20));
  const yoke = makeMesh(yokeGeo, silverTrimMat, 'GoldenCrossbow_Yoke');
  yoke.position.set(0, 0.10, 0.68);
  crossbowWrapper.add(yoke);

  const stirrupGeo = trackGeo(new THREE.TorusGeometry(0.125, 0.028, 6, 14));
  const stirrup = makeMesh(stirrupGeo, goldWorkedTrimMat, 'GoldenCrossbow_Stirrup');
  stirrup.position.set(0, 0.04, 0.87);
  stirrup.rotation.x = Math.PI / 2;
  crossbowWrapper.add(stirrup);

  const prodGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.095, 0.12));
  const prodTrimGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.045, 0.135));
  const tipCapGeo = trackGeo(new THREE.ConeGeometry(0.068, 0.18, 5));
  tipCapGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const prod = makeMesh(
      prodGeo,
      goldAgedPrimaryMat,
      side < 0 ? 'GoldenCrossbow_ProdR' : 'GoldenCrossbow_ProdL'
    );
    prod.position.set(side * 0.38, 0.11, 0.59);
    prod.rotation.y = side * -0.42;
    crossbowWrapper.add(prod);

    const pTrim = makeMesh(prodTrimGeo, pearlWhiteMat, side < 0 ? 'CrossbowProdInlayR' : 'CrossbowProdInlayL');
    pTrim.position.set(side * 0.36, 0.12, 0.595);
    pTrim.rotation.y = side * -0.42;
    crossbowWrapper.add(pTrim);

    const cap = makeMesh(tipCapGeo, silverTrimMat, side < 0 ? 'CrossbowTipCapR' : 'CrossbowTipCapL');
    cap.position.set(side * 0.62, 0.11, 0.46);
    cap.rotation.z = side < 0 ? 0 : Math.PI;
    crossbowWrapper.add(cap);

    const forkGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.28));
    const fork = makeMesh(forkGeo, goldWorkedTrimMat, side < 0 ? 'CrossbowForkR' : 'CrossbowForkL');
    fork.position.set(side * 0.12, 0.13, 0.88);
    fork.rotation.y = side * 0.08;
    crossbowWrapper.add(fork);
  }

  // Drawn bowstring
  const stringHalfGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.70, 5));
  stringHalfGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const str = makeMesh(stringHalfGeo, silverTrimMat, side < 0 ? 'CrossbowStringR' : 'CrossbowStringL');
    str.position.set(side * 0.30, 0.11, 0.26);
    str.rotation.y = side * 0.64;
    crossbowWrapper.add(str);
  }

  // Loaded golden bolt with ornate collar & gleaming silver tip
  const boltShaftGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.66, 6));
  boltShaftGeo.rotateX(Math.PI / 2);
  const boltShaft = makeMesh(boltShaftGeo, goldWorkedTrimMat, 'CrossbowLoadedBoltShaft');
  boltShaft.position.set(0, 0.18, 0.58);
  crossbowWrapper.add(boltShaft);

  const boltCollarGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.042, 0.07, 6));
  boltCollarGeo.rotateX(Math.PI / 2);
  const boltCollar = makeMesh(boltCollarGeo, goldAgedPrimaryMat, 'CrossbowLoadedBoltCollar');
  boltCollar.position.set(0, 0.18, 0.89);
  crossbowWrapper.add(boltCollar);

  const boltHeadGeo = trackGeo(new THREE.ConeGeometry(0.074, 0.24, 6));
  boltHeadGeo.rotateX(Math.PI / 2);
  const boltHead = makeMesh(boltHeadGeo, luminousSilverMat, 'CrossbowLoadedBoltTip');
  boltHead.position.set(0, 0.18, 1.01);
  crossbowWrapper.add(boltHead);

  if (rightHandBone) {
    rightHandBone.add(crossbowWrapper);
  } else if (chestBone) {
    crossbowWrapper.position.set(-0.42, 0.1, 0.35);
    crossbowWrapper.rotation.set(0, 0, 0);
    chestBone.add(crossbowWrapper);
  } else {
    clone.add(crossbowWrapper);
  }
  armorGroups.push(crossbowWrapper);

  // Apply unified Arena WorldStyle shading & team rim (preserving custom PBR contrasts!)
  applyWorldStyle(clone, team, { force: true });

  const fxHandles: GoldenCrossbowmanFxHandles = {
    ponytailRoot,
    ponytailMid,
    ponytailTip
  };

  return {
    weaponObject: crossbowWrapper,
    rightHandBone,
    materials,
    geometries,
    armorGroups,
    anchorMap,
    proportions: p,
    fxHandles,
    rogueArms: {
      upperArmR: anchorMap.upperArmR?.bone || null,
      lowerArmR: anchorMap.lowerArmR?.bone || null,
      wristR: anchorMap.wristR?.bone || null,
      upperArmL: anchorMap.upperArmL?.bone || null,
      lowerArmL: anchorMap.lowerArmL?.bone || null,
      chest: anchorMap.chest?.bone || null,
      head: anchorMap.head?.bone || null
    }
  };
}
