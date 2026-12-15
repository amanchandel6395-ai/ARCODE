import * as THREE from 'three';
import type { LipSyncFrame } from '@/lib/portal/lip-sync';
import type { CharacterAnimState } from '@/lib/portal-types';

export interface CharacterController {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  materials: THREE.Material[];
  update: (dt: number, state: CharacterAnimState, lip: LipSyncFrame, lookTarget?: THREE.Vector3) => void;
  playClip: (name: string, fadeSec?: number) => void;
  setOpacity?: (opacity: number) => void;
  setEffectIntensity?: (intensity: number) => void;
  dispose: () => void;
}

/**
 * Builds a clean, legally reusable articulated 3D humanoid presenter with:
 * - Full skeletal hierarchy (hips, spine, head, jaw, blinking eyelids, arms, legs)
 * - Real Three.js AnimationClip tracks + AnimationMixer blending
 * - Facial lip-sync & natural blinking + breathing
 */
export function buildBuiltinPresenterCharacter(heightMeters = 1.72): CharacterController {
  const root = new THREE.Group();
  root.name = 'BuiltinHumanoidPresenter';

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.55, metalness: 0.05 });
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.15 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35, metalness: 0.25 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.2 });

  const materials: THREE.Material[] = [
    skinMat,
    suitMat,
    shirtMat,
    accentMat,
    eyeWhiteMat,
    pupilMat,
    mouthMat,
    shoeMat,
  ];

  // Hips (origin at y = 0.90m in normalized 1.72m rig)
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, 0.9, 0);
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.18), suitMat);
  hips.add(pelvisMesh);

  // Spine / Torso
  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.46, 16), suitMat);
  torso.position.set(0, 0.23, 0);
  torso.castShadow = true;
  spine.add(torso);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.02), accentMat);
  tie.position.set(0, 0.26, 0.165);
  spine.add(tie);

  const shirtCollar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.02), shirtMat);
  shirtCollar.position.set(0, 0.36, 0.155);
  spine.add(shirtCollar);

  // Head + Face
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.52, 0);
  spine.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 12), skinMat);
  neck.position.set(0, -0.02, 0);
  head.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 24), skinMat);
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.position.set(0, 0.12, 0);
  cranium.castShadow = true;
  head.add(cranium);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.139, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), shoeMat);
  hair.position.set(0, 0.135, -0.01);
  head.add(hair);

  // Eyes + Eyelids
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 12), eyeWhiteMat);
  leftEye.position.set(-0.045, 0.135, 0.112);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.045;
  head.add(leftEye, rightEye);

  const leftPupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), pupilMat);
  leftPupil.position.set(-0.045, 0.135, 0.128);
  const rightPupil = leftPupil.clone();
  rightPupil.position.x = 0.045;
  head.add(leftPupil, rightPupil);

  const leftEyelid = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.045, 0.015), skinMat);
  leftEyelid.position.set(-0.045, 0.145, 0.126);
  leftEyelid.scale.y = 0.1;
  const rightEyelid = leftEyelid.clone();
  rightEyelid.position.x = 0.045;
  head.add(leftEyelid, rightEyelid);

  // Articulated Jaw + Mouth for real viseme lip-sync
  const jaw = new THREE.Group();
  jaw.name = 'Jaw';
  jaw.position.set(0, 0.055, 0.112);
  head.add(jaw);

  const mouthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.022, 0.018), mouthMat);
  jaw.add(mouthMesh);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.name = 'LeftArm';
  leftArm.position.set(-0.22, 0.42, 0);
  spine.add(leftArm);

  const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.28, 12), suitMat);
  lUpper.position.set(0, -0.14, 0);
  leftArm.add(lUpper);

  const leftForearm = new THREE.Group();
  leftForearm.name = 'LeftForearm';
  leftForearm.position.set(0, -0.28, 0);
  leftArm.add(leftForearm);

  const lLower = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.26, 12), suitMat);
  lLower.position.set(0, -0.13, 0);
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), skinMat);
  lHand.position.set(0, -0.28, 0);
  leftForearm.add(lLower, lHand);

  const rightArm = new THREE.Group();
  rightArm.name = 'RightArm';
  rightArm.position.set(0.22, 0.42, 0);
  spine.add(rightArm);

  const rUpper = lUpper.clone();
  rightArm.add(rUpper);
  const rightForearm = new THREE.Group();
  rightForearm.name = 'RightForearm';
  rightForearm.position.set(0, -0.28, 0);
  rightArm.add(rightForearm);
  const rLower = lLower.clone();
  const rHand = lHand.clone();
  rightForearm.add(rLower, rHand);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.name = 'LeftLeg';
  leftLeg.position.set(-0.095, -0.05, 0);
  hips.add(leftLeg);

  const lThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.42, 12), suitMat);
  lThigh.position.set(0, -0.21, 0);
  leftLeg.add(lThigh);

  const leftShin = new THREE.Group();
  leftShin.name = 'LeftShin';
  leftShin.position.set(0, -0.42, 0);
  leftLeg.add(leftShin);

  const lCalf = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.4, 12), suitMat);
  lCalf.position.set(0, -0.2, 0);
  const lFoot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.2), shoeMat);
  lFoot.position.set(0, -0.42, 0.04);
  leftShin.add(lCalf, lFoot);

  const rightLeg = new THREE.Group();
  rightLeg.name = 'RightLeg';
  rightLeg.position.set(0.095, -0.05, 0);
  hips.add(rightLeg);
  rightLeg.add(lThigh.clone());
  const rightShin = new THREE.Group();
  rightShin.name = 'RightShin';
  rightShin.position.set(0, -0.42, 0);
  rightLeg.add(rightShin);
  rightShin.add(lCalf.clone(), lFoot.clone());

  // Scale to requested human height (base rig is ~1.72m)
  const scaleFactor = heightMeters / 1.72;
  root.scale.setScalar(scaleFactor);

  // Real THREE.AnimationClip definitions for Three.js AnimationMixer
  const mixer = new THREE.AnimationMixer(root);

  const walkClip = new THREE.AnimationClip('walk', 1.0, [
    new THREE.NumberKeyframeTrack('LeftLeg.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0, 0.48, 0, -0.48, 0]),
    new THREE.NumberKeyframeTrack('RightLeg.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0, -0.48, 0, 0.48, 0]),
    new THREE.NumberKeyframeTrack('LeftShin.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0.05, 0.05, 0.2, 0.55, 0.05]),
    new THREE.NumberKeyframeTrack('RightShin.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0.2, 0.55, 0.05, 0.05, 0.2]),
    new THREE.NumberKeyframeTrack('LeftArm.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0, -0.35, 0, 0.35, 0]),
    new THREE.NumberKeyframeTrack('RightArm.rotation[x]', [0, 0.25, 0.5, 0.75, 1.0], [0, 0.35, 0, -0.35, 0]),
    new THREE.NumberKeyframeTrack('Hips.position[y]', [0, 0.25, 0.5, 0.75, 1.0], [0.9, 0.93, 0.9, 0.93, 0.9]),
  ]);

  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    new THREE.NumberKeyframeTrack('Spine.rotation[x]', [0, 1.2, 2.4], [0, 0.025, 0]),
    new THREE.NumberKeyframeTrack('LeftArm.rotation[z]', [0, 1.2, 2.4], [-0.08, -0.12, -0.08]),
    new THREE.NumberKeyframeTrack('RightArm.rotation[z]', [0, 1.2, 2.4], [0.08, 0.12, 0.08]),
  ]);

  const greetClip = new THREE.AnimationClip('greet', 1.6, [
    new THREE.NumberKeyframeTrack('RightArm.rotation[x]', [0, 0.4, 1.2, 1.6], [0, -1.6, -1.6, 0]),
    new THREE.NumberKeyframeTrack('RightArm.rotation[z]', [0, 0.4, 1.2, 1.6], [0.08, 0.45, 0.25, 0.08]),
    new THREE.NumberKeyframeTrack('RightForearm.rotation[x]', [0, 0.4, 0.8, 1.2, 1.6], [0, -0.7, -0.4, -0.7, 0]),
  ]);

  const speakClip = new THREE.AnimationClip('speak', 2.0, [
    new THREE.NumberKeyframeTrack('LeftArm.rotation[x]', [0, 0.5, 1.0, 1.5, 2.0], [-0.25, -0.55, -0.3, -0.5, -0.25]),
    new THREE.NumberKeyframeTrack('LeftForearm.rotation[x]', [0, 0.5, 1.0, 1.5, 2.0], [-0.6, -0.95, -0.65, -0.9, -0.6]),
    new THREE.NumberKeyframeTrack('RightArm.rotation[x]', [0, 0.5, 1.0, 1.5, 2.0], [-0.3, -0.6, -0.2, -0.55, -0.3]),
    new THREE.NumberKeyframeTrack('RightForearm.rotation[x]', [0, 0.5, 1.0, 1.5, 2.0], [-0.7, -1.0, -0.6, -0.95, -0.7]),
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 0.6, 1.4, 2.0], [0, 0.08, -0.08, 0]),
  ]);

  const actions: Record<string, THREE.AnimationAction> = {
    idle: mixer.clipAction(idleClip),
    walk: mixer.clipAction(walkClip),
    greet: mixer.clipAction(greetClip),
    speak: mixer.clipAction(speakClip),
  };

  let currentActionName = 'idle';
  actions.idle.play();

  const playClip = (name: string, fadeSec = 0.28) => {
    const next = actions[name];
    if (!next || name === currentActionName) return;
    const prev = actions[currentActionName];
    next.reset().fadeIn(fadeSec).play();
    if (prev) prev.fadeOut(fadeSec);
    currentActionName = name;
  };

  let blinkClock = 0;

  const update = (dt: number, state: CharacterAnimState, lip: LipSyncFrame) => {
    mixer.update(dt);

    // Choose state clip automatically
    if (state === 'EMERGENCE' || state === 'WALK_OUT') {
      playClip('walk', 0.2);
    } else if (state === 'WORLD_ANCHORED') {
      playClip('greet', 0.25);
    } else if (state === 'SPEAKING') {
      playClip('speak', 0.25);
    } else {
      playClip('idle', 0.3);
    }

    // Apply real-time lip-sync to Jaw
    const openScale = 0.35 + lip.jawOpen * 2.4;
    const widthScale = 0.85 + lip.mouthWidth * 0.4 - lip.mouthRound * 0.3;
    mouthMesh.scale.set(widthScale, openScale, 1);
    jaw.position.y = 0.055 - lip.jawOpen * 0.015;

    // Subtle head nod proportional to speech energy
    if (state === 'SPEAKING') {
      head.rotation.x = Math.sin(performance.now() * 0.006) * (0.04 + lip.energy * 0.08);
    }

    // Natural eye blinking every ~3.4s
    blinkClock += dt;
    const cycle = blinkClock % 3.4;
    const blinkAmount = cycle > 3.22 ? Math.sin(((cycle - 3.22) / 0.18) * Math.PI) : 0;
    leftEyelid.scale.y = 0.08 + blinkAmount * 0.95;
    rightEyelid.scale.y = 0.08 + blinkAmount * 0.95;
  };

  const dispose = () => {
    mixer.stopAllAction();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
      }
    });
    materials.forEach((m) => m.dispose());
  };

  return { root, mixer, actions, materials, update, playClip, dispose };
}
