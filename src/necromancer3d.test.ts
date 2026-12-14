import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  attachNecromancerEquipment,
  computeNecromancerAttackPose,
  computeNecromancerSummonPose,
  computeNecromancerWalkPose,
  NECROMANCER_HERO_SCALE_MULT
} from './necromancer3d';
import { applyWorldStyle } from './worldStyle';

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

test('attachNecromancerEquipment equips commanding Nigromante armor without mutating skeleton_mage template', () => {
  ensureDocumentPolyfill();
  const mageTemplate = loadMageFbx();
  const templateHat = mageTemplate.getObjectByName('Skeleton_Mage_Hat');
  const templateSkull = mageTemplate.getObjectByName('Skeleton_Mage_Skull');
  assert.ok(templateHat && templateHat.visible === true);
  assert.ok(templateSkull && templateSkull.visible === true);

  const cloneBlue = SkeletonUtils.clone(mageTemplate);
  const equipBlue = attachNecromancerEquipment(cloneBlue, 'blue', { castShadow: false });
  applyWorldStyle(cloneBlue, 'blue');

  // Original template stays completely untouched
  assert.equal(templateHat.visible, true);
  assert.equal(templateSkull.visible, true);
  assert.equal(NECROMANCER_HERO_SCALE_MULT, 1.32);

  // Verify iconic Nigromante silhouette parts
  for (const name of [
    'Necromancer_HeadMaskAndHorns',
    'NecroHorn_L',
    'NecroHorn_R',
    'Necromancer_ArmoredCuirass',
    'NecroTatteredMantle',
    'Necromancer_Pauldron_L_Heavy',
    'Necromancer_Pauldron_R_Spiked',
    'Necromancer_BeltAndSkirt',
    'Necromancer_LegendaryStaffHead',
    'necro_staff_rune_ring'
  ]) {
    assert.ok(cloneBlue.getObjectByName(name), `Missing Nigromante part: ${name}`);
  }

  // Controlled violet crystal emissive intensity (bright accent, not blown-out)
  assert.ok(equipBlue.crystalMat.emissiveIntensity <= 0.95 && equipBlue.crystalMat.emissiveIntensity >= 0.45);
});

test('Nigromante procedural walk, cast attack, and skeleton summon poses produce distinct animations', () => {
  const idle = computeNecromancerWalkPose(0.5, false);
  const walkA = computeNecromancerWalkPose(Math.PI * 0.5, true);
  const walkB = computeNecromancerWalkPose(Math.PI * 1.5, true);
  assert.ok(walkA.rigBobY > idle.rigBobY, 'Walking necromancer has heavier stride bob');
  assert.notEqual(walkA.chestYaw, walkB.chestYaw);

  const windup = computeNecromancerAttackPose(0.20);
  const castSnap = computeNecromancerAttackPose(0.50);
  assert.ok(windup.chestYaw > 0.10, 'Windup twists torso back to gather dark energy');
  assert.ok(castSnap.armLX < -0.70, 'Soul bolt release snaps left clawed gauntlet forward');
  assert.ok(castSnap.crystalGlow > 1.10);

  const summonPeak = computeNecromancerSummonPose(0.50);
  assert.ok(summonPeak.armRX < -1.45, 'Summon raises ceremonial skull staff high');
  assert.ok(summonPeak.armLX < -1.0, 'Summon raises left hand to call up skeletons');
  assert.ok(summonPeak.crystalGlow > 1.8 && summonPeak.auraScale > 1.8);
});
