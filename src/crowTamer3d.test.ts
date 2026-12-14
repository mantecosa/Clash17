import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  attachCrowTamerEquipment,
  computeCrowTamerAbilityPose,
  computeCrowTamerBasicAttackPose,
  computeCrowTamerCommandPose,
  computeCrowTamerWalkPose,
  computeUnifiedCrowScale,
  createStylizedCrow3D,
  CROW_TAMER_AMBIENT_CROW_SCALE,
  CROW_TAMER_HERO_SCALE_MULT,
  updateCrowFlightPose
} from './crowTamer3d';
import {
  isKayKitModelKind,
  resolveKayKitTemplateKey
} from './kaykitHelpers';
import { applyWorldStyle, computeContactShadowScale } from './worldStyle';

function ensureDocumentPolyfill() {
  (globalThis as unknown as { document: unknown }).document = {
    createElementNS: () => ({
      style: {},
      addEventListener: () => {},
      removeEventListener: () => {}
    })
  };
}

function loadMageFbx() {
  const buf = fs.readFileSync('assets/personajes/Skeleton_Mage.fbx');
  return new FBXLoader().parse(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    'assets/personajes/'
  );
}

test('attachCrowTamerEquipment builds independent Domadora de Cuervos without mutating Guerrero Arcano template', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();

  const templateSkull = mageTemplate.getObjectByName('Skeleton_Mage_Skull');
  const templateHat = mageTemplate.getObjectByName('Skeleton_Mage_Hat');
  assert.ok(templateSkull && templateSkull.visible === true, 'Guerrero Arcano skull must start visible');
  assert.ok(templateHat && templateHat.visible === true, 'Guerrero Arcano wizard hat must start visible');

  const cloneBlue = SkeletonUtils.clone(mageTemplate);
  const simulatedOldStaff = new THREE.Group();
  simulatedOldStaff.name = 'Simulated_Wizard_Staff';
  cloneBlue.add(simulatedOldStaff);
  const equipBlue = attachCrowTamerEquipment(cloneBlue, 'blue', {
    castShadow: false,
    staffObject: simulatedOldStaff
  });

  // Guerrero Arcano template stays 100% untouched
  assert.equal(templateSkull.visible, true, 'Original Guerrero Arcano skull must never be mutated');
  assert.equal(templateHat.visible, true, 'Original Guerrero Arcano wizard hat must never be mutated');
  assert.equal(resolveKayKitTemplateKey('crow_tamer'), 'skeleton_mage');
  assert.equal(resolveKayKitTemplateKey('skeleton_mage'), 'skeleton_mage');
  assert.equal(isKayKitModelKind('crow_tamer'), false);
  assert.equal(isKayKitModelKind('crow_summon'), false);

  // Inherited skeleton meshes & inherited wizard staff hidden ONLY on Domadora's clone
  assert.equal(
    cloneBlue.getObjectByName('Skeleton_Mage_Skull')?.visible,
    false,
    'Inherited skeleton skull should be hidden on Domadora clone'
  );
  assert.equal(
    simulatedOldStaff.visible,
    false,
    'Inherited wizard staff should be hidden on Domadora clone'
  );

  // Verify independent feminine fantasy silhouette, hood, split skirts, boots, belt charms & staff
  const expectedParts = [
    'CrowTamer_Torso',
    'CrowTamerBodice',
    'CrowTamerBodiceCorset',
    'CrowTamerTeamSash',
    'CrowTamerChestCrystal',
    'CrowTamer_Pauldron_L',
    'CrowTamer_Pauldron_R',
    'CrowTamer_Waist',
    'CrowTamer_Pelvis',
    'CrowTamer_Belt',
    'CrowTamer_BeltCharm_L',
    'CrowTamer_BeltCharm_R',
    'CrowTamer_SkirtFlap_FrontL',
    'CrowTamer_SkirtFlap_FrontR',
    'CrowTamer_SkirtFlap_SideL',
    'CrowTamer_SkirtFlap_SideR',
    'CrowTamer_SkirtFlap_BackL',
    'CrowTamer_SkirtFlap_BackR',
    'CrowTamer_Head',
    'CrowTamerHeadCranium',
    'CrowTamerEyeIris_L',
    'CrowTamerEyeIris_R',
    'CrowTamerMouth',
    'CrowTamer_Hood',
    'CrowTamerHoodOuter',
    'CrowTamer_HairBack_Upper',
    'CrowTamer_HairBack_Lower',
    'CrowTamer_Sleeve_L',
    'CrowTamer_Sleeve_R',
    'CrowTamer_Glove_L',
    'CrowTamer_Glove_R',
    'CrowTamer_HandChargeOrb',
    'CrowTamer_Thigh_L',
    'CrowTamer_BootLeg_L',
    'CrowTamer_Boot_L',
    'CrowTamer_Thigh_R',
    'CrowTamer_BootLeg_R',
    'CrowTamer_Boot_R',
    'CrowTamer_Staff',
    'CrowTamerStaffShaft',
    'CrowTamer_StaffHead',
    'CrowTamer_StaffCrystal',
    'CrowTamer_StaffRuneRing',
    'CrowTamer_StaffTipAnchor',
    'CrowTamer_AmbientFlock'
  ];
  for (const name of expectedParts) {
    const obj = cloneBlue.getObjectByName(name);
    assert.ok(obj, `Missing Domadora component: ${name}`);
  }

  // Staff must be anchored to the real right hand bone and expose staffTipAnchor as rightWeaponObject
  assert.ok(equipBlue.rightHandBone, 'Right hand bone must resolve');
  assert.equal(equipBlue.staffGroup.parent, equipBlue.rightHandBone);
  assert.equal(equipBlue.rightWeaponObject.name, 'CrowTamer_StaffTipAnchor');
  assert.equal(equipBlue.fxHandles.skirtFlaps.length, 6);
  assert.equal(equipBlue.fxHandles.beltCharms.length, 2);
  assert.equal(equipBlue.fxHandles.ambientCrows.length, 3);

  // Team cloth distinction between blue & red clones
  const cloneRed = SkeletonUtils.clone(mageTemplate);
  const equipRed = attachCrowTamerEquipment(cloneRed, 'red', {
    castShadow: false,
    includeAmbientCrows: false
  });
  assert.equal(equipRed.fxHandles.ambientCrows.length, 0);
  assert.notEqual(
    equipBlue.fxHandles.teamClothMat.color.getHex(),
    equipRed.fxHandles.teamClothMat.color.getHex(),
    'Blue and Red team sash accents must differ'
  );

  // Violet eyes and crystal keep their own violet emissive after applyWorldStyle (clamped cleanly to <= 0.85)
  assert.ok(equipBlue.fxHandles.staffCrystalMat.emissiveIntensity >= 0.75);
  assert.ok(equipBlue.fxHandles.eyeIrisMat.emissiveIntensity >= 0.75);
});

