import * as THREE from 'three';

export interface MindCompileResult {
  mindTargetDataUrl: string;
  byteLength: number;
}

const MINDAR_IMAGE_CDN = 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load poster image for MindAR target compilation'));
    img.src = src;
  });
}

/**
 * Compiles any poster image (PNG/JPG/SVG) into a real MindAR `.mind` binary target
 * directly inside the browser using the official open-source `mind-ar` compiler.
 */
export async function compileMindTargetFromImageUrl(
  imageUrl: string,
  onProgress?: (pct: number) => void
): Promise<MindCompileResult> {
  const img = await loadImageElement(imageUrl);

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.width || 800, img.height || 800));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(256, Math.round((img.width || 800) * scale));
  canvas.height = Math.max(256, Math.round((img.height || 1000) * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for target compilation');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const rasterImg = await loadImageElement(canvas.toDataURL('image/png'));

  const mod = await import(/* webpackIgnore: true */ MINDAR_IMAGE_CDN);
  const Compiler = mod.Compiler || mod.default?.Compiler;
  if (!Compiler) {
    throw new Error('MindAR Compiler module failed to load');
  }

  const compiler = new Compiler();
  await compiler.compileImageTargets([rasterImg], (progress: number) => {
    if (onProgress) onProgress(Math.round(progress));
  });

  const buffer: Uint8Array = await compiler.exportData();
  const blob = new Blob([new Uint8Array(buffer)], { type: 'application/octet-stream' });

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode compiled .mind buffer'));
    reader.readAsDataURL(blob);
  });

  return { mindTargetDataUrl: dataUrl, byteLength: buffer.byteLength };
}

export interface FreeMovePose {
  /** Normalized screen X in [-1..1] (0 = center) */
  x: number;
  /** Normalized screen Y in [-1..1] (-0.45 = standing near bottom floor) */
  y: number;
  /** Depth ratio / reserved (always placed safely beyond MindAR camera.near) */
  z: number;
  scale: number;
  rotY: number;
}

export interface CustomMindARSession {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  anchorGroup: THREE.Group;
  isTargetVisible: () => boolean;
  setHoldLastPose: (hold: boolean) => void;
  captureAnchoredPose: (anchorObj: THREE.Object3D, fallback: FreeMovePose) => FreeMovePose;
  detachToFreeMove: (portalRoot: THREE.Object3D, pose: FreeMovePose) => void;
  updateFreeMovePose: (pose: FreeMovePose) => void;
  reattachToPoster: (portalRoot: THREE.Object3D) => void;
  start: () => Promise<void>;
  stop: () => void;
}

/**
 * Direct Three.js + MindAR Controller driver using `mindar-image.prod.js`.
 * Supports poster-anchored emergence AND optional user-triggered Free-Move placement
 * in view-normalized frustum coordinates safely past MindAR's camera.near plane.
 */
