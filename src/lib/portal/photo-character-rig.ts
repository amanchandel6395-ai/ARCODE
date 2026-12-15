import * as THREE from 'three';
import type { CharacterController } from '@/lib/portal/character-rig';
import type { LipSyncFrame } from '@/lib/portal/lip-sync';
import type { CharacterAnimState } from '@/lib/portal-types';

function createCleanPhotoCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const maxH = 960;
  const scale = Math.min(1, maxH / (img.height || maxH));
  const w = Math.max(64, Math.round((img.width || 512) * scale));
  const h = Math.max(64, Math.round((img.height || 960) * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Sample border pixels to detect green-screen backdrop automatically
  let greenVotes = 0;
  let borderSamples = 0;
  for (let x = 0; x < w; x += 4) {
    const idx = x * 4;
    borderSamples++;
    if (d[idx + 1] > Math.max(d[idx], d[idx + 2]) + 18) greenVotes++;
  }

  if (greenVotes / Math.max(1, borderSamples) > 0.45) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const maxRB = r > b ? r : b;
      const excess = g - maxRB;
      const purity = excess / Math.max(g, 12);

      if (excess > 14 && purity > 0.19) {
        const strength = Math.min(1, (purity - 0.19) / 0.22);
        d[i + 3] = Math.round(d[i + 3] * (1 - strength));
      }
      if (excess > 6) {
        d[i + 1] = Math.min(g, Math.round((r + b) * 0.5 + 3));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return c;
}

/**
 * Generates an electric silhouette rim map directly from the real human foreground mask
 * so golden lightning clings tightly around the actual person's shoulders/head/body.
 */
function buildSilhouetteEdgeTexture(
  sourceCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): THREE.CanvasTexture {
  const tw = 128;
  const th = 224;
  const small = document.createElement('canvas');
  small.width = tw;
  small.height = th;
  const sctx = small.getContext('2d')!;
  sctx.clearRect(0, 0, tw, th);
  const pad = 12;
  sctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, tw - pad * 2, th - pad * 2);

  const src = sctx.getImageData(0, 0, tw, th).data;
  const mask = new Float32Array(tw * th);
  for (let i = 0; i < tw * th; i++) {
    mask[i] = src[i * 4 + 3] / 255.0;
  }

  // Circular Euclidean distance-decay glow around foreground silhouette (no boxy corners)
  const radius = 8;
  const radSq = radius * radius;
  const offsets: Array<{ dx: number; dy: number; decay: number }> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const dSq = dx * dx + dy * dy;
      if (dSq <= radSq) {
        const dist = Math.sqrt(dSq);
        offsets.push({ dx, dy, decay: Math.max(0, 1.0 - dist / radius) });
      }
    }
  }

  const glowField = new Float32Array(tw * th);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const idx = y * tw + x;
      let maxVal = mask[idx];
      if (maxVal < 0.99) {
        for (let k = 0; k < offsets.length; k++) {
          const o = offsets[k];
          const yy = y + o.dy;
          const xx = x + o.dx;
          if (yy >= 0 && yy < th && xx >= 0 && xx < tw) {
            const contrib = mask[yy * tw + xx] * o.decay;
            if (contrib > maxVal) maxVal = contrib;
          }
        }
      }
      glowField[idx] = maxVal;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = tw;
  outCanvas.height = th;
  const octx = outCanvas.getContext('2d')!;
  const outImg = octx.createImageData(tw, th);
  for (let i = 0; i < tw * th; i++) {
    // R = curved outer rim decay, G = smooth circular field, B = interior mask
    const field = glowField[i];
    const solid = mask[i];
    const rim = Math.max(0, field - solid * 0.94);
    outImg.data[i * 4] = Math.round(Math.min(1, rim * 1.35) * 255);
    outImg.data[i * 4 + 1] = Math.round(field * 255);
    outImg.data[i * 4 + 2] = Math.round(solid * 255);
    outImg.data[i * 4 + 3] = 255;
  }
  octx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an unlit, photographically clean double-sided volumetric part mesh with soft seam
 * feathering so articulated bending joints blend cleanly without harsh directional shadows.
 */
