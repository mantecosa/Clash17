import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  attachIllusionistEquipment,
  computeIllusionistAbilityPose,
  computeIllusionistBasicAttackPose,
  computeIllusionistWalkPose,
  ILLUSIONIST_HERO_SCALE_MULT,
  updateIllusionistMirrors
} from './illusionist3d';
import {
  attachPuppeteerEquipment,
  computePuppeteerAbilityPose,
  computePuppeteerBasicAttackPose,
  computePuppeteerWalkPose,
  PUPPETEER_HERO_SCALE_MULT,
  updatePuppeteerGauntlets
} from './puppeteer3d';
import {
  applyPuppetControl,
  buildIllusionSpawnOverrides,
  canPuppetControl,
  getEffectiveTeam,
  ILLUSIONIST_MIRAGE_CONFIG,
  isIllusionZeroDamage,
  PUPPETEER_CONTROL_CONFIG,
  releasePuppetControl,
  selectIllusionTemplateAlly,
  selectPuppetTarget,
  shouldBreakPuppetControl,
  type UnitRuleView
} from './illusionistPuppeteerHelpers';
import { DynamicPuppetThreadRibbon } from './unitVfx3d';
import { isKayKitModelKind, resolveKayKitTemplateKey } from './kaykitHelpers';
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

test('attachIllusionistEquipment builds independent Ilusionista with 4 floating 3D mirrors and preserves template', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();

  const templateSkull = mageTemplate.getObjectByName('Skeleton_Mage_Skull');
  const templateHat = mageTemplate.getObjectByName('Skeleton_Mage_Hat');
  assert.ok(templateSkull && templateSkull.visible === true);
  assert.ok(templateHat && templateHat.visible === true);

  const cloneBlue = SkeletonUtils.clone(mageTemplate);
  const simulatedOldStaff = new THREE.Group();
  simulatedOldStaff.name = 'Simulated_Wizard_Staff';
  cloneBlue.add(simulatedOldStaff);

  const equipBlue = attachIllusionistEquipment(cloneBlue, 'blue', {
    castShadow: false,
    staffObject: simulatedOldStaff
  });
  applyWorldStyle(cloneBlue, 'blue');

  assert.equal(templateSkull.visible, true, 'Template skull must never be mutated');
  assert.equal(templateHat.visible, true, 'Template hat must never be mutated');
  assert.equal(resolveKayKitTemplateKey('illusionist'), 'skeleton_mage');
  assert.equal(isKayKitModelKind('illusionist'), false);
  assert.equal(ILLUSIONIST_HERO_SCALE_MULT, 1.48);

  assert.equal(cloneBlue.getObjectByName('Skeleton_Mage_Skull')?.visible, false);
  assert.equal(simulatedOldStaff.visible, false);

  for (const name of [
    'Illusionist_Torso',
    'Illusionist_Waist',
    'Illusionist_Pelvis',
    'Illusionist_Head',
    'Illusionist_Hair',
    'Illusionist_MirrorOrbitRoot',
    'Illusionist_MirrorFocusAnchor'
  ]) {
    assert.ok(cloneBlue.getObjectByName(name), `Missing Ilusionista part: ${name}`);
  }

  assert.equal(equipBlue.fxHandles.mirrors.length, 4, 'Ilusionista must have 4 floating 3D mirror fragments');
  assert.equal(equipBlue.fxHandles.coatFlaps.length, 4);
  assert.equal(equipBlue.fxHandles.beltCharms.length, 2);
  assert.equal(equipBlue.rightWeaponObject.name, 'Illusionist_MirrorFocusAnchor');

  const cloneRed = SkeletonUtils.clone(mageTemplate);
  const equipRed = attachIllusionistEquipment(cloneRed, 'red', { castShadow: false });
  applyWorldStyle(cloneRed, 'red');
  assert.notEqual(
    equipBlue.fxHandles.teamClothMat.color.getHex(),
    equipRed.fxHandles.teamClothMat.color.getHex(),
    'Blue and Red Ilusionista team cloth accents must differ'
  );
  assert.ok(equipBlue.fxHandles.eyeIrisMat.emissiveIntensity >= 0.7);

  // Orbiting idle vs aimed fan transition
  updateIllusionistMirrors(equipBlue.fxHandles, 1.2, 0.0, 0.0, 0.25);
  const idlePos = equipBlue.fxHandles.mirrors[0].group.position.clone();
  updateIllusionistMirrors(equipBlue.fxHandles, 1.2, 1.0, 0.85, 1.0);
  const aimedPos = equipBlue.fxHandles.mirrors[0].group.position.clone();
  assert.ok(aimedPos.distanceTo(idlePos) > 0.2, 'Mirrors must transition from orbital idle to aimed fan arc');

  const idleWalk = computeIllusionistWalkPose(0.5, false);
  const activeWalk = computeIllusionistWalkPose(Math.PI * 0.5, true);
  assert.ok(activeWalk.coatFlare > idleWalk.coatFlare);

  const atkPeak = computeIllusionistBasicAttackPose(0.45);
  const abPeak = computeIllusionistAbilityPose(0.48);
  assert.ok(atkPeak.mirrorAimBlend > 0.75);
  assert.ok(abPeak.mirrorFanSpread > 0.7);
  assert.ok(abPeak.mirrorGlow > atkPeak.mirrorGlow * 0.8);
  assert.equal(atkPeak.rigLungeZ, 0);
});

