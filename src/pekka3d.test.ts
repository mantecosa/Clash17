import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  attachPekkaEquipment,
  computePekkaAttackPose,
  computePekkaWalkPose,
  computePekkaDeathPose,
  computePekkaHpBarY,
  PEKKA_HP_BAR_CLEARANCE,
  PEKKA_VISUAL_SCALE
} from './pekka3d';
import {
  MELEE_VISUAL_APPROACH_DIST,
  resolveKayKitTemplateKey,
  isKayKitModelKind
} from './kaykitHelpers';
import { applyWorldStyle, computeContactShadowScale } from './worldStyle';

test('attachPekkaEquipment builds symmetric, wide & squat classic Clash Royale P.E.K.K.A without mutating Guardián template', () => {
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
  const genClips = loadFbx('assets/personajes/Rig_Medium_General.fbx');
  const movClips = loadFbx('assets/personajes/Rig_Medium_MovementBasic.fbx');

  const templateHelmet = warriorTemplate.getObjectByName('Skeleton_Warrior_Helmet');
  assert.ok(templateHelmet && templateHelmet.visible === true, 'Guardián template helmet must start visible');

  const cloneBlue = SkeletonUtils.clone(warriorTemplate);
  const equipBlue = attachPekkaEquipment(cloneBlue, 'blue', { castShadow: false });

  // Original Guardián template stays 100% untouched
  assert.equal(templateHelmet.visible, true, 'Original Guardián template must never be mutated');
  assert.equal(
    cloneBlue.getObjectByName('Skeleton_Warrior_Helmet')?.visible,
    false,
    'Skeleton meshes should be hidden only on P.E.K.K.A clone'
  );
  assert.equal(resolveKayKitTemplateKey('skeleton_guard'), 'skeleton_warrior');
  assert.equal(isKayKitModelKind('skeleton_warrior'), true);

  // Verify rebuilt helmet, horns, triangular eyes, barrel armor, symmetric back, pauldrons & greatsword parts
  const expectedParts = [
    'Pekka_Helmet',
    'PekkaHelmMainShell',
    'PekkaHelmCrown',
    'PekkaHelmCenterCrest',
    'PekkaHelmVisorRecess',
    'PekkaHelmVisorGlow',
    'PekkaHelmBrow_L',
    'PekkaHelmBrow_R',
    'PekkaHelmNoseBridge',
    'PekkaHelmFaceGuard',
    'PekkaHelmChinGuard',
    'PekkaHelmSideGlow_L',
    'PekkaHelmSideGlow_R',
    'PekkaHelmBackGuard',
    'PekkaEye_L',
    'PekkaEye_R',
    'Pekka_Horn_L',
    'Pekka_Horn_R',
    'PekkaHornGlowBase_L',
    'PekkaHornGlowBase_R',
    'PekkaHornBlade_L',
    'PekkaHornBlade_R',
    'PekkaHornTip_L',
    'PekkaHornTip_R',
    'Pekka_Torso',
    'PekkaCuirassShell',
    'PekkaChestPlate_L',
    'PekkaChestPlate_R',
    'PekkaChestCrest',
    'PekkaChestCenterStud',
    'PekkaBackPlate',
    'PekkaBackSpineBand_0',
    'PekkaBackSpineBand_1',
    'PekkaBackSpineBand_2',
    'PekkaBackScapula_L',
    'PekkaBackScapula_R',
    'Pekka_Waist',
    'Pekka_Pelvis',
    'PekkaBeltBuckle',
    'Pekka_Shoulder_L',
    'Pekka_Shoulder_R',
    'Pekka_Pauldron_L',
    'Pekka_Pauldron_R',
    'PekkaPauldronSpike_L',
    'PekkaPauldronSpike_R',
    'PekkaElbowGuard_L',
    'PekkaElbowGuard_R',
    'Pekka_Forearm_L',
    'Pekka_Forearm_R',
    'Pekka_Gauntlet_L',
    'Pekka_Gauntlet_R',
    'Pekka_Thigh_L',
    'Pekka_Thigh_R',
    'Pekka_Shin_L',
    'Pekka_Shin_R',
    'PekkaKneeGuard_L',
    'PekkaKneeGuard_R',
    'Pekka_Boot_L',
    'Pekka_Boot_R',
    'Pekka_Greatsword',
    'PekkaSwordPommel',
    'PekkaSwordHilt',
    'PekkaSwordCrossguard',
    'PekkaSwordBladeEdge',
    'PekkaSwordBladeBody',
    'PekkaSwordFuller',
    'Pekka_SwordTipAnchor'
  ];
  for (const partName of expectedParts) {
    assert.ok(cloneBlue.getObjectByName(partName), `Missing P.E.K.K.A 3D part: ${partName}`);
  }
  assert.equal(cloneBlue.getObjectByName('PekkaBackSpike_0'), undefined, 'Asymmetrical loose back spikes must be absent');

  // Greatsword anchored cleanly to handSlotR and well clear of the ground
  assert.ok(equipBlue.rightHandBone, 'Right hand slot bone must resolve');
  assert.ok(
    equipBlue.rightHandBone!.children.includes(equipBlue.rightWeaponObject),
    'Colossal greatsword must be parented to handSlotR'
  );

  // Put clone into Idle_A pose and wrap in PEKKA_VISUAL_SCALE container (1.55, 1.32, 1.50)
  const idleClip = genClips.animations.find((c) => c.name === 'Idle_A');
  assert.ok(idleClip, 'Expected Idle_A clip');
  const idleMixer = new THREE.AnimationMixer(cloneBlue);
  idleMixer.clipAction(idleClip!).play();
  idleMixer.update(0.1);
  cloneBlue.updateMatrixWorld(true);

  const measureBox = (obj: THREE.Object3D) => new THREE.Box3().setFromObject(obj);
  const centerOf = (b: THREE.Box3) => b.getCenter(new THREE.Vector3());
  const sizeOf = (b: THREE.Box3) => b.getSize(new THREE.Vector3());

  // Glowing visor eyes sit forward (+Z) relative to back armor plate
  const eyePos = new THREE.Vector3();
  const backPos = new THREE.Vector3();
  cloneBlue.getObjectByName('PekkaEye_L')!.getWorldPosition(eyePos);
  cloneBlue.getObjectByName('PekkaBackPlate')!.getWorldPosition(backPos);
  assert.ok(eyePos.z > backPos.z, 'Luminous visor eyes must face forward (+Z)');

  // Two large open V-silhouette horns protrude symmetrically above/outside helmet & read clearly from rear overhead camera
  const hornLBox = measureBox(cloneBlue.getObjectByName('Pekka_Horn_L')!);
  const hornRBox = measureBox(cloneBlue.getObjectByName('Pekka_Horn_R')!);
  const helmBox = measureBox(cloneBlue.getObjectByName('PekkaHelmMainShell')!);
  assert.ok(hornLBox.max.y > helmBox.max.y, 'Horns must rise prominently above helmet shell');
  assert.ok(hornLBox.max.x > helmBox.max.x + 0.35 && hornRBox.min.x < helmBox.min.x - 0.35, 'Twin V-horns must flare far outward on both sides');

  const hornTipL = new THREE.Vector3();
  const hornTipR = new THREE.Vector3();
  cloneBlue.getObjectByName('PekkaHornTip_L')!.getWorldPosition(hornTipL);
  cloneBlue.getObjectByName('PekkaHornTip_R')!.getWorldPosition(hornTipR);
  assert.ok(hornTipL.x > hornLBox.min.x + 0.55 && hornTipR.x < hornRBox.max.x - 0.55, 'Horn tips must flare outward into an open V');

  const rearViewCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
  rearViewCam.position.set(0, 12 * Math.sin((48 * Math.PI) / 180), -12 * Math.cos((48 * Math.PI) / 180));
  rearViewCam.lookAt(0, 1.4, 0);
  rearViewCam.updateMatrixWorld(true);
  const projL = hornTipL.clone().project(rearViewCam);
  const projR = hornTipR.clone().project(rearViewCam);
  assert.ok(Math.abs(projL.x - projR.x) > 0.25, 'V-horns must project wide and legible from rear 48° battlefield camera');

  // Verify strict L/R symmetry of horns, eyes, giant pauldrons, back scapulae, elbow guards & boots
  const symmetricPairs: Array<[string, string, number]> = [
    ['Pekka_Horn_L', 'Pekka_Horn_R', 0.03],
    ['PekkaEye_L', 'PekkaEye_R', 0.03],
    ['Pekka_Shoulder_L', 'Pekka_Shoulder_R', 0.03],
    ['PekkaBackScapula_L', 'PekkaBackScapula_R', 0.03],
    ['PekkaKneeGuard_L', 'PekkaKneeGuard_R', 0.04],
    ['Pekka_Boot_L', 'Pekka_Boot_R', 0.03]
  ];
  for (const [lName, rName, tol] of symmetricPairs) {
    const lBox = measureBox(cloneBlue.getObjectByName(lName)!);
    const rBox = measureBox(cloneBlue.getObjectByName(rName)!);
    const lC = centerOf(lBox);
    const rC = centerOf(rBox);
    const lS = sizeOf(lBox);
    const rS = sizeOf(rBox);
    assert.ok(Math.abs(lC.y - rC.y) <= tol, `${lName}/${rName} Y centers must match (${lC.y.toFixed(3)} vs ${rC.y.toFixed(3)})`);
    assert.ok(Math.abs(lC.x + rC.x) <= tol + 0.04, `${lName}/${rName} X centers must mirror (${lC.x.toFixed(3)} vs ${rC.x.toFixed(3)})`);
    assert.ok(
      Math.abs(lS.x - rS.x) <= tol && Math.abs(lS.y - rS.y) <= tol,
      `${lName}/${rName} dimensions must match`
    );
  }

  // Elbow guards sit behind (-Z) the torso/arms on both sides
  const elbL = centerOf(measureBox(cloneBlue.getObjectByName('PekkaElbowGuard_L')!));
  const elbR = centerOf(measureBox(cloneBlue.getObjectByName('PekkaElbowGuard_R')!));
  assert.ok(elbL.z < -0.05 && elbR.z < -0.05, 'Both elbow guards must point backward (-Z)');

  // Greatsword stays cleanly clear of floor & body
  const swordBox = measureBox(cloneBlue.getObjectByName('Pekka_Greatsword')!);
  assert.ok(swordBox.min.y > 0.15, `Greatsword must not touch or clip floor (minY=${swordBox.min.y.toFixed(3)})`);

  // Visual container proportions: PEKKA_VISUAL_SCALE = (1.55, 1.32, 1.50) -> wider & bulkier than tall
  assert.deepEqual(PEKKA_VISUAL_SCALE, { x: 1.55, y: 1.32, z: 1.5 });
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
  const baseNormScale = (0.38 / guardRawSize.y) * 1.22;
  const scaledWorldWidth = visSize.x * baseNormScale * PEKKA_VISUAL_SCALE.x;
  const scaledWorldHeight = visSize.y * baseNormScale * PEKKA_VISUAL_SCALE.y;
  const scaledWorldDepth = visSize.z * baseNormScale * PEKKA_VISUAL_SCALE.z;

  assert.ok(
    scaledWorldWidth > scaledWorldHeight && scaledWorldWidth >= 0.54,
    `Expected wide squat tank silhouette (width=${scaledWorldWidth.toFixed(3)} > height=${scaledWorldHeight.toFixed(3)})`
  );
  assert.ok(
    scaledWorldHeight >= 0.44 && scaledWorldHeight <= 0.54 && scaledWorldDepth >= 0.48,
    `Expected heavy compact world height ~0.48 (got H=${scaledWorldHeight.toFixed(3)}, D=${scaledWorldDepth.toFixed(3)})`
  );
  assert.ok(visBox.min.y >= -0.02 && visBox.min.y <= 0.03, `Boots must sit flush at floor (minY=${visBox.min.y.toFixed(3)})`);

  // Verify dynamic HP bar clearance stays +0.45 above highest projected horn tip
  assert.equal(PEKKA_HP_BAR_CLEARANCE, 0.45);
  const arenaW = 360;
  const sampleHornPx = 30;
  const hpY = computePekkaHpBarY(sampleHornPx, arenaW, 0);
  const expectedGapPx = 0.45 * (arenaW * 0.155);
  assert.ok(Math.abs(hpY - -(sampleHornPx + expectedGapPx)) < 1e-6);

  // Team colors via WorldStyle: ONLY horns, horn base glow, visor glow & eyes reflect team color;
  // Clash Royale steel-blue armor (#1b365d/#2f5a96/#9bb0ca/#8b5cf6) and #d8e2ef blade stay invariant
  const cloneRed = SkeletonUtils.clone(warriorTemplate);
  const equipRed = attachPekkaEquipment(cloneRed, 'red', { castShadow: false });
  const getMeshMat = (root: THREE.Object3D, name: string) =>
    (root.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;

  assert.equal(getMeshMat(cloneBlue, 'PekkaHornBlade_L').color.getHex(), 0x22b8ff);
  assert.equal(getMeshMat(cloneBlue, 'PekkaHornGlowBase_L').emissive.getHex(), 0x38bdf8);
  assert.equal(getMeshMat(cloneBlue, 'PekkaHelmVisorGlow').emissive.getHex(), 0x38bdf8);
  assert.equal(getMeshMat(cloneBlue, 'PekkaEye_L').color.getHex(), 0x38bdf8);
  assert.equal(getMeshMat(cloneBlue, 'PekkaEye_L').emissive.getHex(), 0x38bdf8);
  assert.equal(getMeshMat(cloneBlue, 'PekkaEye_L').emissiveIntensity, 0.85);
  assert.equal(getMeshMat(cloneRed, 'PekkaHornBlade_L').color.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneRed, 'PekkaHornGlowBase_L').emissive.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneRed, 'PekkaHelmVisorGlow').emissive.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneRed, 'PekkaEye_L').color.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneRed, 'PekkaEye_L').emissive.getHex(), 0xef4444);

  // Armor & greatsword stay identical across teams with Clash Royale steel-blue & silver palette
  assert.equal(getMeshMat(cloneBlue, 'PekkaCuirassShell').color.getHex(), 0x1b365d);
  assert.equal(getMeshMat(cloneRed, 'PekkaCuirassShell').color.getHex(), 0x1b365d);
  assert.equal(getMeshMat(cloneBlue, 'PekkaChestPlate_L').color.getHex(), 0x2f5a96);
  assert.equal(getMeshMat(cloneBlue, 'PekkaChestCrest').color.getHex(), 0x9bb0ca);
  assert.equal(getMeshMat(cloneBlue, 'PekkaChestCenterStud').color.getHex(), 0x8b5cf6);
  assert.equal(getMeshMat(cloneBlue, 'PekkaSwordBladeBody').color.getHex(), 0xd8e2ef);
  assert.equal(getMeshMat(cloneRed, 'PekkaSwordBladeBody').color.getHex(), 0xd8e2ef);

  // Dynamic applyWorldStyle team switch updates ONLY horns, horn glow, visor glow + glowing eyes
  const cloneSwitch = SkeletonUtils.clone(warriorTemplate);
  const equipSwitch = attachPekkaEquipment(cloneSwitch, 'blue', { castShadow: false });
  applyWorldStyle(cloneSwitch, 'red');
  assert.equal(getMeshMat(cloneSwitch, 'PekkaHornBlade_R').color.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaHornTip_R').color.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaHornGlowBase_R').emissive.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaHelmVisorGlow').emissive.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaEye_R').emissive.getHex(), 0xef4444);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaCuirassShell').color.getHex(), 0x1b365d);
  assert.equal(getMeshMat(cloneSwitch, 'PekkaSwordBladeBody').color.getHex(), 0xd8e2ef);
  assert.equal(getMeshMat(cloneBlue, 'PekkaHornBlade_L').color.getHex(), 0x22b8ff);
  for (const m of equipSwitch.materials) m.dispose();
  for (const g of equipSwitch.geometries) g.dispose();

  // Verify multi-frame Walking_A + pekkaBaseQuats restore/snapshot pattern prevents rotation drift
  idleMixer.stopAllAction();
  const mixer = new THREE.AnimationMixer(cloneBlue);
  const walkClip = movClips.animations.find((c) => c.name === 'Walking_A');
  assert.ok(walkClip, 'Expected KayKit Walking_A clip');
  cloneBlue.updateMatrixWorld(true);
  const swordTip0 = new THREE.Vector3();
  const footPos0 = new THREE.Vector3();
  equipBlue.fxHandles.swordTipAnchor.getWorldPosition(swordTip0);
  equipBlue.fxHandles.legBones.footL!.getWorldPosition(footPos0);

  const act = mixer.clipAction(walkClip!);
  act.reset().play();
  const baseQuats = new Map<THREE.Bone, THREE.Quaternion>();
  cloneBlue.traverse((o) => {
    if ((o as THREE.Bone).isBone) baseQuats.set(o as THREE.Bone, o.quaternion.clone());
  });
  const tmpEuler = new THREE.Euler();
  const headScale = new THREE.Vector3();
  for (let f = 0; f < 90; f++) {
    for (const [b, q] of baseQuats) b.quaternion.copy(q);
    mixer.update(1 / 60);
    for (const [b, q] of baseQuats) q.copy(b.quaternion);
    const wp = computePekkaWalkPose((act.time / walkClip!.duration) * Math.PI * 2, true);
    equipBlue.pekkaArms.head!.rotateY(wp.headYaw);
    equipBlue.fxHandles.legBones.hips!.rotateY(wp.hipsYawY);
    cloneBlue.updateMatrixWorld(true);
    equipBlue.pekkaArms.head!.getWorldScale(headScale);
    assert.ok(
      Math.abs(headScale.x - 1) < 0.01 &&
        Math.abs(headScale.y - 1) < 0.01 &&
        Math.abs(headScale.z - 1) < 0.01,
      `Head bone world scale must remain 1,1,1 (got ${headScale.toArray().join(',')})`
    );
    tmpEuler.setFromQuaternion(equipBlue.pekkaArms.head!.quaternion, 'YXZ');
    assert.ok(Math.abs(tmpEuler.y) < 0.06, `Head yaw must not drift across walk frames (got ${tmpEuler.y.toFixed(3)})`);
    tmpEuler.setFromQuaternion(equipBlue.fxHandles.legBones.hips!.quaternion, 'YXZ');
    assert.ok(Math.abs(tmpEuler.y) < 0.08, `Hips yaw must not drift across walk frames (got ${tmpEuler.y.toFixed(3)})`);
  }

  act.time = 0;
  mixer.update(0.32);
  cloneBlue.updateMatrixWorld(true);
  const swordTip1 = new THREE.Vector3();
  const footPos1 = new THREE.Vector3();
  equipBlue.fxHandles.swordTipAnchor.getWorldPosition(swordTip1);
  equipBlue.fxHandles.legBones.footL!.getWorldPosition(footPos1);
  assert.ok(swordTip0.distanceTo(swordTip1) > 0.01, 'Colossal greatsword must animate cleanly with handSlotR');
  assert.ok(footPos0.distanceTo(footPos1) > 0.01, 'P.E.K.K.A legs must animate cleanly with Walking_A');
  act.stop();

  // Verify full 5-phase frontal vertical greatsword cleave in 3D bone hierarchy
  act.stop();
  const atkMixer = new THREE.AnimationMixer(cloneBlue);
  atkMixer.clipAction(idleClip!).reset().play();
  atkMixer.update(0.1);
  const atkBaseQuats = new Map<THREE.Bone, THREE.Quaternion>();
  cloneBlue.traverse((o) => {
    if ((o as THREE.Bone).isBone) atkBaseQuats.set(o as THREE.Bone, o.quaternion.clone());
  });
  const _qt = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _qz = new THREE.Quaternion();
  const rotateBoneInClone = (bone: THREE.Bone | null, rx: number, ry: number, rz: number) => {
    if (!bone) return;
    if (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4) return;
    const cloneQ = new THREE.Quaternion();
    const chain: THREE.Quaternion[] = [];
    let cur: THREE.Object3D | null = bone;
    while (cur && cur !== cloneBlue) { chain.push(cur.quaternion); cur = cur.parent; }
    for (let i = chain.length - 1; i >= 0; i--) cloneQ.multiply(chain[i]);
    const relQ = cloneQ.invert();
    _qt.identity();
    if (Math.abs(ry) > 1e-4) _qt.multiply(_qy.setFromAxisAngle(new THREE.Vector3(0, 1, 0).applyQuaternion(relQ).normalize(), ry));
    if (Math.abs(rx) > 1e-4) _qt.multiply(_qx.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(relQ).normalize(), rx));
    if (Math.abs(rz) > 1e-4) _qt.multiply(_qz.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(relQ).normalize(), rz));
    bone.quaternion.multiply(_qt);
    bone.updateMatrixWorld(true);
  };

  const atkContainer = new THREE.Group();
  atkContainer.scale.set(PEKKA_VISUAL_SCALE.x, PEKKA_VISUAL_SCALE.y, PEKKA_VISUAL_SCALE.z);
  atkContainer.add(cloneBlue);
  const pa = equipBlue.pekkaArms;
  const lb = equipBlue.fxHandles.legBones;
  const applyAtk = (p: number) => {
    for (const [b, q] of atkBaseQuats) b.quaternion.copy(q);
    const pp = computePekkaAttackPose(p);
    atkContainer.position.set(0, pp.rigBobY, pp.rigLungeZ);
    atkContainer.rotation.set(pp.rigPitchX, pp.rigYawY, pp.rigRollZ);
    cloneBlue.updateMatrixWorld(true);
    rotateBoneInClone(lb.hips, pp.hipsPitch, pp.hipsYaw, 0);
    rotateBoneInClone(lb.upperLegL, pp.upperLegFlex, 0, 0.085);
    rotateBoneInClone(lb.lowerLegL, pp.lowerLegFlex, 0, 0);
    rotateBoneInClone(lb.upperLegR, pp.upperLegFlex, 0, -0.085);
    rotateBoneInClone(lb.lowerLegR, pp.lowerLegFlex, 0, 0);
    rotateBoneInClone(pa.chest, pp.chestPitch, pp.chestYaw, pp.chestRoll);
    rotateBoneInClone(pa.head, pp.headPitch, pp.headYaw, 0);
    rotateBoneInClone(pa.upperArmR, pp.armRX, pp.armRY, pp.armRZ);
    rotateBoneInClone(pa.lowerArmR, pp.forearmRX, 0, 0);
    rotateBoneInClone(pa.wristR, pp.wristRX, pp.wristRY, pp.wristRZ);
    rotateBoneInClone(pa.upperArmL, pp.armLX, pp.armLY, pp.armLZ);
    rotateBoneInClone(pa.lowerArmL, pp.forearmLX, 0, 0);
    atkContainer.updateMatrixWorld(true);
  };

  applyAtk(0.32);
  const prepTip = new THREE.Vector3();
  equipBlue.fxHandles.swordTipAnchor.getWorldPosition(prepTip);
  assert.ok(prepTip.y > 2.6, `Prep hoist must lift blade high overhead (got y=${prepTip.y.toFixed(2)})`);

  for (let s = 0; s <= 20; s++) {
    const p = s / 20;
    applyAtk(p);
    const swB = measureBox(equipBlue.fxHandles.swordGroup);
    assert.ok(swB.min.y > 0.15, `Greatsword must never plunge underground at p=${p.toFixed(2)} (minY=${swB.min.y.toFixed(2)})`);
  }

  applyAtk(0.519);
  const hitHilt = new THREE.Vector3();
  const hitTip = new THREE.Vector3();
  equipBlue.fxHandles.swordGroup.getWorldPosition(hitHilt);
  equipBlue.fxHandles.swordTipAnchor.getWorldPosition(hitTip);
  assert.ok(hitHilt.z > 0.35 && hitTip.z > hitHilt.z + 1.0, `Impact cleave must thrust straight forward (+Z): hiltZ=${hitHilt.z.toFixed(2)}, tipZ=${hitTip.z.toFixed(2)}`);
  assert.ok(Math.abs(hitTip.x) < 0.35, `Impact tip must align cleanly on target centerline (tipX=${hitTip.x.toFixed(2)})`);

  for (const equip of [equipBlue, equipRed]) {
    for (const m of equip.materials) m.dispose();
    for (const g of equip.geometries) g.dispose();
  }
});