function buildVolumetricPartMesh(
  sourceCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  worldW: number,
  worldH: number,
  depthM: number,
  pivotLocalY: number,
  materialsOut: THREE.Material[],
  geometriesOut: THREE.BufferGeometry[],
  featherTopPx = 0,
  featherBotPx = 0
): THREE.Mesh {
  const partCanvas = document.createElement('canvas');
  partCanvas.width = Math.max(8, Math.round(sw));
  partCanvas.height = Math.max(8, Math.round(sh));
  const pctx = partCanvas.getContext('2d')!;
  pctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, partCanvas.width, partCanvas.height);

  if (featherTopPx > 0 || featherBotPx > 0) {
    const imgData = pctx.getImageData(0, 0, partCanvas.width, partCanvas.height);
    const d = imgData.data;
    const ph = partCanvas.height;
    const pw = partCanvas.width;
    for (let y = 0; y < ph; y++) {
      let scaleA = 1.0;
      if (featherTopPx > 0 && y < featherTopPx) {
        scaleA = Math.min(scaleA, (y + 1) / (featherTopPx + 1));
      }
      if (featherBotPx > 0 && y >= ph - featherBotPx) {
        scaleA = Math.min(scaleA, (ph - y) / (featherBotPx + 1));
      }
      if (scaleA < 0.999) {
        for (let x = 0; x < pw; x++) {
          const i = (y * pw + x) * 4 + 3;
          d[i] = Math.round(d[i] * scaleA);
        }
      }
    }
    pctx.putImageData(imgData, 0, 0);
  }

  const tex = new THREE.CanvasTexture(partCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const segX = 14;
  const segY = 20;
  const pData = pctx.getImageData(0, 0, partCanvas.width, partCanvas.height).data;

  const frontGeo = new THREE.PlaneGeometry(worldW, worldH, segX, segY);
  const pos = frontGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const u = px / worldW + 0.5;

    // Gentle smooth elliptical relief without hard alpha-boundary cliffs so oblique side angles stay clean
    const horizCurve = Math.max(0, 1 - Math.pow((u - 0.5) * 2.0, 2));
    const zBulge = 0.008 + depthM * 0.14 * Math.sqrt(horizCurve);
    pos.setZ(i, zBulge);
    pos.setY(i, py + pivotLocalY);
  }
  // Suppress unused variable warning for pData lookup if needed
  void pData;

  // Unlit double-sided curved cutout keeps natural photo tones without duplicate back-layer Z-fighting
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    alphaTest: 0.22,
    transparent: false,
    side: THREE.DoubleSide,
  });

  const frontMesh = new THREE.Mesh(frontGeo, mat);

  materialsOut.push(mat);
  geometriesOut.push(frontGeo);
  return frontMesh;
}

/**
 * Turns any full-body photo (on green screen or transparent PNG) into a multi-part
 * articulated 3D walking & lip-syncing human character driven by Three.js AnimationMixer.
 */