test('attachPuppeteerEquipment builds independent Titiritero with articulated gauntlets and fingertip anchors', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();
  const cloneBlue = SkeletonUtils.clone(mageTemplate);
  const simulatedOldStaff = new THREE.Group();
  cloneBlue.add(simulatedOldStaff);

  const equipBlue = attachPuppeteerEquipment(cloneBlue, 'blue', {
    castShadow: false,
    staffObject: simulatedOldStaff
  });
  applyWorldStyle(cloneBlue, 'blue');

  assert.equal(resolveKayKitTemplateKey('puppeteer'), 'skeleton_mage');
  assert.equal(isKayKitModelKind('puppeteer'), false);
  assert.equal(PUPPETEER_HERO_SCALE_MULT, 1.48);
  assert.equal(cloneBlue.getObjectByName('Skeleton_Mage_Skull')?.visible, false);
  assert.equal(simulatedOldStaff.visible, false);

  for (const name of [
    'Puppeteer_Torso',
    'Puppeteer_Waist',
    'Puppeteer_Pelvis',
    'Puppeteer_Head',
    'Puppeteer_Hair',
    'Puppeteer_CastFocusAnchor'
  ]) {
    assert.ok(cloneBlue.getObjectByName(name), `Missing Titiritero part: ${name}`);
  }

  assert.ok(equipBlue.fxHandles.gauntletL, 'Left gauntlet must be created');
  assert.ok(equipBlue.fxHandles.gauntletR, 'Right gauntlet must be created');
  assert.equal(equipBlue.fxHandles.gauntletL!.fingers.length, 4);
  assert.equal(equipBlue.fxHandles.gauntletR!.fingers.length, 4);
  assert.equal(equipBlue.fxHandles.fingerThreadAnchors.length, 6, 'Must expose 6 fingertip thread anchors');
  assert.equal(equipBlue.fxHandles.beltSpools.length, 2);

  const cloneRed = SkeletonUtils.clone(mageTemplate);
  const equipRed = attachPuppeteerEquipment(cloneRed, 'red', { castShadow: false });
  applyWorldStyle(cloneRed, 'red');
  assert.notEqual(
    equipBlue.fxHandles.teamClothMat.color.getHex(),
    equipRed.fxHandles.teamClothMat.color.getHex()
  );

  // Gauntlets spin gears and curl fingers dynamically
  const gR = equipBlue.fxHandles.gauntletR!;
  updatePuppeteerGauntlets(equipBlue.fxHandles, 0.5, 0.1, 0.1, 0.2, 0.2, 0.3, false);
  const gearIdleZ = gR.gearWheel.rotation.z;
  const fingerIdleX = gR.fingers[0].root.rotation.x;

  updatePuppeteerGauntlets(equipBlue.fxHandles, 1.4, 0.85, 0.9, 0.8, 0.8, 1.0, true);
  assert.notEqual(gR.gearWheel.rotation.z, gearIdleZ);
  assert.ok(gR.fingers[0].root.rotation.x > fingerIdleX);

  const walkA = computePuppeteerWalkPose(Math.PI * 0.5, true, false);
  const walkControlling = computePuppeteerWalkPose(Math.PI * 0.5, true, true);
  assert.ok(walkControlling.fingerCurlL > walkA.fingerCurlL && walkControlling.fingerSpreadL > walkA.fingerSpreadL);

  const atk = computePuppeteerBasicAttackPose(0.45);
  const ab = computePuppeteerAbilityPose(0.5);
  assert.ok(atk.armRX < -0.5);
  assert.ok(ab.armLX < -0.5 && ab.armRX < -0.5);
  assert.ok(ab.gauntletGlow > 1.2);
});