test('createStylizedCrow3D and updateCrowFlightPose build articulated 3D crows across flight states', () => {
  ensureDocumentPolyfill();

  const blueCrow = createStylizedCrow3D('blue', { castShadow: false, scale: 0.72 });
  const redCrow = createStylizedCrow3D('red', { castShadow: false, scale: 0.72 });
  applyWorldStyle(blueCrow.root, 'blue');
  applyWorldStyle(redCrow.root, 'red');

  for (const partName of [
    'Crow_Root',
    'Crow_BodyGroup',
    'Crow_Head',
    'Crow_Beak_Upper',
    'Crow_Beak_Lower',
    'Crow_Eye_L',
    'Crow_Eye_R',
    'Crow_Wing_L',
    'Crow_WingTip_L',
    'Crow_Wing_R',
    'Crow_WingTip_R',
    'Crow_Tail',
    'Crow_Talons'
  ]) {
    assert.ok(blueCrow.root.getObjectByName(partName), `Missing 3D crow part: ${partName}`);
  }

  assert.notEqual(
    blueCrow.teamRibbonMat.color.getHex(),
    redCrow.teamRibbonMat.color.getHex(),
    'Blue and Red crows must have distinct team ribbon tint'
  );

  updateCrowFlightPose(blueCrow, 0.42, 'flap');
  const flapWingZ = blueCrow.wingL.rotation.z;

  updateCrowFlightPose(blueCrow, 0.42, 'dive', 0.5);
  assert.ok(blueCrow.bodyGroup.rotation.x > 0.45, 'Diving crow must pitch downward aggressively');
  assert.notEqual(blueCrow.wingL.rotation.z, flapWingZ);

  updateCrowFlightPose(blueCrow, 0.15, 'takeoff');
  assert.ok(blueCrow.bodyGroup.rotation.x < 0, 'Takeoff crow must pitch upward');

  updateCrowFlightPose(blueCrow, 0.25, 'land');
  assert.ok(blueCrow.talonsGroup.rotation.x < 0, 'Landing crow extends talons forward');

  updateCrowFlightPose(blueCrow, 0.60, 'circle');
  assert.ok(Math.abs(blueCrow.bodyGroup.rotation.z) > 0.2, 'Circling crow banks into turn');
});

