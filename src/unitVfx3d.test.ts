import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DynamicSwordTrail,
  MAX_FIRE_SWORD_TRAIL_SAMPLES,
  buildCurseOrbitalFilamentGeo,
  buildSinuousEnergyLineGeo,
  buildSweptFlameArcGeo,
  createCurseWispOrbitMaterial,
  createFlameEnergyArcMaterial,
  createSoftWaveRingMaterial,
  createTravelingEnergyLineMaterial
} from './unitVfx3d';

test('DynamicSwordTrail records live blade motion and fades out cleanly', () => {
  const trail = new DynamicSwordTrail(8);
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.geometry.drawRange.count, 0);

  const baseA = new THREE.Vector3(0, 10, 0);
  const tipA = new THREE.Vector3(0, 26, 0);
  trail.step(0.02, 0.02, true, baseA, tipA, 1.0);
  // Only 1 sample so far -> ribbon needs >= 2 samples
  assert.equal(trail.samples.length, 1);
  assert.equal(trail.mesh.visible, false);

  const baseB = new THREE.Vector3(3, 10, 2);
  const tipB = new THREE.Vector3(7, 25, 4);
  trail.step(0.02, 0.04, true, baseB, tipB, 1.0);
  assert.equal(trail.samples.length, 2);
  assert.equal(trail.mesh.visible, true);
  assert.equal(trail.geometry.drawRange.count, 6);

  // Additional swing samples expand the ribbon up to maxSamples
  for (let i = 0; i < 10; i++) {
    trail.step(
      0.02,
      0.06 + i * 0.02,
      true,
      new THREE.Vector3(4 + i, 10, 2 + i * 0.5),
      new THREE.Vector3(9 + i * 1.4, 24, 5 + i * 0.8),
      0.9
    );
  }
  assert.ok(trail.samples.length <= 8);
  assert.equal(trail.geometry.drawRange.count, (trail.samples.length - 1) * 6);

  // Older samples drift gently upward with heat
  const newestTipYBefore = trail.samples[0].tip.y;
  trail.step(0.05, 0.4, false, null, null, 0.85);
  assert.ok(trail.samples[0].tip.y > newestTipYBefore);

  // Advancing beyond maxAgeSec fades and hides the mesh completely
  trail.step(0.25, 0.7, false, null, null, 0.85);
  assert.equal(trail.samples.length, 0);
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.geometry.drawRange.count, 0);

  trail.reset();
  assert.equal(MAX_FIRE_SWORD_TRAIL_SAMPLES, 16);
  trail.dispose();
});

test('Organic ribbon & orbital wisp geometries produce valid vertex and UV buffers', () => {
  const lineGeo = buildSinuousEnergyLineGeo(
    [
      new THREE.Vector3(0, 1.5, 0),
      new THREE.Vector3(8, 2.2, 5),
      new THREE.Vector3(18, 1.8, -3),
      new THREE.Vector3(28, 1.4, 2)
    ],
    1.1,
    18
  );
  const posAttr = lineGeo.getAttribute('position');
  const uvAttr = lineGeo.getAttribute('uv');
  assert.equal(posAttr.count, (18 + 1) * 2);
  assert.equal(uvAttr.count, (18 + 1) * 2);
  assert.ok(lineGeo.getIndex() && lineGeo.getIndex()!.count === 18 * 6);
  lineGeo.dispose();

  const wispGeo = buildCurseOrbitalFilamentGeo(1.0, 0.24, 0.14, 3, 24);
  assert.equal(wispGeo.getAttribute('position').count, (24 + 1) * 2);
  assert.equal(wispGeo.getIndex()!.count, 24 * 6);
  wispGeo.dispose();

  const flameArcGeo = buildSweptFlameArcGeo(6, 16, Math.PI * 0.8, 10, 4, 20);
  assert.equal(flameArcGeo.getAttribute('position').count, (20 + 1) * 2);
  assert.equal(flameArcGeo.getIndex()!.count, 20 * 6);
  flameArcGeo.dispose();
});

test('Translucent energy shader materials use additive blending without depth writes', () => {
  const wave = createSoftWaveRingMaterial(0xc084fc, 0xf8fafc, 0.78, 0.06, 1.2);
  const line = createTravelingEnergyLineMaterial(0xa855f7, 0xf1f5f9, 0.9, 0.55);
  const wisp = createCurseWispOrbitMaterial(0xa855f7, 0xe2e8f0);
  const flame = createFlameEnergyArcMaterial(0xfffbeb, 0xff7b00, 0xdc2626, 2.0);

  for (const mat of [wave.material, line.material, wisp.material, flame.material]) {
    assert.equal(mat.transparent, true);
    assert.equal(mat.depthWrite, false);
    assert.equal(mat.blending, THREE.AdditiveBlending);
    assert.equal(mat.side, THREE.DoubleSide);
    mat.dispose();
  }
});