export async function buildPhotoCharacterRig(
  imageUrl: string,
  heightMeters = 1.72
): Promise<CharacterController> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load character photo: ${imageUrl}`));
    el.src = imageUrl;
  });

  const canvas = createCleanPhotoCanvas(img);
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.getImageData(0, 0, W, H).data;

  // Measure foreground bounding box
  let topY = H;
  let botY = 0;
  let leftX = W;
  let rightX = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] > 64) {
        if (y < topY) topY = y;
        if (y > botY) botY = y;
        if (x < leftX) leftX = x;
        if (x > rightX) rightX = x;
      }
    }
  }
  if (botY <= topY) {
    topY = 0;
    botY = H - 1;
    leftX = 0;
    rightX = W - 1;
  }

  const fgW = Math.max(32, rightX - leftX + 1);
  const fgH = Math.max(64, botY - topY + 1);

  // Anatomical vertical split rows (hips + knee joint for bent-knee poster climb!)
  const neckY = Math.round(topY + fgH * 0.165);
  const hipY = Math.round(topY + fgH * 0.56);
  const kneeY = Math.round(hipY + (botY - hipY) * 0.46);

  // Find clear X gap between Left Leg & Right Leg in lower half
  const legMidStart = Math.round(topY + fgH * 0.68);
  const legMidEnd = Math.round(topY + fgH * 0.90);
  let bestSplitX = Math.round((leftX + rightX) / 2);
  let minColumnOccupancy = Infinity;
  const searchMinX = Math.round(leftX + fgW * 0.35);
  const searchMaxX = Math.round(leftX + fgW * 0.65);
  for (let x = searchMinX; x <= searchMaxX; x++) {
    let occ = 0;
    for (let y = legMidStart; y <= legMidEnd; y += 2) {
      if (data[(y * W + x) * 4 + 3] > 64) occ++;
    }
    if (occ < minColumnOccupancy) {
      minColumnOccupancy = occ;
      bestSplitX = x;
    }
  }

  const meterPerPx = heightMeters / fgH;
  const thighHeightM = (kneeY - hipY) * meterPerPx;
  const shinHeightM = (botY - kneeY) * meterPerPx;
  const hipHeightM = thighHeightM + shinHeightM;
  const torsoHeightM = (hipY - neckY) * meterPerPx;
  const headHeightM = (neckY - topY) * meterPerPx;
  const bodyWidthM = fgW * meterPerPx;

  const root = new THREE.Group();
  root.name = 'PhotoArticulatedCharacter';

  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  // Root Hips joint at hipHeightM above ground (feet touch y=0)
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, hipHeightM, 0);
  root.add(hips);

  const overlapPx = Math.max(4, Math.round(fgH * 0.01));
  const overlapM = overlapPx * meterPerPx;

  // Left Leg: LeftThigh -> LeftShin (knee joint)
  const leftLegW = Math.max(12, bestSplitX - leftX);
  const leftLegCenterShiftX = ((leftX + leftLegW / 2) - (leftX + fgW / 2)) * meterPerPx;
  const leftThigh = new THREE.Group();
  leftThigh.name = 'LeftThigh';
  leftThigh.position.set(leftLegCenterShiftX, 0, 0);
  hips.add(leftThigh);
  leftThigh.add(
    buildVolumetricPartMesh(
      canvas,
      leftX,
      hipY,
      leftLegW,
      kneeY - hipY + overlapPx,
      leftLegW * meterPerPx,
      thighHeightM + overlapM,
      0.13,
      -(thighHeightM + overlapM) / 2,
      materials,
      geometries,
      4,
      5
    )
  );
  const leftShin = new THREE.Group();
  leftShin.name = 'LeftShin';
  leftShin.position.set(0, -thighHeightM, 0.014);
  leftThigh.add(leftShin);
  leftShin.add(
    buildVolumetricPartMesh(
      canvas,
      leftX,
      Math.max(hipY, kneeY - overlapPx),
      leftLegW,
      botY - Math.max(hipY, kneeY - overlapPx),
      leftLegW * meterPerPx,
      shinHeightM + overlapM,
      0.12,
      -(shinHeightM + overlapM) / 2 + overlapM * 0.6,
      materials,
      geometries,
      5,
      0
    )
  );

  // Right Leg: RightThigh -> RightShin (knee joint bends cleanly over poster frame!)
  const rightLegW = Math.max(12, rightX - bestSplitX);
  const rightLegCenterShiftX = ((bestSplitX + rightLegW / 2) - (leftX + fgW / 2)) * meterPerPx;
  const rightThigh = new THREE.Group();
  rightThigh.name = 'RightThigh';
  rightThigh.position.set(rightLegCenterShiftX, 0, 0);
  hips.add(rightThigh);
  rightThigh.add(
    buildVolumetricPartMesh(
      canvas,
      bestSplitX,
      hipY,
      rightLegW,
      kneeY - hipY + overlapPx,
      rightLegW * meterPerPx,
      thighHeightM + overlapM,
      0.13,
      -(thighHeightM + overlapM) / 2,
      materials,
      geometries,
      4,
      5
    )
  );
  const rightShin = new THREE.Group();
  rightShin.name = 'RightShin';
  rightShin.position.set(0, -thighHeightM, 0.016);
  rightThigh.add(rightShin);
  rightShin.add(
    buildVolumetricPartMesh(
      canvas,
      bestSplitX,
      Math.max(hipY, kneeY - overlapPx),
      rightLegW,
      botY - Math.max(hipY, kneeY - overlapPx),
      rightLegW * meterPerPx,
      shinHeightM + overlapM,
      0.12,
      -(shinHeightM + overlapM) / 2 + overlapM * 0.6,
      materials,
      geometries,
      5,
      0
    )
  );

  // Spine + Torso
  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0, 0);
  hips.add(spine);
  const torsoMesh = buildVolumetricPartMesh(
    canvas,
    leftX,
    neckY,
    fgW,
    hipY - neckY + overlapPx,
    bodyWidthM,
    torsoHeightM + overlapM,
    0.16,
    (torsoHeightM + overlapM) / 2 - overlapM * 0.5,
    materials,
    geometries,
    5,
    5
  );
  spine.add(torsoMesh);

  // Head + Lip-Sync Jaw Patch
  const neckOverlapPx = Math.max(4, Math.round(fgH * 0.012));
  const neckOverlapM = neckOverlapPx * meterPerPx;
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, torsoHeightM - neckOverlapM * 0.45, 0.005);
  spine.add(head);
  const headMesh = buildVolumetricPartMesh(
    canvas,
    leftX,
    topY,
    fgW,
    neckY - topY + neckOverlapPx,
    bodyWidthM,
    headHeightM + neckOverlapM,
    0.16,
    (headHeightM + neckOverlapM) / 2,
    materials,
    geometries,
    0,
    6
  );
  head.add(headMesh);

  // Tight Silhouette Golden-White Lightning Rim around the real person cutout
  const auraTex = buildSilhouetteEdgeTexture(canvas, leftX, topY, fgW, fgH);
  const auraGeo = new THREE.PlaneGeometry(bodyWidthM * 1.18, heightMeters * 1.12);
  const auraMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMask: { value: auraTex },
      uTime: { value: 0 },
      uGlow: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D uMask;
      uniform float uTime;
      uniform float uGlow;
      varying vec2 vUv;
      void main() {
        if (uGlow < 0.02) discard;
        vec4 m = texture2D(uMask, vUv);
        float rim = m.r;
        if (rim < 0.12) discard;
        // Sparse micro-electric tendrils on torso/arms only — zero solid yellow sticker outline around legs/shoes
        float upperZone = smoothstep(0.28, 0.62, vUv.y);
        float w1 = sin(vUv.y * 74.0 - uTime * 22.0 + sin(vUv.x * 28.0 + uTime * 9.0) * 1.6);
        float w2 = cos(vUv.x * 82.0 + uTime * 18.0 - cos(vUv.y * 41.0 - uTime * 11.0) * 1.3);
        float spark = smoothstep(0.68, 0.98, w1 * w2);
        float tight = pow(rim, 3.8) * upperZone;
        float alpha = tight * spark * 0.85 * uGlow;
        if (alpha < 0.03) discard;
        vec3 col = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.97, 0.82), spark);
        gl_FragColor = vec4(col, min(0.88, alpha));
      }
    `,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(0, heightMeters * 0.5 - hipHeightM, -0.025);
  auraMesh.renderOrder = 4;
  hips.add(auraMesh);
  materials.push(auraMat);
  geometries.push(auraGeo);

  // Subtle animated mouth aperture mapped over lower-center face region for real-time lip-sync
  const mouthGeo = new THREE.PlaneGeometry(headHeightM * 0.22, headHeightM * 0.08);
  const mouthMat = new THREE.MeshBasicMaterial({
    color: 0x3b1313,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const mouthOverlay = new THREE.Mesh(mouthGeo, mouthMat);
  mouthOverlay.position.set(0, headHeightM * 0.36, 0.115);
  head.add(mouthOverlay);
  materials.push(mouthMat);
  geometries.push(mouthGeo);

  // Real Three.js AnimationMixer clips with knee-joint bending
  const mixer = new THREE.AnimationMixer(root);

  const stepOverClip = new THREE.AnimationClip('step_over', 1.1, [
    new THREE.NumberKeyframeTrack('Spine.rotation[x]', [0, 0.35, 0.75, 1.1], [0.05, 0.20, 0.14, 0.05]),
    new THREE.NumberKeyframeTrack('Head.rotation[x]', [0, 0.45, 1.1], [-0.04, -0.08, 0.0]),
    new THREE.NumberKeyframeTrack('RightThigh.rotation[x]', [0, 0.36, 0.76, 1.1], [0, -0.58, -0.25, 0.12]),
    new THREE.NumberKeyframeTrack('RightThigh.rotation[z]', [0, 0.4, 1.1], [0, -0.10, 0]),
    new THREE.NumberKeyframeTrack('RightShin.rotation[x]', [0, 0.36, 0.76, 1.1], [0, 0.62, 0.28, 0.04]),
    new THREE.NumberKeyframeTrack('LeftThigh.rotation[x]', [0, 0.36, 0.76, 1.1], [0, 0.22, -0.35, -0.10]),
    new THREE.NumberKeyframeTrack('LeftShin.rotation[x]', [0, 0.36, 0.76, 1.1], [0, 0.30, 0.40, 0.06]),
    new THREE.NumberKeyframeTrack('Hips.position[y]', [0, 0.38, 0.78, 1.1], [hipHeightM, hipHeightM + 0.055, hipHeightM + 0.015, hipHeightM]),
  ]);

  const walkClip = new THREE.AnimationClip('walk', 0.9, [
    new THREE.NumberKeyframeTrack('LeftThigh.rotation[x]', [0, 0.225, 0.45, 0.675, 0.9], [0, 0.38, 0, -0.42, 0]),
    new THREE.NumberKeyframeTrack('LeftShin.rotation[x]', [0, 0.225, 0.45, 0.675, 0.9], [0.05, 0.08, 0.48, 0.15, 0.05]),
    new THREE.NumberKeyframeTrack('RightThigh.rotation[x]', [0, 0.225, 0.45, 0.675, 0.9], [0, -0.42, 0, 0.38, 0]),
    new THREE.NumberKeyframeTrack('RightShin.rotation[x]', [0, 0.225, 0.45, 0.675, 0.9], [0.05, 0.15, 0.48, 0.08, 0.05]),
    new THREE.NumberKeyframeTrack('Spine.rotation[z]', [0, 0.225, 0.45, 0.675, 0.9], [0, 0.035, 0, -0.035, 0]),
    new THREE.NumberKeyframeTrack('Spine.rotation[x]', [0, 0.45, 0.9], [0.04, 0.07, 0.04]),
    new THREE.NumberKeyframeTrack('Hips.position[y]', [0, 0.225, 0.45, 0.675, 0.9], [hipHeightM, hipHeightM + 0.03, hipHeightM, hipHeightM + 0.03, hipHeightM]),
  ]);

  const idleClip = new THREE.AnimationClip('idle', 2.6, [
    new THREE.NumberKeyframeTrack('Spine.rotation[x]', [0, 1.3, 2.6], [0, 0.02, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 1.3, 2.6], [-0.03, 0.03, -0.03]),
  ]);

  const greetClip = new THREE.AnimationClip('greet', 1.4, [
    new THREE.NumberKeyframeTrack('Spine.rotation[x]', [0, 0.4, 1.0, 1.4], [0, 0.06, 0.02, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[x]', [0, 0.4, 1.0, 1.4], [0, 0.08, -0.02, 0]),
  ]);

  const speakClip = new THREE.AnimationClip('speak', 2.2, [
    new THREE.NumberKeyframeTrack('Spine.rotation[y]', [0, 0.7, 1.5, 2.2], [0, 0.05, -0.05, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 0.55, 1.3, 2.2], [0, 0.08, -0.08, 0]),
  ]);

  const actions: Record<string, THREE.AnimationAction> = {
    idle: mixer.clipAction(idleClip),
    step_over: mixer.clipAction(stepOverClip),
    walk: mixer.clipAction(walkClip),
    greet: mixer.clipAction(greetClip),
    speak: mixer.clipAction(speakClip),
  };

  let currentAction = 'idle';
  let masterOpacity = 1.0;
  let effectIntensity = 0.0;
  let clockAcc = 0;
  actions.idle.play();

  const playClip = (name: string, fadeSec = 0.25) => {
    const next = actions[name];
    if (!next || name === currentAction) return;
    const prev = actions[currentAction];
    next.reset().fadeIn(fadeSec).play();
    if (prev) prev.fadeOut(fadeSec);
    currentAction = name;
  };

  const setOpacity = (opacity: number) => {
    masterOpacity = Math.max(0, Math.min(1, opacity));
    root.visible = masterOpacity > 0.015;
    const isFading = masterOpacity < 0.99;
    for (const m of materials) {
      if (m !== mouthMat && m !== auraMat) {
        const bm = m as THREE.MeshBasicMaterial;
        if (bm.transparent !== isFading) {
          bm.transparent = isFading;
          bm.alphaTest = isFading ? 0.05 : 0.22;
          bm.needsUpdate = true;
        }
        bm.opacity = masterOpacity;
      }
    }
  };

  const setEffectIntensity = (intensity: number) => {
    effectIntensity = Math.max(0, Math.min(1, intensity));
  };

  const update = (dt: number, state: CharacterAnimState, lip: LipSyncFrame) => {
    clockAcc += dt;
    mixer.update(dt);
    if (state === 'EMERGENCE') {
      playClip('step_over', 0.16);
    } else if (state === 'WALK_OUT') {
      playClip('walk', 0.22);
    } else if (state === 'WORLD_ANCHORED') {
      playClip('greet', 0.2);
    } else if (state === 'SPEAKING') {
      playClip('speak', 0.25);
    } else {
      playClip('idle', 0.3);
    }

    auraMat.uniforms.uTime.value = clockAcc;
    auraMat.uniforms.uGlow.value = effectIntensity * masterOpacity;

    const open = state === 'SPEAKING' ? Math.max(0.05, lip.jawOpen) : 0;
    mouthMat.opacity = Math.min(0.75, open * 0.85) * masterOpacity;
    mouthOverlay.scale.set(0.75 + lip.mouthWidth * 0.45, 0.25 + open * 1.6, 1);

    if (state === 'SPEAKING') {
      head.rotation.x = Math.sin(performance.now() * 0.007) * (0.03 + lip.energy * 0.09);
    } else {
      head.rotation.x = 0;
    }
  };

  const dispose = () => {
    mixer.stopAllAction();
    auraTex.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => {
      const bm = m as THREE.MeshBasicMaterial;
      bm.map?.dispose();
      m.dispose();
    });
  };

  return { root, mixer, actions, materials, update, playClip, setOpacity, setEffectIntensity, dispose };
}
