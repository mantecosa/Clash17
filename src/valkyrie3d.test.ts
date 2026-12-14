import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  attachValkyrieEquipment,
  computeValkyrieAttackPose,
  computeValkyrieWalkPose,
  computeValkyrieDeathPose
} from './valkyrie3d';
import {
  MELEE_VISUAL_APPROACH_DIST,
  resolveKayKitTemplateKey,
  isKayKitModelKind
} from './kaykitHelpers';
import { applyWorldStyle } from './worldStyle';

test('attachValkyrieEquipment builds independent stylized Valquiria from Skeleton_Warrior without mutating Guardián template', () => {
  (globalThis as unknown as { document: unknown }).document = {
    createElementNS: () => ({
      style: {},
      addEventListener: () => {},
      removeEventListener: () => {}
    })
  };

  const loadFbx = (p: string) => {
    const buf = fs.readFileSync(p);
    return new FBXLoader().parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      'assets/personajes/'
    );
  };

  const warriorTemplate = loadFbx('assets/personajes/Skeleton_Warrior.fbx');
  const movClips = loadFbx('assets/personajes/Rig_Medium_MovementBasic.fbx');

  const templateHelmet = warriorTemplate.getObjectByName('Skeleton_Warrior_Helmet');
  assert.ok(templateHelmet && templateHelmet.visible === true, 'Guardián template helmet must start visible');

  const cloneBlue = SkeletonUtils.clone(warriorTemplate);
  const equipBlue = attachValkyrieEquipment(cloneBlue, 'blue', { castShadow: false });

  // Original Guardián template remains 100% untouched
  assert.equal(templateHelmet.visible, true, 'Original Guardián template must never be mutated');
  assert.equal(
    cloneBlue.getObjectByName('Skeleton_Warrior_Helmet')?.visible,
    false,
    'Skeleton meshes should be hidden only on Valkyrie clone'
  );
  assert.equal(resolveKayKitTemplateKey('skeleton_guard'), 'skeleton_warrior');
  assert.equal(isKayKitModelKind('skeleton_warrior'), true);

  // Verify stylized feminine anatomy, expressive face, copper hair, Nordic armor, split skirt, cape & battleaxe
  const expectedParts = [
    'Valkyrie_Torso',
    'ValkyrieBreastplate',
    'ValkyrieChestBrooch',
    'Valkyrie_Waist',
    'ValkyrieWaistCorset',
    'Valkyrie_Pelvis',
    'ValkyrieLeatherBelt',
    'ValkyrieBeltBuckle',
    'Valkyrie_SkirtFlap_FrontL',
    'Valkyrie_SkirtFlap_FrontR',
    'Valkyrie_SkirtFlap_SideL',
    'Valkyrie_SkirtFlap_SideR',
    'Valkyrie_SkirtFlap_BackL',
    'Valkyrie_SkirtFlap_BackR',
    'Valkyrie_CapeMount',
    'Valkyrie_Cape_Seg0',
    'Valkyrie_Cape_Seg1',
    'Valkyrie_Head',
    'Valkyrie_Neck',
    'ValkyrieHeadCranium',
    'ValkyrieEyeWhite_L',
    'ValkyrieEyeIris_R',
    'ValkyrieBrow_L',
    'ValkyrieNose',
    'ValkyrieMouth',
    'Valkyrie_Diadem',
    'ValkyrieDiademCrest',
    'Valkyrie_Ponytail_Root',
    'Valkyrie_Ponytail_Mid',
    'Valkyrie_Ponytail_Tip',
    'Valkyrie_Shoulder_L',
    'Valkyrie_Shoulder_R',
    'Valkyrie_Pauldron_L',
    'Valkyrie_Pauldron_R',
    'Valkyrie_Bracer_L',
    'Valkyrie_Bracer_R',
    'Valkyrie_Gauntlet_L',
    'Valkyrie_Gauntlet_R',
    'Valkyrie_Thigh_L',
    'Valkyrie_Knee_L',
    'Valkyrie_Greave_L',
    'Valkyrie_Boot_L',
    'Valkyrie_Thigh_R',
    'Valkyrie_Knee_R',
    'Valkyrie_Greave_R',
    'Valkyrie_Boot_R',
    'Valkyrie_Battleaxe',
    'ValkyrieAxeHaft',
    'ValkyrieAxeGrip',
    'ValkyrieAxeCollarRing_0',
    'ValkyrieAxePommel',
    'ValkyrieAxePommelSpike',
    'Valkyrie_AxeHead',
    'ValkyrieAxeBolster',
    'ValkyrieAxeMedallion_F',
    'ValkyrieAxeMedallion_B',
    'ValkyrieAxeBlade_Front',
    'ValkyrieAxeBlade_Back',
    'ValkyrieAxeBladeSpine_F',
    'ValkyrieAxeBladeBody_F',
    'ValkyrieAxeBladeEdge_F',
    'Valkyrie_AxeBladeAnchor'
  ];
  for (const partName of expectedParts) {
    assert.ok(cloneBlue.getObjectByName(partName), `Missing Valkyrie 3D part: ${partName}`);
  }

  // Feminine silhouette: contoured chest wider than defined waist corset, slimmer armor depth
  cloneBlue.updateMatrixWorld(true);
  const chestSize = new THREE.Vector3();
  const waistSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('ValkyrieBreastplate')!).getSize(chestSize);
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('ValkyrieWaistCorset')!).getSize(waistSize);
  assert.ok(
    chestSize.x > waistSize.x * 1.35,
    `Expected contoured chest (${chestSize.x.toFixed(2)}) > defined waist (${waistSize.x.toFixed(2)})`
  );
  assert.ok(
    chestSize.z < 0.48,
    `Expected slimmer contoured breastplate depth < 0.48 (got ${chestSize.z.toFixed(3)})`
  );

  // Trapezoidal stylized cape: narrow at shoulders, gently flared toward mid-thigh, keeping boots clearly exposed
  const capeUpperSize = new THREE.Vector3();
  const capeLowerBox = new THREE.Box3();
  const capeLowerSize = new THREE.Vector3();
  const bootBox = new THREE.Box3();
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('ValkyrieCapeUpper')!).getSize(capeUpperSize);
  capeLowerBox.setFromObject(cloneBlue.getObjectByName('ValkyrieCapeLower')!);
  capeLowerBox.getSize(capeLowerSize);
  bootBox.setFromObject(cloneBlue.getObjectByName('Valkyrie_Boot_L')!);
  assert.ok(
    capeLowerSize.x > capeUpperSize.x * 1.15 && capeLowerSize.x < chestSize.x * 0.72,
    `Cape must flare trapezoidally (${capeUpperSize.x.toFixed(2)} -> ${capeLowerSize.x.toFixed(2)}) without exceeding shoulder silhouette (${chestSize.x.toFixed(2)})`
  );
  assert.ok(
    capeLowerBox.min.y > bootBox.max.y + 0.20,
    `Cape hem (${capeLowerBox.min.y.toFixed(3)}) must stop cleanly around mid-thigh above boots (${bootBox.max.y.toFixed(3)})`
  );

  // Asymmetric shoulder pauldrons (Left pauldron larger than Right pauldron, ~25% slimmer bulk)
  const pauldronLSize = new THREE.Vector3();
  const pauldronRSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('Valkyrie_Pauldron_L')!).getSize(pauldronLSize);
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('Valkyrie_Pauldron_R')!).getSize(pauldronRSize);
  assert.ok(
    pauldronLSize.x > pauldronRSize.x && pauldronLSize.z < 0.44,
    `Expected asymmetric slimmer pauldrons L(${pauldronLSize.x.toFixed(2)}) > R(${pauldronRSize.x.toFixed(2)})`
  );

  // Open expressive face forward (+Z) and ponytail trailing behind (-Z)
  const eyeWorld = new THREE.Vector3();
  const ponytailWorld = new THREE.Vector3();
  cloneBlue.getObjectByName('ValkyrieEyeIris_L')!.getWorldPosition(eyeWorld);
  equipBlue.fxHandles.ponytailRoot.getWorldPosition(ponytailWorld);
  assert.ok(eyeWorld.z > ponytailWorld.z, 'Open face eyes must sit ahead (+Z) of rear ponytail');

  // Double-bit battleaxe attached to right hand slot bone
  assert.ok(equipBlue.rightHandBone, 'Right hand slot bone must resolve');
  assert.ok(
    equipBlue.rightHandBone!.children.includes(equipBlue.rightWeaponObject),
    'Double-bit battleaxe must be parented to handSlotR'
  );
  assert.ok(equipBlue.fxHandles.skirtFlaps.length === 6, 'Split combat skirt must have 6 articulated flaps');

  // Team color integration via WorldStyle: #2563eb (blue) vs #dc2626 (red) ONLY on cloth/trim,
  // preserving #e06d24 hair, metallic armor & battleaxe without affecting other instances
  const cloneRed = SkeletonUtils.clone(warriorTemplate);
  const equipRed = attachValkyrieEquipment(cloneRed, 'red', { castShadow: false });
  const getMeshMat = (root: THREE.Object3D, name: string) =>
    (root.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;

  assert.equal(getMeshMat(cloneBlue, 'ValkyrieCapeUpper').color.getHex(), 0x2563eb);
  assert.equal(getMeshMat(cloneBlue, 'ValkyrieSkirtMesh_FrontL').color.getHex(), 0x2563eb);
  assert.equal(getMeshMat(cloneRed, 'ValkyrieCapeUpper').color.getHex(), 0xdc2626);
  assert.equal(getMeshMat(cloneRed, 'ValkyrieSkirtMesh_FrontL').color.getHex(), 0xdc2626);
  assert.equal(getMeshMat(cloneBlue, 'ValkyrieHairCap').color.getHex(), 0xe06d24);
  assert.equal(getMeshMat(cloneRed, 'ValkyrieHairCap').color.getHex(), 0xe06d24);
  assert.equal(
    getMeshMat(cloneBlue, 'ValkyrieAxeHaft').color.getHex(),
    getMeshMat(cloneRed, 'ValkyrieAxeHaft').color.getHex(),
    'Double-bit battleaxe hardwood haft must never be tinted by team'
  );

  // Switching team via applyWorldStyle updates cloth cleanly without mutating hair, armor, or axe
  const cloneSwitch = SkeletonUtils.clone(warriorTemplate);
  const equipSwitch = attachValkyrieEquipment(cloneSwitch, 'blue', { castShadow: false });
  applyWorldStyle(cloneSwitch, 'red');
  assert.equal(getMeshMat(cloneSwitch, 'ValkyrieCapeUpper').color.getHex(), 0xdc2626);
  assert.equal(getMeshMat(cloneSwitch, 'ValkyrieSkirtMesh_BackL').color.getHex(), 0xdc2626);
  assert.equal(getMeshMat(cloneSwitch, 'ValkyrieTunicBase').color.getHex(), 0xdc2626);
  assert.equal(getMeshMat(cloneSwitch, 'ValkyrieHairCap').color.getHex(), 0xe06d24);
  assert.equal(getMeshMat(cloneSwitch, 'ValkyrieBreastplate').color.getHex(), 0xc2cbd8);
  assert.equal(getMeshMat(cloneBlue, 'ValkyrieCapeUpper').color.getHex(), 0x2563eb);
  for (const m of equipSwitch.materials) m.dispose();
  for (const g of equipSwitch.geometries) g.dispose();
  assert.notEqual(
    equipBlue.fxHandles.teamTrimMat.color.getHex(),
    equipRed.fxHandles.teamTrimMat.color.getHex(),
    'Blue and Red team trim accents must visually distinguish teams'
  );

  // Verify 3D curved orange-gold whirlwind slash ribbon (not a flat generic circle)
  assert.equal(equipBlue.fxHandles.spinTrailGroup.name, 'Valkyrie_SpinTrail');
  const trailOuter = equipBlue.fxHandles.spinTrailGroup.getObjectByName('Valkyrie_SpinTrailOuter') as THREE.Mesh;
  const trailCore = equipBlue.fxHandles.spinTrailGroup.getObjectByName('Valkyrie_SpinTrailCore') as THREE.Mesh;
  assert.ok(trailOuter && trailCore, 'Expected outer and core 3D slash ribbon meshes');
  assert.ok(trailOuter.geometry.getAttribute('color'), 'Slash ribbon must carry vertex color gradient');
  assert.equal(equipBlue.fxHandles.spinTrailOuterMat.blending, THREE.AdditiveBlending);

  // Verify world proportions, head/body ratio (~24% max), symmetric diadem, and grounded boots
  const visBox = new THREE.Box3();
  const tmpPt = new THREE.Vector3();
  cloneBlue.traverse((o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.visible && m.geometry?.attributes?.position) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        tmpPt.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        visBox.expandByPoint(tmpPt);
      }
    }
  });
  const visSize = new THREE.Vector3();
  visBox.getSize(visSize);
  const guardRawSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(warriorTemplate).getSize(guardRawSize);
  const scaledWorldHeight = visSize.y * (0.38 / guardRawSize.y) * 1.90;
  assert.ok(
    scaledWorldHeight >= 0.48 && scaledWorldHeight <= 0.53,
    `Expected heroic warrior world height ~0.50 (got ${scaledWorldHeight.toFixed(3)})`
  );
  assert.ok(visBox.min.y >= -0.02, `Boots must sit flush at floor (minY=${visBox.min.y.toFixed(3)})`);

  const craniumSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('ValkyrieHeadCranium')!).getSize(craniumSize);
  assert.ok(
    craniumSize.y / visSize.y < 0.24,
    `Head-to-body ratio must be balanced athletic hero proportion (got ${(craniumSize.y / visSize.y).toFixed(3)})`
  );
  const diademCenter = new THREE.Vector3();
  new THREE.Box3().setFromObject(cloneBlue.getObjectByName('Valkyrie_Diadem')!).getCenter(diademCenter);
  assert.ok(Math.abs(diademCenter.x) < 0.005, `Diadem must be centered symmetrically (cx=${diademCenter.x.toFixed(4)})`);

  // Verify zero chin sinking & zero non-uniform head scale across full Walking_A cycle
  const mixer = new THREE.AnimationMixer(cloneBlue);
  const walkClip = movClips.animations.find((c) => c.name === 'Walking_A');
  assert.ok(walkClip, 'Expected KayKit Walking_A clip');
  cloneBlue.updateMatrixWorld(true);
  const axePos0 = new THREE.Vector3();
  const footPos0 = new THREE.Vector3();
  equipBlue.fxHandles.axeBladeAnchor.getWorldPosition(axePos0);
  equipBlue.fxHandles.legBones.footL!.getWorldPosition(footPos0);

  const act = mixer.clipAction(walkClip!);
  act.reset().play();
  const headScale = new THREE.Vector3();
  const chinBox = new THREE.Box3();
  const collarBox = new THREE.Box3();
  for (const frac of [0.0, 0.25, 0.5, 0.75]) {
    act.time = frac * walkClip!.duration;
    mixer.update(0);
    cloneBlue.updateMatrixWorld(true);
    equipBlue.valkyrieArms.head!.getWorldScale(headScale);
    assert.ok(
      Math.abs(headScale.x - 1) < 0.01 &&
        Math.abs(headScale.y - 1) < 0.01 &&
        Math.abs(headScale.z - 1) < 0.01,
      `Head bone world scale must remain uniform 1,1,1 at t=${frac} (got ${headScale.toArray().join(',')})`
    );
    chinBox.setFromObject(cloneBlue.getObjectByName('ValkyrieChin')!);
    collarBox.setFromObject(cloneBlue.getObjectByName('ValkyrieCollarSkin')!);
    assert.ok(
      chinBox.min.y > collarBox.max.y + 0.04,
      `Chin must stay cleanly above chest collar during Walking_A at t=${frac} (chinMin=${chinBox.min.y.toFixed(3)}, collarMax=${collarBox.max.y.toFixed(3)})`
    );
  }

  // Verify multi-frame Walking_A + procedural offset restore/snapshot pattern prevents rotation drift
  const baseQuats = new Map<THREE.Bone, THREE.Quaternion>();
  cloneBlue.traverse((o) => {
    if ((o as THREE.Bone).isBone) baseQuats.set(o as THREE.Bone, o.quaternion.clone());
  });
  const tmpEuler = new THREE.Euler();
  for (let f = 0; f < 90; f++) {
    for (const [b, q] of baseQuats) b.quaternion.copy(q);
    mixer.update(1 / 60);
    for (const [b, q] of baseQuats) q.copy(b.quaternion);
    const wp = computeValkyrieWalkPose((act.time / walkClip!.duration) * Math.PI * 2, true);
    equipBlue.valkyrieArms.head!.rotateY(wp.headYaw);
    equipBlue.fxHandles.legBones.hips!.rotateY(wp.hipsYawY);
    tmpEuler.setFromQuaternion(equipBlue.valkyrieArms.head!.quaternion, 'YXZ');
    assert.ok(Math.abs(tmpEuler.y) < 0.06, `Head yaw must not drift across walk frames (got ${tmpEuler.y.toFixed(3)})`);
    tmpEuler.setFromQuaternion(equipBlue.fxHandles.legBones.hips!.quaternion, 'YXZ');
    assert.ok(Math.abs(tmpEuler.y) < 0.06, `Hips yaw must not drift across walk frames (got ${tmpEuler.y.toFixed(3)})`);
  }

  act.time = 0;
  mixer.update(0.32);
  cloneBlue.updateMatrixWorld(true);
  const axePos1 = new THREE.Vector3();
  const footPos1 = new THREE.Vector3();
  equipBlue.fxHandles.axeBladeAnchor.getWorldPosition(axePos1);
  equipBlue.fxHandles.legBones.footL!.getWorldPosition(footPos1);

  assert.ok(Number.isFinite(axePos1.x) && Number.isFinite(axePos1.y) && Number.isFinite(axePos1.z));
  assert.ok(axePos0.distanceTo(axePos1) > 0.01, 'Double-bit battleaxe must animate cleanly with handSlotR');
  assert.ok(footPos0.distanceTo(footPos1) > 0.01, 'Valkyrie legs must animate cleanly with Walking_A');
  act.stop();

  for (const equip of [equipBlue, equipRed]) {
    for (const m of equip.materials) m.dispose();
    for (const g of equip.geometries) g.dispose();
  }
});