test('DynamicPuppetThreadRibbon updates vertex buffers cleanly and disposes resources', () => {
  const ribbon = new DynamicPuppetThreadRibbon(16, 0xa855f7, 0xf5d0fe);
  assert.equal(ribbon.mesh.visible, false);

  ribbon.update(
    new THREE.Vector3(0, 10, 0),
    new THREE.Vector3(30, 8, -40),
    0.5,
    1.1,
    6.0,
    1.5,
    0.4,
    0.9,
    0.92
  );
  assert.equal(ribbon.mesh.visible, true);
  const posArr = (ribbon.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
  assert.ok(posArr.some((v) => Math.abs(v) > 1), 'Ribbon vertices must update in place');
  assert.ok(posArr.every((v) => Number.isFinite(v)));

  ribbon.update(new THREE.Vector3(5, 5, 5), new THREE.Vector3(5, 5, 5), 0.6, 1, 4, 1, 0, 1, 0.9);
  assert.equal(ribbon.mesh.visible, false);
  ribbon.dispose();

  assert.ok(Math.abs(computeContactShadowScale(1.0, 'illusionist', false) - 0.76) < 1e-6);
  assert.ok(Math.abs(computeContactShadowScale(1.0, 'puppeteer', false) - 0.76) < 1e-6);
});

test('Espejismo rules enforce zero real damage, valid ally duplication, and mirage isolation', () => {
  const caster: UnitRuleView = {
    id: 1,
    cardId: 'illusionist',
    team: 'blue',
    x: 180,
    y: 400,
    radius: 13,
    hp: 640,
    maxHp: 640,
    dropLanded: true
  };
  const knight: UnitRuleView = {
    id: 2,
    cardId: 'royal_knight',
    team: 'blue',
    x: 205,
    y: 360,
    radius: 14,
    hp: 950,
    maxHp: 950,
    damage: 145,
    dropLanded: true
  };
  const existingMirage: UnitRuleView = {
    id: 3,
    cardId: 'pekka',
    team: 'blue',
    x: 190,
    y: 380,
    radius: 16,
    hp: 400,
    maxHp: 400,
    isIllusion: true,
    dropLanded: true
  };
  const ballista: UnitRuleView = {
    id: 4,
    cardId: 'ballista',
    team: 'blue',
    x: 175,
    y: 390,
    radius: 16,
    hp: 900,
    maxHp: 900,
    isBuilding: true,
    dropLanded: true
  };
  const enemy: UnitRuleView = {
    id: 5,
    cardId: 'valkyrie',
    team: 'red',
    x: 185,
    y: 375,
    radius: 14,
    hp: 1000,
    maxHp: 1000,
    dropLanded: true
  };

  const chosen = selectIllusionTemplateAlly(caster, [caster, existingMirage, ballista, enemy, knight]);
  assert.equal(chosen?.id, knight.id, 'Must select sturdy valid allied troop and skip illusions/buildings/enemies');

  const overrides = buildIllusionSpawnOverrides(knight, caster, 360, 640, 1, ILLUSIONIST_MIRAGE_CONFIG);
  assert.equal(overrides.damage, 0, 'Illusion must deal ZERO real damage');
  assert.equal(overrides.isIllusion, true);
  assert.equal(overrides.illusionSourceId, caster.id);
  assert.equal(overrides.illusionTemplateCardId, 'royal_knight');
  assert.ok(overrides.maxHp >= ILLUSIONIST_MIRAGE_CONFIG.illusionMinHp && overrides.maxHp <= ILLUSIONIST_MIRAGE_CONFIG.illusionMaxHpCap);
  assert.equal(isIllusionZeroDamage(overrides), true);
  assert.equal(isIllusionZeroDamage(knight), false);
});

test('Control de Marioneta rules enforce 1 puppet max, building/illusion exclusion, leash/stun break, and immunity cooldown', () => {
  const puppeteer: UnitRuleView = {
    id: 10,
    cardId: 'puppeteer',
    team: 'blue',
    x: 180,
    y: 350,
    radius: 13,
    hp: 680,
    maxHp: 680,
    dropLanded: true,
    puppetTargetId: null
  };
  const enemyBuilding: UnitRuleView = {
    id: 11,
    cardId: 'ballista',
    team: 'red',
    x: 185,
    y: 280,
    radius: 16,
    hp: 900,
    maxHp: 900,
    isBuilding: true,
    dropLanded: true
  };
  const enemyMirage: UnitRuleView = {
    id: 12,
    cardId: 'valkyrie',
    team: 'red',
    x: 185,
    y: 290,
    radius: 14,
    hp: 300,
    maxHp: 300,
    isIllusion: true,
    dropLanded: true
  };
  const enemyKnight: UnitRuleView = {
    id: 13,
    cardId: 'royal_knight',
    team: 'red',
    x: 185,
    y: 270,
    radius: 14,
    hp: 950,
    maxHp: 950,
    damage: 145,
    hitSpeed: 1.1,
    dropLanded: true
  };
  const farEnemy: UnitRuleView = {
    id: 14,
    cardId: 'pekka',
    team: 'red',
    x: 185,
    y: 80,
    radius: 16,
    hp: 2200,
    maxHp: 2200,
    damage: 420,
    hitSpeed: 1.8,
    dropLanded: true
  };

  assert.equal(canPuppetControl(puppeteer, enemyBuilding, 10), false);
  assert.equal(canPuppetControl(puppeteer, enemyMirage, 10), false);
  assert.equal(canPuppetControl(puppeteer, farEnemy, 10), false);

  const selected = selectPuppetTarget(puppeteer, [enemyBuilding, enemyMirage, farEnemy, enemyKnight], 10);
  assert.equal(selected?.id, enemyKnight.id);

  applyPuppetControl(puppeteer, enemyKnight, PUPPETEER_CONTROL_CONFIG);
  assert.equal(puppeteer.puppetTargetId, enemyKnight.id);
  assert.equal(getEffectiveTeam(enemyKnight), 'blue', 'Controlled enemy temporarily fights for Titiritero team');
  assert.equal(shouldBreakPuppetControl(puppeteer, enemyKnight), null);

  // Max 1 puppet per Titiritero
  assert.equal(canPuppetControl(puppeteer, { ...enemyKnight, id: 99, puppetControlled: false }, 10), false);

  // Leash break when > leashRangePx
  enemyKnight.y = puppeteer.y - (PUPPETEER_CONTROL_CONFIG.leashRangePx + 12);
  assert.equal(shouldBreakPuppetControl(puppeteer, enemyKnight), 'leash_broken');
  enemyKnight.y = 270;

  // Stun break
  puppeteer.stunned = true;
  assert.equal(shouldBreakPuppetControl(puppeteer, enemyKnight), 'controller_disabled');
  puppeteer.stunned = false;

  // Expiration & post-release immunity cooldown
  enemyKnight.puppetRemainingSec = 0;
  assert.equal(shouldBreakPuppetControl(puppeteer, enemyKnight), 'expired');

  releasePuppetControl(puppeteer, enemyKnight, 12.5, PUPPETEER_CONTROL_CONFIG);
  assert.equal(puppeteer.puppetTargetId, null);
  assert.equal(getEffectiveTeam(enemyKnight), 'red');
  assert.equal(canPuppetControl(puppeteer, enemyKnight, 14.0), false, 'Must respect 4.2s immunity cooldown');
  assert.equal(canPuppetControl(puppeteer, enemyKnight, 17.0), true, 'Eligible again once immunity expires');
});
