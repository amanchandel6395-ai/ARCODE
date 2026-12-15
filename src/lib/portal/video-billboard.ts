import * as THREE from 'three';

export interface SpatialVideoCharacter {
  root: THREE.Group;
  mesh: THREE.Mesh;
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
  material: THREE.Material;
  setOpacity: (opacity: number) => void;
  faceCameraY: (camera: THREE.Camera, extraRotY?: number) => void;
  ensureCalibrated: () => boolean;
  dispose: () => void;
}

interface ForegroundBounds {
  topRatio: number;
  botRatio: number;
  leftRatio: number;
  rightRatio: number;
}

function measureVideoGreenBounds(
  video: HTMLVideoElement,
  chromaColorHex: string
): ForegroundBounds | null {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  try {
    const sampleW = 120;
    const sampleH = Math.max(64, Math.round((video.videoHeight / video.videoWidth) * sampleW));
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

    const key = new THREE.Color(chromaColorHex || '#00ff00');
    const keyIsGreen = key.g - Math.max(key.r, key.b) > 0.03;

    let minY = sampleH;
    let maxY = -1;
    let minX = sampleW;
    let maxX = -1;

    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const i = (y * sampleW + x) * 4;
        const r = data[i] / 255;
        const g = data[i + 1] / 255;
        const b = data[i + 2] / 255;
        const maxRB = Math.max(r, b);
        const greenExcess = g - maxRB;
        const purity = greenExcess / Math.max(g, 0.045);

        const isBg = keyIsGreen
          ? purity > 0.24 && greenExcess > 0.045
          : Math.hypot(r - key.r, g - key.g, b - key.b) < 0.28;

        if (!isBg) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }

    if (maxY <= minY || maxX <= minX) return null;
    return {
      topRatio: minY / sampleH,
      botRatio: (maxY + 1) / sampleH,
      leftRatio: minX / sampleW,
      rightRatio: (maxX + 1) / sampleW,
    };
  } catch {
    return null;
  }
}

/**
 * Spatial AR Video Billboard Character:
 * - Decodes HTML5 video into a WebGL Chroma-Key shader with despill & feathering
 * - Calibrates foreground feet to exact y=0 and foreground height to heightMeters
 *   so Stage 1 Photo Rig -> Stage 2 Live Video handoff aligns with zero height jump
 * - Supports Y-axis camera billboarding, soft opacity cross-fade, and WebGL clipping
 */