test('P.E.K.K.A walk, heavy single-target greatsword cleave, and death collapse poses are smooth and finite', () => {
  const brace = computePekkaAttackPose(0.10);
  const wind = computePekkaAttackPose(0.32);
  const impact = computePekkaAttackPose(0.519);
  const follow = computePekkaAttackPose(0.60);
  const recover = computePekkaAttackPose(1.0);

  assert.ok(brace.lowerLegFlex > 0.03 && brace.chestYaw < 0, 'Brace bends knees and coils shoulders');
  assert.ok(wind.armRX < -1.35 && wind.chestYaw < -0.05, 'High greatsword hoist before crushing cleave');
  assert.ok(impact.armRX < -0.35 && impact.wristRX > 0.9 && impact.chestPitch > 0.15 && impact.eyeBoost > 0.35, 'Crushing frontal vertical cleave & eye flare at p~0.52');
  assert.ok(follow.rigLungeZ > 0.06, 'Follow-through sustains heavy forward momentum');
  assert.ok(Math.abs(recover.chestYaw) < 1e-5 && recover.lowerLegFlex < 1e-5, 'Clean recovery to neutral stance');

  const walkIdle = computePekkaWalkPose(0.4, false);
  const walkA = computePekkaWalkPose(Math.PI * 0.5, true);
  const walkB = computePekkaWalkPose(Math.PI * 1.5, true);
  assert.equal(walkIdle.hipsRollZ, 0);
  assert.ok(Math.abs(walkA.hipsRollZ) <= 0.03 && Math.abs(walkA.chestRoll) <= 0.03, 'Walk stays weighty without jelly roll');
  assert.ok(walkA.armRZ < -0.20 && walkA.armLZ > 0.20, 'Greatsword arm stays cleared outward from armored thigh');
  assert.ok(walkA.hipsRollZ * walkB.hipsRollZ < 0, 'Walk alternates subtle hip weight shift');

  const deathStart = computePekkaDeathPose(0);
  const deathEnd = computePekkaDeathPose(1);
  assert.equal(deathStart.hipsDropY, 0);
  assert.equal(deathStart.eyeFade, 1);
  assert.ok(deathEnd.hipsDropY < -0.4 && deathEnd.lowerLegLPitch > 1.0, 'Armored knees buckle & torso drops on death');
  assert.ok(deathEnd.swordDropY < -0.1 && deathEnd.eyeFade === 0, 'Greatsword drops and glowing eyes dim on death');

  for (const pose of [brace, wind, impact, follow, recover, walkIdle, walkA, walkB, deathStart, deathEnd]) {
    for (const v of Object.values(pose)) {
      assert.ok(Number.isFinite(v), 'All P.E.K.K.A pose outputs must be finite');
    }
  }
});

test('P.E.K.K.A registers independent melee approach distance and grounded contact shadow without touching Guardián or Valquiria', () => {
  assert.equal(MELEE_VISUAL_APPROACH_DIST.pekka, 10.5);
  assert.equal(MELEE_VISUAL_APPROACH_DIST.skeleton_guard, 8.5);
  assert.equal(MELEE_VISUAL_APPROACH_DIST.valkyrie, 8.5);

  const pekkaShadow = computeContactShadowScale(60, 'pekka', false);
  const guardShadow = computeContactShadowScale(60, 'skeleton_warrior', false);
  assert.ok(pekkaShadow > guardShadow, 'P.E.K.K.A contact shadow must be broader than Guardián');
});