test('Valkyrie walk, 0.35s 360° whirlwind spin attack (Giro de Hacha), and death poses are smooth and finite', () => {
  const prep = computeValkyrieAttackPose(0.12);
  const wind = computeValkyrieAttackPose(0.25);
  const spinStart = computeValkyrieAttackPose(0.27);
  const midSpin = computeValkyrieAttackPose(0.39);
  const endSpin = computeValkyrieAttackPose(0.51);
  const recover = computeValkyrieAttackPose(0.99);

  // Stage 1: leg flex & torso coil
  assert.ok(prep.lowerLegFlex > 0.2 && prep.upperLegFlex < -0.1, 'Spin windup flexes legs');
  assert.ok(prep.chestYaw < -0.25, 'Spin windup coils torso before cleave');

  // Stage 2 & 3: outward horizontal right-arm extension (-armRZ) & ~0.35s (0.24 * 1.45s) full 360° spin
  assert.ok(wind.armRZ < -1.1 && wind.spinSpeedNorm > 0.5, 'Right arm snaps outward horizontally into cleave');
  assert.ok(spinStart.rigYawY >= -0.01 && spinStart.rigYawY <= 0.1, '360° spin begins cleanly around 0 rad at p=0.27');
  assert.ok(midSpin.rigYawY > Math.PI * 0.7 && midSpin.rigYawY < Math.PI * 1.35, 'Mid-spin sweeps smoothly through ~180°');
  assert.ok(Math.abs(endSpin.rigYawY - Math.PI * 2) < 0.2, '360° spin finishes full 2*PI rotation right at p=0.51 (~0.35s)');
  assert.ok(midSpin.trailOpacity > 0.9 && midSpin.axeBladeFlatMix === 1, '3D orange-gold ribbon & flat blade active during spin');
  assert.ok(midSpin.ponytailFlareX > 0.8 && midSpin.capeFlareX > 0.9 && midSpin.skirtFlare > 0.4, 'Secondary hair/cape/skirt flare during spin');

  // Stage 5: clean upright recovery at 2*PI with trail faded out (no snapback)
  assert.ok(Math.abs(recover.rigYawY - Math.PI * 2) < 1e-6, 'Recovery settles cleanly at 2*PI');
  assert.equal(recover.trailOpacity, 0, '3D slash ribbon fades completely on recovery');
  assert.ok(recover.lowerLegFlex < 0.05, 'Legs straighten cleanly on recovery');

  // Walk choreography keeps firm upright posture without jelly roll/yaw oscillation
  const walkIdle = computeValkyrieWalkPose(0.4, false);
  const walkA = computeValkyrieWalkPose(Math.PI * 0.5, true);
  const walkB = computeValkyrieWalkPose(Math.PI * 1.5, true);
  assert.equal(walkIdle.hipsRollZ, 0);
  assert.equal(walkA.chestRoll, 0, 'Walking shoulders/torso remain level without jelly roll');
  assert.equal(walkA.rigRollZ, 0, 'Walking rig avoids artificial lateral body sway');
  assert.equal(walkA.headYaw, 0, 'Walking head stays locked steady facing movement direction');
  assert.ok(Math.abs(walkA.hipsRollZ) <= 0.02 && Math.abs(walkA.chestYaw) <= 0.04, 'Walk rotations remain firm and restrained');
  assert.ok(walkA.armRZ < 0 && walkA.armLZ > 0, 'Walking arms stay cleared outward from torso');
  assert.ok(walkA.chestPitch < 0.06, 'Walking torso stays upright without hunching head into collar');
  assert.ok(walkA.hipsRollZ * walkB.hipsRollZ < 0, 'Walking stride alternates subtle hip sway');
  assert.ok(walkA.ponytailSwingZ * walkB.ponytailSwingZ < 0, 'Ponytail sways side-to-side during walk');

  // Death collapse choreography
  const deathStart = computeValkyrieDeathPose(0);
  const deathEnd = computeValkyrieDeathPose(1);
  assert.equal(deathStart.hipsDropY, 0);
  assert.ok(deathEnd.hipsDropY < -0.4, 'Valkyrie collapses naturally on death');
  assert.ok(deathEnd.lowerLegLPitch > 1.0 && deathEnd.upperLegLPitch < -0.5, 'Knees buckle on death');
  assert.ok(deathEnd.axeDropY < -0.1 && deathEnd.axeTiltX > 0.5, 'Battleaxe drops alongside falling arm');

  for (const pose of [prep, wind, spinStart, midSpin, endSpin, recover, walkIdle, walkA, walkB, deathStart, deathEnd]) {
    for (const v of Object.values(pose)) {
      assert.ok(Number.isFinite(v), 'All Valkyrie pose outputs must be finite');
    }
  }
});

test('Valquiria keeps independent melee engage distance alongside untouched Guardián', () => {
  assert.equal(MELEE_VISUAL_APPROACH_DIST.valkyrie, 8.5);
  assert.equal(MELEE_VISUAL_APPROACH_DIST.skeleton_guard, 8.5);
});