export function createSpatialVideoCharacter(options: {
  videoUrl: string;
  heightMeters: number;
  chromaKey?: boolean;
  chromaColor?: string;
  loop?: boolean;
  preserveFrameAlignment?: boolean;
}): SpatialVideoCharacter {
  const {
    videoUrl,
    heightMeters,
    chromaKey = true,
    chromaColor = '#00ff00',
    loop = true,
    preserveFrameAlignment = false,
  } = options;

  const video = document.createElement('video');
  video.src = videoUrl;
  video.crossOrigin = 'anonymous';
  video.loop = loop;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = 'auto';

  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const keyCol = new THREE.Color(chromaColor || '#00ff00');
  const material = chromaKey
    ? new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        clipping: true,
        uniforms: {
          uMap: { value: texture },
          uKey: { value: keyCol },
          uOpacity: { value: 1.0 },
          uTexel: { value: new THREE.Vector2(1 / 540, 1 / 960) },
        },
        vertexShader: `
          #include <clipping_planes_pars_vertex>
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <clipping_planes_vertex>
          }
        `,
        fragmentShader: `
          #include <clipping_planes_pars_fragment>
          uniform sampler2D uMap;
          uniform vec3 uKey;
          uniform float uOpacity;
          uniform vec2 uTexel;
          varying vec2 vUv;

          float evalForegroundAlpha(vec3 rgb, vec3 keyCol, float isGreenKey) {
            float maxRB = max(rgb.r, rgb.b);
            float greenExcess = rgb.g - maxRB;
            float greenPurity = greenExcess / max(rgb.g, 0.04);
            float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

            float keyGreen = 1.0 - smoothstep(0.06, 0.21, greenPurity) * smoothstep(0.008, 0.032, greenExcess);
            // Eliminate dark compressed green/olive shadow blocks on the floor under feet
            if (luma < 0.14 && greenExcess > 0.006 && greenPurity > 0.08) {
              keyGreen *= 0.15;
            }
            float keyDist = smoothstep(0.18, 0.38, distance(rgb, keyCol));
            return mix(keyDist, keyGreen, isGreenKey);
          }

          void main() {
            #include <clipping_planes_fragment>
            vec4 tex = texture2D(uMap, vUv);
            vec3 rgb = tex.rgb;
            float isGreenKey = step(0.03, uKey.g - max(uKey.r, uKey.b));

            float aCenter = evalForegroundAlpha(rgb, uKey, isGreenKey);
            float aL = evalForegroundAlpha(texture2D(uMap, vUv - vec2(uTexel.x * 1.4, 0.0)).rgb, uKey, isGreenKey);
            float aR = evalForegroundAlpha(texture2D(uMap, vUv + vec2(uTexel.x * 1.4, 0.0)).rgb, uKey, isGreenKey);
            float aU = evalForegroundAlpha(texture2D(uMap, vUv + vec2(0.0, uTexel.y * 1.4)).rgb, uKey, isGreenKey);
            float aD = evalForegroundAlpha(texture2D(uMap, vUv - vec2(0.0, uTexel.y * 1.4)).rgb, uKey, isGreenKey);

            // Erode 1px MP4 chroma compression fringe along edges without thinning opaque interior
            float nMin = min(min(aL, aR), min(aU, aD));
            float alpha = min(aCenter, mix(nMin, aCenter, 0.35)) * uOpacity;
            if (alpha < 0.22) discard;

            float maxRB = max(rgb.r, rgb.b);
            float avgRB = (rgb.r + rgb.b) * 0.5;
            float greenExcess = rgb.g - maxRB;
            if (isGreenKey > 0.5 && greenExcess > 0.004) {
              float spill = smoothstep(0.004, 0.09, greenExcess);
              rgb.g = mix(rgb.g, min(maxRB, avgRB * 1.06 + 0.004), 0.96 * spill);
            }

            // Re-tighten soft edge contrast cleanly against real camera feed
            float softOut = smoothstep(0.22, 0.62, alpha) * uOpacity;
            gl_FragColor = vec4(rgb, softOut);
          }
        `,
      })
    : new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide,
      });

  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(heightMeters * 0.56, heightMeters, 1);
  mesh.position.set(0, heightMeters / 2, 0);

  // Subtle floor sole contact shadow directly beneath standing video
  const shoeShadowCanvas = document.createElement('canvas');
  shoeShadowCanvas.width = 128;
  shoeShadowCanvas.height = 128;
  const ssCtx = shoeShadowCanvas.getContext('2d');
  if (ssCtx) {
    const grad = ssCtx.createRadialGradient(64, 64, 4, 64, 64, 58);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ssCtx.fillStyle = grad;
    ssCtx.fillRect(0, 0, 128, 128);
  }
  const shoeShadowTex = new THREE.CanvasTexture(shoeShadowCanvas);
  const shoeShadowGeo = new THREE.PlaneGeometry(heightMeters * 0.52, heightMeters * 0.34);
  const shoeShadowMat = new THREE.MeshBasicMaterial({
    map: shoeShadowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const shoeShadowMesh = new THREE.Mesh(shoeShadowGeo, shoeShadowMat);
  shoeShadowMesh.rotation.x = -Math.PI / 2;
  shoeShadowMesh.position.set(0, 0.003, 0);

  const root = new THREE.Group();
  root.name = 'SpatialARVideoCharacter';
  root.add(shoeShadowMesh);
  root.add(mesh);

  let calibrated = false;
  const applyAlignment = () => {
    if (!video.videoWidth || !video.videoHeight) return false;
    if (material instanceof THREE.ShaderMaterial && material.uniforms.uTexel) {
      material.uniforms.uTexel.value.set(1 / video.videoWidth, 1 / video.videoHeight);
    }
    const aspect = video.videoWidth / video.videoHeight;
    const bounds = !preserveFrameAlignment && chromaKey ? measureVideoGreenBounds(video, chromaColor) : null;

    if (bounds) {
      const fgH = Math.max(0.35, bounds.botRatio - bounds.topRatio);
      const planeH = heightMeters / fgH;
      const planeW = planeH * aspect;
      const bottomPad = 1.0 - bounds.botRatio;
      const fgCenterX = (bounds.leftRatio + bounds.rightRatio) * 0.5 - 0.5;
      mesh.scale.set(planeW, planeH, 1);
      mesh.position.set(-fgCenterX * planeW, planeH * (0.5 - bottomPad), 0);
    } else {
      mesh.scale.set(heightMeters * aspect, heightMeters, 1);
      mesh.position.set(0, heightMeters / 2, 0);
    }
    calibrated = true;
    return true;
  };

  video.addEventListener('loadeddata', () => {
    applyAlignment();
  });

  const ensureCalibrated = () => {
    if (calibrated) return true;
    return applyAlignment();
  };

  const setOpacity = (opacity: number) => {
    const clamped = Math.max(0, Math.min(1, opacity));
    root.visible = clamped > 0.015;
    shoeShadowMat.opacity = clamped * 0.85;
    if (material instanceof THREE.ShaderMaterial) {
      material.uniforms.uOpacity.value = clamped;
    } else {
      material.opacity = clamped;
    }
  };

  const tmpCamPos = new THREE.Vector3();
  const tmpRootPos = new THREE.Vector3();
  const tmpParentQuat = new THREE.Quaternion();
  const tmpLocalDir = new THREE.Vector3();

  const faceCameraY = (camera: THREE.Camera, extraRotY = 0) => {
    if (!root.parent) return;
    camera.getWorldPosition(tmpCamPos);
    root.getWorldPosition(tmpRootPos);
    tmpLocalDir.copy(tmpCamPos).sub(tmpRootPos);
    root.parent.getWorldQuaternion(tmpParentQuat).invert();
    tmpLocalDir.applyQuaternion(tmpParentQuat);
    const yaw = Math.atan2(tmpLocalDir.x, tmpLocalDir.z);
    if (Number.isFinite(yaw)) {
      root.rotation.set(0, yaw + extraRotY, 0);
    }
  };

  const dispose = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    geometry.dispose();
    material.dispose();
    texture.dispose();
    shoeShadowGeo.dispose();
    shoeShadowMat.dispose();
    shoeShadowTex.dispose();
  };

  return {
    root,
    mesh,
    video,
    texture,
    material,
    setOpacity,
    faceCameraY,
    ensureCalibrated,
    dispose,
  };
}