test('Domadora command & Bandada Voraz poses stay upright without forward-leaning orb casting', () => {
  const idlePose = computeCrowTamerWalkPose(0.5, false);
  const walkPoseA = computeCrowTamerWalkPose(Math.PI * 0.5, true);
  const walkPoseB = computeCrowTamerWalkPose(Math.PI * 1.5, true);
  assert.ok(walkPoseA.skirtFlare > idlePose.skirtFlare, 'Split skirt flares wider while walking');
  assert.notEqual(walkPoseA.hipsRollZ, walkPoseB.hipsRollZ);

  const windup = computeCrowTamerBasicAttackPose(0.2);
  const peak = computeCrowTamerBasicAttackPose(0.46);
  const command = computeCrowTamerBasicAttackPose(0.66);
  const settle = computeCrowTamerBasicAttackPose(0.95);
  assert.deepEqual(command, computeCrowTamerCommandPose(0.66));

  for (const p of [windup, peak, command, settle]) {
    assert.ok(Math.abs(p.chestPitch) <= 0.03, 'Domadora keeps an upright posture while commanding crows');
    assert.equal(p.rigLungeZ, 0, 'Domadora must not lunge forward like a projectile caster');
    assert.equal(p.handChargeScale, 0, 'Left-hand orb charge must remain disabled');
  }
  assert.ok(peak.crystalGlow > windup.crystalGlow, 'Staff crystal illuminates as staff rises');
  assert.ok(peak.armRX < -0.6, 'Staff lifts progressively during command windup');
  assert.ok(peak.wristRY > 0.15 && command.wristRY < -0.15, 'Wrist rotates cleanly across command gesture');
  assert.ok(Math.abs(command.chestYaw) > 0.06, 'Moderate torso twist accompanies command gesture');

  const abPeak = computeCrowTamerAbilityPose(0.48);
  assert.ok(abPeak.armRX < -1.1, 'Bandada Voraz raises staff cleanly overhead');
  assert.ok(Math.abs(abPeak.chestPitch) <= 0.03, 'Bandada Voraz maintains upright posture');
  assert.equal(abPeak.rigLungeZ, 0);
  assert.ok(abPeak.crystalGlow > 1.8, 'Bandada Voraz surges staff crystal intensely');
  assert.ok(abPeak.auraScale > 1.9, 'Bandada Voraz expands staff violet aura');
});

test('Domadora staff crystal anchor and contact shadows integrate cleanly', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();
  const clone = SkeletonUtils.clone(mageTemplate);
  const equip = attachCrowTamerEquipment(clone, 'blue', {
    castShadow: false,
    includeAmbientCrows: false
  });
  clone.position.set(1.5, 0, -2.0);
  clone.updateMatrixWorld(true);

  const anchorWorld = new THREE.Vector3();
  equip.rightWeaponObject.getWorldPosition(anchorWorld);
  assert.ok(Number.isFinite(anchorWorld.x) && Number.isFinite(anchorWorld.y) && anchorWorld.y > 0.3);

  assert.ok(Math.abs(computeContactShadowScale(1.0, 'crow_tamer', false) - 0.76) < 1e-6);
  assert.ok(Math.abs(computeContactShadowScale(1.0, 'crow_summon', false) - 0.18) < 1e-6);
});

