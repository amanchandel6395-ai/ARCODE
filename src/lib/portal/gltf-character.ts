import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CharacterController } from '@/lib/portal/character-rig';
import type { LipSyncFrame } from '@/lib/portal/lip-sync';
import type { CharacterAnimState } from '@/lib/portal-types';

export async function loadGltfCharacter(
  url: string,
  targetHeightMeters = 1.72,
  onProgress?: (pct: number) => void
): Promise<CharacterController> {
  const loader = new GLTFLoader();

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);

  const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
    loader.load(
      url,
      resolve,
      (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      },
      reject
    );
  });

  const root = new THREE.Group();
  root.name = 'LoadedGltfCharacter';
  const scene = gltf.scene;
  root.add(scene);

  // Normalize character height so feet sit at y = 0 and top sits at targetHeightMeters
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = size.y > 0.01 ? size.y : 1.72;
  const scale = targetHeightMeters / rawHeight;
  scene.scale.setScalar(scale);
  scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  const materials: THREE.Material[] = [];
  const morphMeshes: THREE.Mesh[] = [];

  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      if (Array.isArray(m.material)) {
        materials.push(...m.material);
      } else if (m.material) {
        materials.push(m.material);
      }
      if (m.morphTargetDictionary && m.morphTargetInfluences) {
        morphMeshes.push(m);
      }
    }
  });

  const mixer = new THREE.AnimationMixer(scene);
  const actions: Record<string, THREE.AnimationAction> = {};

  gltf.animations.forEach((clip) => {
    const key = clip.name.toLowerCase();
    actions[key] = mixer.clipAction(clip);
  });

  const findAction = (keywords: string[]): THREE.AnimationAction | undefined => {
    for (const kw of keywords) {
      const found = Object.entries(actions).find(([name]) => name.includes(kw));
      if (found) return found[1];
    }
    return Object.values(actions)[0];
  };

  let currentAction: THREE.AnimationAction | undefined = findAction(['idle', 'stand', 'breath']);
  currentAction?.play();

  const playClip = (name: string, fadeSec = 0.3) => {
    const next = actions[name.toLowerCase()] || findAction([name.toLowerCase()]);
    if (!next || next === currentAction) return;
    next.reset().fadeIn(fadeSec).play();
    currentAction?.fadeOut(fadeSec);
    currentAction = next;
  };

  let blinkClock = 0;

  const update = (dt: number, state: CharacterAnimState, lip: LipSyncFrame) => {
    mixer.update(dt);

    if (state === 'EMERGENCE' || state === 'WALK_OUT') {
      const walk = findAction(['walk', 'run', 'step']);
      if (walk && walk !== currentAction) {
        walk.reset().fadeIn(0.25).play();
        currentAction?.fadeOut(0.25);
        currentAction = walk;
      }
    } else if (state === 'SPEAKING') {
      const talk = findAction(['talk', 'speak', 'gesture', 'idle']);
      if (talk && talk !== currentAction) {
        talk.reset().fadeIn(0.25).play();
        currentAction?.fadeOut(0.25);
        currentAction = talk;
      }
    } else {
      const idle = findAction(['idle', 'stand', 'breath']);
      if (idle && idle !== currentAction) {
        idle.reset().fadeIn(0.3).play();
        currentAction?.fadeOut(0.3);
        currentAction = idle;
      }
    }

    // Drive facial morph targets for lip-sync & blinking if the GLB has ARKit/ReadyPlayerMe/Oculus visemes
    blinkClock += dt;
    const cycle = blinkClock % 3.4;
    const blinkVal = cycle > 3.22 ? Math.sin(((cycle - 3.22) / 0.18) * Math.PI) : 0;

    for (const mesh of morphMeshes) {
      const dict = mesh.morphTargetDictionary!;
      const inf = mesh.morphTargetInfluences!;

      const setMorph = (names: string[], val: number) => {
        for (const n of names) {
          const idx = dict[n];
          if (idx !== undefined) inf[idx] = val;
        }
      };

      setMorph(['jawOpen', 'mouthOpen', 'viseme_aa', 'A', 'aa'], lip.jawOpen);
      setMorph(['mouthSmile', 'mouthStretchLeft', 'viseme_E', 'ee'], lip.mouthWidth * 0.6);
      setMorph(['mouthFunnel', 'mouthPucker', 'viseme_O', 'oh'], lip.mouthRound * 0.7);
      setMorph(['eyeBlinkLeft', 'eyeBlink_L', 'blink_L'], blinkVal);
      setMorph(['eyeBlinkRight', 'eyeBlink_R', 'blink_R'], blinkVal);
    }
  };

  const dispose = () => {
    mixer.stopAllAction();
    dracoLoader.dispose();
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    materials.forEach((m) => m.dispose());
  };

  return { root, mixer, actions, materials, update, playClip, dispose };
}