export async function createMindARSession(options: {
  container: HTMLElement;
  imageTargetSrc: string;
  dpr: number;
  antialias: boolean;
  posterWidthM: number;
  referenceHeightM?: number;
  onTargetFound: () => void;
  onTargetLost: () => void;
  onRenderFrame: (dt: number) => void;
}): Promise<CustomMindARSession> {
  const {
    container,
    imageTargetSrc,
    dpr,
    antialias,
    posterWidthM,
    referenceHeightM = 1.72,
    onTargetFound,
    onTargetLost,
    onRenderFrame,
  } = options;

  const mod = await import(/* webpackIgnore: true */ MINDAR_IMAGE_CDN);
  const Controller = mod.Controller || mod.default?.Controller;
  if (!Controller) {
    throw new Error('MindAR Controller module failed to load');
  }

  container.innerHTML = '';
  container.style.position = 'relative';
  container.style.overflow = 'hidden';

  const video = document.createElement('video');
  video.setAttribute('autoplay', '');
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.playsInline = true;
  video.style.position = 'absolute';
  video.style.maxWidth = 'none';
  video.style.maxHeight = 'none';
  container.appendChild(video);

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  });
  video.srcObject = stream;

  await new Promise<void>((resolve) => {
    if (video.readyState >= 1) resolve();
    else video.onloadedmetadata = () => resolve();
  });
  await video.play();

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  video.setAttribute('width', String(vw));
  video.setAttribute('height', String(vh));

  const renderer = new THREE.WebGLRenderer({
    antialias,
    alpha: true,
    stencil: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.localClippingEnabled = true;
  renderer.domElement.style.position = 'absolute';
  renderer.domElement.style.left = '0';
  renderer.domElement.style.top = '0';
  renderer.domElement.style.maxWidth = 'none';
  renderer.domElement.style.maxHeight = 'none';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();

  // Outer tracked anchor (normalized poster width = 1.0)
  const trackedRoot = new THREE.Group();
  trackedRoot.matrixAutoUpdate = false;
  trackedRoot.visible = false;
  scene.add(trackedRoot);

  const anchorGroup = new THREE.Group();
  anchorGroup.scale.setScalar(1 / Math.max(0.1, posterWidthM));
  trackedRoot.add(anchorGroup);

  // Camera-space group used ONLY when the user manually activates Free-Move / Drags character
  const freeMoveGroup = new THREE.Group();
  freeMoveGroup.visible = false;
  scene.add(freeMoveGroup);

  let isTracking = false;
  let isDetached = false;
  let holdLastPose = false;
  let hasLockedPose = false;
  let lastFoundAt = 0;
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let postMatrix = new THREE.Matrix4();
  let lastFreePose: FreeMovePose = { x: 0, y: -0.45, z: 0, scale: 1.0, rotY: 0 };

  const targetPos = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();
  const targetScale = new THREE.Vector3(1, 1, 1);
  const smoothPos = new THREE.Vector3();
  const smoothQuat = new THREE.Quaternion();
  const smoothScale = new THREE.Vector3(1, 1, 1);
  const rawMat = new THREE.Matrix4();

  const controller = new Controller({
    inputWidth: vw,
    inputHeight: vh,
    maxTrack: 1,
    onUpdate: (data: { type: string; targetIndex?: number; worldMatrix?: number[] | null }) => {
      if (data.type === 'updateMatrix' && data.targetIndex === 0) {
        if (data.worldMatrix) {
          if (lostTimer) {
            clearTimeout(lostTimer);
            lostTimer = null;
          }
          lastFoundAt = performance.now();
          rawMat.fromArray(data.worldMatrix);
          rawMat.multiply(postMatrix);
          rawMat.decompose(targetPos, targetQuat, targetScale);
          if (!hasLockedPose) {
            smoothPos.copy(targetPos);
            smoothQuat.copy(targetQuat);
            smoothScale.copy(targetScale);
            hasLockedPose = true;
          } else {
            // Smooth mobile hand jitter while preserving strict poster direction & plane alignment
            smoothPos.lerp(targetPos, 0.42);
            smoothQuat.slerp(targetQuat, 0.42);
            smoothScale.lerp(targetScale, 0.42);
          }
          trackedRoot.matrix.compose(smoothPos, smoothQuat, smoothScale);
          trackedRoot.updateMatrixWorld(true);
          if (!isTracking) {
            isTracking = true;
            if (!isDetached) trackedRoot.visible = true;
            onTargetFound();
          }
        } else if (isTracking && !lostTimer) {
          // Hold poster pose across transient hand-shake / glare drops (900ms grace)
          const elapsedSinceHit = performance.now() - lastFoundAt;
          const delay = Math.max(150, 900 - elapsedSinceHit);
          lostTimer = setTimeout(() => {
            lostTimer = null;
            if (performance.now() - lastFoundAt < 750) return;
            isTracking = false;
            if (!isDetached && !holdLastPose) {
              trackedRoot.visible = false;
            }
            onTargetLost();
          }, delay);
        }
      }
    },
  });

  const { dimensions } = await controller.addImageTargets(imageTargetSrc);
  if (dimensions?.[0]) {
    const [mw, mh] = dimensions[0];
    postMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(mw / 2, mh / 2, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(mw, mw, mw)
    );
  }

  const computeFrustumAtZ = (zDist: number) => {
    const halfFovRad = THREE.MathUtils.degToRad((camera.fov || 45) * 0.5);
    const frustumH = 2 * zDist * Math.tan(halfFovRad);
    const frustumW = frustumH * (camera.aspect || 0.75);
    return { frustumW, frustumH };
  };

  const updateFreeMovePose = (pose: FreeMovePose) => {
    lastFreePose = pose;
    const zDist = Math.max((camera.near || 10) * 40, 800);
    const { frustumW, frustumH } = computeFrustumAtZ(zDist);
    const unitScale = ((frustumH * 0.54) / Math.max(0.6, referenceHeightM)) * pose.scale;
    freeMoveGroup.position.set(
      pose.x * frustumW * 0.5,
      pose.y * frustumH * 0.5,
      -zDist
    );
    freeMoveGroup.rotation.set(0, pose.rotY, 0);
    freeMoveGroup.scale.setScalar(unitScale);
    freeMoveGroup.updateMatrixWorld(true);
  };

  const resize = () => {
    const cw = container.clientWidth || vw;
    const ch = container.clientHeight || vh;
    const videoRatio = vw / vh;
    const containerRatio = cw / ch;

    const dispH = videoRatio > containerRatio ? ch : cw / videoRatio;
    const dispW = videoRatio > containerRatio ? dispH * videoRatio : cw;

    video.style.width = `${dispW}px`;
    video.style.height = `${dispH}px`;
    video.style.top = `${-(dispH - ch) / 2}px`;
    video.style.left = `${-(dispW - cw) / 2}px`;

    const proj = controller.getProjectionMatrix();
    const scaleRatio = ch / dispH;
    camera.fov = (2 * Math.atan((1 / proj[5]) * scaleRatio) * 180) / Math.PI;
    camera.near = Math.max(0.1, proj[14] / (proj[10] - 1));
    camera.far = Math.max(10000, Math.abs(proj[14] / (proj[10] + 1)));
    camera.aspect = containerRatio;
    camera.updateProjectionMatrix();

    renderer.setSize(cw, ch);
    if (isDetached) {
      updateFreeMovePose(lastFreePose);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(container);

  const tmpBase = new THREE.Vector3();
  const tmpHead = new THREE.Vector3();

  const isTargetVisible = () => isTracking;

  const captureAnchoredPose = (anchorObj: THREE.Object3D, fallback: FreeMovePose): FreeMovePose => {
    if (trackedRoot.matrix.determinant() === 0) return fallback;
    trackedRoot.updateMatrixWorld(true);
    anchorObj.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);

    tmpBase.set(0, 0, 0).applyMatrix4(anchorObj.matrixWorld);
    tmpHead.set(0, referenceHeightM, 0).applyMatrix4(anchorObj.matrixWorld);
    tmpBase.project(camera);
    tmpHead.project(camera);

    if (
      !Number.isFinite(tmpBase.x) ||
      !Number.isFinite(tmpBase.y) ||
      Math.abs(tmpBase.x) > 1.8 ||
      Math.abs(tmpBase.y) > 1.8
    ) {
      return fallback;
    }

    const fracHeight = Math.abs(tmpHead.y - tmpBase.y) * 0.5;
    const scaleGuess =
      Number.isFinite(fracHeight) && fracHeight > 0.05
        ? Math.max(0.45, Math.min(2.2, fracHeight / 0.54))
        : fallback.scale;

    return {
      x: Math.max(-0.85, Math.min(0.85, tmpBase.x)),
      y: Math.max(-0.92, Math.min(0.65, tmpBase.y)),
      z: 0,
      scale: scaleGuess,
      rotY: 0,
    };
  };

  const detachToFreeMove = (portalRoot: THREE.Object3D, pose: FreeMovePose) => {
    isDetached = true;
    trackedRoot.visible = false;
    freeMoveGroup.visible = true;
    freeMoveGroup.add(portalRoot);
    updateFreeMovePose(pose);
  };

  const setHoldLastPose = (hold: boolean) => {
    holdLastPose = hold;
    if (hold && !isDetached && hasLockedPose) {
      trackedRoot.visible = true;
    } else if (!hold && !isDetached && !isTracking) {
      trackedRoot.visible = false;
    }
  };

  const reattachToPoster = (portalRoot: THREE.Object3D) => {
    isDetached = false;
    freeMoveGroup.visible = false;
    anchorGroup.add(portalRoot);
    trackedRoot.visible = isTracking || (holdLastPose && hasLockedPose);
  };

  let rafId = 0;
  let last = performance.now();
  let stopped = false;

  const start = async () => {
    controller.dummyRun(video);
    controller.processVideo(video);
    const loop = () => {
      if (stopped) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if ((isTracking || holdLastPose) && !isDetached) {
        trackedRoot.updateMatrixWorld(true);
      }
      onRenderFrame(dt);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  };

  const stop = () => {
    stopped = true;
    if (lostTimer) {
      clearTimeout(lostTimer);
      lostTimer = null;
    }
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    cancelAnimationFrame(rafId);
    try {
      controller.stopProcessVideo();
      controller.dispose();
    } catch {}
    stream.getTracks().forEach((t) => t.stop());
    renderer.dispose();
  };

  return {
    scene,
    camera,
    renderer,
    anchorGroup,
    isTargetVisible,
    setHoldLastPose,
    captureAnchoredPose,
    detachToFreeMove,
    updateFreeMovePose,
    reattachToPoster,
    start,
    stop,
  };
}