test('Domadora hero scale preserves uniform proportions and combat crows unify identically with spawn crows', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();
  mageTemplate.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(mageTemplate);
  const rawCenter = rawBox.getCenter(new THREE.Vector3());
  const rawSize = rawBox.getSize(new THREE.Vector3());

  const holderBase = new THREE.Group();
  const cloneBase = SkeletonUtils.clone(mageTemplate);
  attachCrowTamerEquipment(cloneBase, 'blue', { castShadow: false, includeAmbientCrows: false });
  const baseScale = 0.38 / Math.max(0.001, rawSize.y);
  cloneBase.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  holderBase.scale.setScalar(baseScale * 1.05);
  holderBase.add(cloneBase);
  holderBase.updateMatrixWorld(true);

  const holderScaled = new THREE.Group();
  const cloneScaled = SkeletonUtils.clone(mageTemplate);
  const scaledEquip = attachCrowTamerEquipment(cloneScaled, 'blue', {
    castShadow: false,
    includeAmbientCrows: true
  });
  cloneScaled.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  holderScaled.scale.setScalar(baseScale * CROW_TAMER_HERO_SCALE_MULT);
  holderScaled.position.y = 0.018;
  holderScaled.add(cloneScaled);
  const spawnCrow = scaledEquip.fxHandles.ambientCrows[0].crow;
  spawnCrow.root.scale.setScalar(CROW_TAMER_AMBIENT_CROW_SCALE);
  holderScaled.updateMatrixWorld(true);

  const measureBody = (root: THREE.Object3D) => {
    const box = new THREE.Box3();
    root.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh || !m.visible || /Staff|Crow_/i.test(m.name)) return;
      let p: THREE.Object3D | null = m.parent;
      while (p) {
        if (!p.visible) return;
        p = p.parent;
      }
      m.geometry.computeBoundingBox();
      if (!m.geometry.boundingBox) return;
      const b = m.geometry.boundingBox.clone();
      b.applyMatrix4(m.matrixWorld);
      box.union(b);
    });
    return box;
  };

  const bOld = measureBody(holderBase);
  const bNew = measureBody(holderScaled);
  const sOld = bOld.getSize(new THREE.Vector3());
  const sNew = bNew.getSize(new THREE.Vector3());
  assert.ok(sNew.y >= 0.47 && sNew.y <= 0.53, `Expected standard hero body height (~0.50), got ${sNew.y}`);
  assert.ok(Math.abs(bNew.min.y) < 0.003, `Expected grounded feet near y=0, got ${bNew.min.y}`);
  assert.ok(Math.abs((sNew.x / sNew.y) - (sOld.x / sOld.y)) < 1e-4, 'Width-to-height ratio must stay uniform');
  assert.ok(Math.abs((sNew.z / sNew.y) - (sOld.z / sOld.y)) < 1e-4, 'Depth-to-height ratio must stay uniform');

  // Reset rotations to compare exact rest geometry world size between spawn crow & combat crow
  spawnCrow.root.rotation.set(0, 0, 0);
  holderScaled.updateMatrixWorld(true);
  const combatCrow = createStylizedCrow3D('blue', {
    castShadow: false,
    scale: computeUnifiedCrowScale(baseScale)
  });
  combatCrow.root.updateMatrixWorld(true);

  const spawnCrowSize = new THREE.Box3().setFromObject(spawnCrow.root).getSize(new THREE.Vector3());
  const combatCrowSize = new THREE.Box3().setFromObject(combatCrow.root).getSize(new THREE.Vector3());
  assert.ok(Math.abs(combatCrowSize.x - spawnCrowSize.x) < 1e-5, 'Combat crow wingspan must match spawn crow identically');
  assert.ok(Math.abs(combatCrowSize.y - spawnCrowSize.y) < 1e-5, 'Combat crow height must match spawn crow identically');
  assert.ok(Math.abs(combatCrowSize.z - spawnCrowSize.z) < 1e-5, 'Combat crow length must match spawn crow identically');
  assert.equal(combatCrow.geometries.length, spawnCrow.geometries.length);
  assert.equal(combatCrow.materials.length, spawnCrow.materials.length);
});
