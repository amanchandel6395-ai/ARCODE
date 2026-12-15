import * as THREE from 'three';
import type { PortalConfig, PortalEffectMode } from '@/lib/portal-types';

export interface PortalStage {
  portalGroup: THREE.Group;
  characterAnchor: THREE.Group;
  clippingPlane: THREE.Plane;
  portalDoorSize: { width: number; height: number };
  applyClippingToMaterials: (mats: THREE.Material[], enabled: boolean) => void;
  updateEffects: (elapsedSec: number, activationProgress: number) => void;
  setContactShadowVisible: (visible: boolean, floorY: number, charZ: number) => void;
  setDoorwayVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Real WebGL Portal Rendering Engine:
 * - Writes stencil=1 inside the poster rectangle (`apertureMesh`)
 * - Surrounds the poster with an invisible wall occlusion cloak (`cloakMesh`)
 * - Renders an authentic 3D recessed inner chamber (`EqualStencilFunc`) behind the poster (`z < 0`)
 *   so characters physically emerge from inside a deep 3D doorway rather than a flat surface
 * - Clips emerging limbs strictly at the poster Z=0 boundary during EMERGENCE
 */
export function createPortalStage(
  posterWidthM: number,
  posterHeightM: number,
  effect: PortalEffectMode,
  config: PortalConfig
): PortalStage {
  const portalGroup = new THREE.Group();
  portalGroup.name = 'PortalRoot';
  portalGroup.position.set(config.portalPosX, config.portalPosY, config.portalOffsetZ);

  const characterAnchor = new THREE.Group();
  characterAnchor.name = 'PortalCharacterAnchor';
  characterAnchor.renderOrder = 5;
  portalGroup.add(characterAnchor);

  const clippingPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.02);
  const isGoldenBillboard = effect === 'golden_billboard';

  // For golden_billboard, carve a centered arched doorway INSIDE the poster so outer artwork remains visible
  // while a real 3D recessed golden portal chamber opens through the middle of the poster.
  const doorW = isGoldenBillboard
    ? Math.min(posterWidthM * 0.72, Math.max(posterWidthM * 0.44, posterHeightM * 0.96))
    : posterWidthM;
  const doorH = isGoldenBillboard ? posterHeightM * 0.88 : posterHeightM;
  const dhw = doorW / 2;
  const dhh = doorH / 2;

  const createDoorwayShape = (w: number, h: number): THREE.Shape => {
    const s = new THREE.Shape();
    const rx = w / 2;
    const ry = h / 2;
    if (isGoldenBillboard) {
      s.moveTo(-rx, -ry);
      s.lineTo(rx, -ry);
      s.lineTo(rx, 0);
      s.absellipse(0, 0, rx, ry, 0, Math.PI, false, 0);
      s.lineTo(-rx, -ry);
    } else {
      s.moveTo(-rx, -ry);
      s.lineTo(rx, -ry);
      s.lineTo(rx, ry);
      s.lineTo(-rx, ry);
      s.closePath();
    }
    return s;
  };

  // 1. Stencil aperture mask inside doorway (writes stencil = 1)
  const apertureGeo = isGoldenBillboard
    ? new THREE.ShapeGeometry(createDoorwayShape(doorW, doorH), 28)
    : new THREE.PlaneGeometry(posterWidthM, posterHeightM);
  const apertureMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  const apertureMesh = new THREE.Mesh(apertureGeo, apertureMat);
  apertureMesh.position.z = isGoldenBillboard ? -0.023 : 0;
  apertureMesh.renderOrder = 1;
  portalGroup.add(apertureMesh);

  // 2. Occlusion wall cloak around the doorway so emerging body behind poster stays hidden outside the portal
  const wallShape = new THREE.Shape();
  const outer = 6.0;
  wallShape.moveTo(-outer, -outer);
  wallShape.lineTo(outer, -outer);
  wallShape.lineTo(outer, outer);
  wallShape.lineTo(-outer, outer);
  wallShape.closePath();

  const hole = createDoorwayShape(doorW, doorH);
  wallShape.holes.push(hole);

  const cloakGeo = new THREE.ShapeGeometry(wallShape, 28);
  const cloakMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  const cloakMesh = new THREE.Mesh(cloakGeo, cloakMat);
  cloakMesh.position.z = isGoldenBillboard ? -0.022 : -0.002;
  cloakMesh.renderOrder = 1;
  portalGroup.add(cloakMesh);

  // 3. Stencil-masked 3D Inner Portal Chamber (only visible INSIDE the doorway aperture!)
  const chamberDepth = 1.15;
  const chamberW = doorW * 1.38;
  const chamberH = doorH * 1.18;
  const chamberGeo = new THREE.BoxGeometry(chamberW, chamberH, chamberDepth);
  const chamberMat = new THREE.MeshStandardMaterial({
    color: isGoldenBillboard ? 0x1a0d04 : 0x0b1120,
    roughness: 0.72,
    metalness: 0.25,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    opacity: 0.0,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
  });
  const chamberMesh = new THREE.Mesh(chamberGeo, chamberMat);
  chamberMesh.position.set(0, 0, -chamberDepth / 2 - 0.028);
  chamberMesh.renderOrder = 2;
  portalGroup.add(chamberMesh);

  // Inner chamber perspective depth light bars (stencil-masked inside portal)
  const doorwayLight = new THREE.PointLight(isGoldenBillboard ? 0xfbbf24 : 0xfef3c7, 0.0, 0);
  doorwayLight.position.set(0, doorH * 0.22, -0.36);
  portalGroup.add(doorwayLight);

  const doorwayGroup = new THREE.Group();
  doorwayGroup.name = 'PortalDoorwayVisuals';
  portalGroup.add(doorwayGroup);

  const ringGeo = new THREE.PlaneGeometry(doorW * 0.98, doorH * 0.98);
  const ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    uniforms: {
      uOpen: { value: 0 },
      uTime: { value: 0 },
      uIsGolden: { value: isGoldenBillboard ? 1 : 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uOpen;
      uniform float uTime;
      uniform int uIsGolden;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float dist = uIsGolden == 1
          ? (p.y < 0.0 ? max(abs(p.x), -p.y) : length(p))
          : max(abs(p.x), abs(p.y));
        float rim = smoothstep(0.76, 0.98, dist) * (1.0 - smoothstep(0.98, 1.02, dist));
        float sweep = 0.72 + 0.28 * sin(uTime * 5.0 + (abs(p.x) + abs(p.y)) * 4.5);
        vec3 baseCol = uIsGolden == 1 ? vec3(0.14, 0.06, 0.01) : vec3(0.03, 0.06, 0.14);
        vec3 glowCol = uIsGolden == 1 ? vec3(1.0, 0.78, 0.24) : vec3(0.32, 0.78, 1.0);
        vec3 col = mix(baseCol, glowCol, rim * sweep);
        float alpha = uOpen * (rim * 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const depthRingZ = [-0.04, -0.22, -0.46, -0.76];
  const depthRings = depthRingZ.map((zVal, idx) => {
    const m = new THREE.Mesh(ringGeo, ringMat);
    const s = 1 - idx * 0.09;
    m.scale.set(s, s, 1);
    m.position.z = zVal;
    m.renderOrder = 2;
    doorwayGroup.add(m);
    return m;
  });

  // Reparent stencil/chamber internals into doorwayGroup so Free-Move detaches character cleanly
  doorwayGroup.add(apertureMesh);
  doorwayGroup.add(cloakMesh);
  doorwayGroup.add(chamberMesh);

  // 4. Portal rim & dimensional tear shader overlays
  const disposableGeos: THREE.BufferGeometry[] = [apertureGeo, cloakGeo, chamberGeo, ringGeo];
  const disposableMats: THREE.Material[] = [apertureMat, cloakMat, chamberMat, ringMat];

  let shaderMat: THREE.ShaderMaterial | null = null;
  let particlePoints: THREE.Points | null = null;
  let rimLight: THREE.SpotLight | null = null;

  // In golden_billboard mode (viral billboard emergence), draw a blazing golden arched doorway rim
  // around the 3D aperture while keeping the surrounding billboard artwork crisp and unobstructed.
  if (
    isGoldenBillboard ||
    effect === 'glowing' ||
    effect === 'tearing' ||
    effect === 'digital' ||
    effect === 'cinematic'
  ) {
    const fxGeo = new THREE.PlaneGeometry(posterWidthM * 1.18, posterHeightM * 1.18);
    shaderMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uMode: {
          value: isGoldenBillboard ? 3 : effect === 'glowing' ? 0 : effect === 'tearing' ? 1 : 2,
        },
        uColor: { value: new THREE.Color(config.brandColor || '#38bdf8') },
        uDoorScale: { value: new THREE.Vector2(doorW / (posterWidthM * 1.18), doorH / (posterHeightM * 1.18)) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uProgress;
        uniform int uMode;
        uniform vec3 uColor;
        uniform vec2 uDoorScale;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float edge = max(abs(p.x), abs(p.y));
          float alpha = 0.0;
          vec3 col = uColor;
          if (uMode == 3) {
            // Molten golden arched portal doorway tear + subtle frame sill sparks matching exact stencil hole
            vec2 dp = p / max(uDoorScale, vec2(0.05));
            float archDist = dp.y < 0.0 ? max(abs(dp.x), -dp.y) : length(dp);
            float openR = mix(0.18, 1.0, smoothstep(0.0, 0.55, uProgress));
            float jag = 0.032 * sin(dp.y * 18.0 + uTime * 9.0) + 0.018 * cos(dp.x * 22.0 - uTime * 7.0);
            float ringDist = abs(archDist - openR + jag);
            float portalRim = exp(-ringDist * 18.0) * step(archDist, openR + 0.24);
            float innerAura = (1.0 - smoothstep(openR * 0.45, openR + 0.05, archDist)) * 0.34;
            float sillDist = abs(dp.y + 0.96);
            float flick = 0.5 + 0.5 * sin(dp.x * 36.0 + uTime * 21.0) * cos(dp.x * 24.0 - uTime * 15.0);
            float sillArc = exp(-sillDist * 28.0) * (1.0 - smoothstep(0.65, 1.05, abs(dp.x))) * (0.55 + 0.45 * flick);
            col = mix(vec3(1.0, 0.58, 0.08), vec3(1.0, 0.97, 0.84), clamp(portalRim * 0.95 + sillArc * 0.7, 0.0, 1.0));
            alpha = clamp((portalRim * 0.98 + sillArc * 0.85 + innerAura) * smoothstep(0.02, 0.16, uProgress), 0.0, 0.96);
          } else if (uMode == 0) {
            float ring = smoothstep(0.78, 0.93, edge) * (1.0 - smoothstep(0.95, 1.0, edge));
            float innerGlow = (1.0 - smoothstep(0.0, 0.85, edge)) * 0.25;
            col = mix(vec3(0.22, 0.74, 0.98), vec3(0.98, 0.75, 0.28), 0.35 + 0.35 * sin(uTime * 3.0 + p.y * 5.0));
            alpha = (ring * (0.75 + 0.25 * sin(uTime * 5.0 + p.y * 6.0)) + innerGlow) * uProgress;
          } else if (uMode == 1) {
            float jag = 0.07 * sin(p.y * 22.0 + uTime * 2.5) + 0.03 * cos(p.y * 47.0 - uTime * 4.0);
            float openHalfW = mix(0.03, 0.88, clamp(uProgress, 0.0, 1.0));
            float openHalfH = mix(0.18, 0.92, clamp(uProgress * 1.15, 0.0, 1.0));
            float riftDist = abs(abs(p.x) - openHalfW + jag);
            float insideY = 1.0 - smoothstep(openHalfH - 0.12, openHalfH + 0.06, abs(p.y));
            float sparkEdge = exp(-riftDist * 20.0) * insideY;
            float borderGlow = smoothstep(0.80, 0.94, edge) * (1.0 - smoothstep(0.96, 1.0, edge)) * 0.85;
            col = mix(vec3(0.18, 0.78, 1.0), vec3(1.0, 0.65, 0.22), sparkEdge);
            alpha = clamp((sparkEdge * 1.15 + borderGlow) * smoothstep(0.01, 0.15, uProgress), 0.0, 0.95);
          } else {
            float scan = 0.5 + 0.5 * sin(vUv.y * 90.0 - uTime * 8.0);
            float border = smoothstep(0.82, 0.97, edge) * (1.0 - smoothstep(0.97, 1.0, edge));
            col = vec3(0.15, 0.9, 1.0);
            alpha = (border * 0.85 + scan * 0.12) * uProgress;
          }
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const fxMesh = new THREE.Mesh(fxGeo, shaderMat);
    fxMesh.position.z = 0.005;
    fxMesh.renderOrder = 3;
    doorwayGroup.add(fxMesh);
    disposableGeos.push(fxGeo);
    disposableMats.push(shaderMat);
  }

  let sparkTex: THREE.CanvasTexture | null = null;
  if (
    isGoldenBillboard ||
    effect === 'particles' ||
    effect === 'tearing' ||
    effect === 'glowing' ||
    effect === 'cinematic'
  ) {
    const count = isGoldenBillboard ? 95 : 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      if (isGoldenBillboard) {
        positions[i * 3] = (Math.random() - 0.5) * posterWidthM * 0.75;
        positions[i * 3 + 1] = -posterHeightM * 0.45 + Math.random() * posterHeightM * 0.55;
        positions[i * 3 + 2] = 0.02 + Math.random() * 0.22;
      } else {
        positions[i * 3] = (Math.random() - 0.5) * posterWidthM * 0.92;
        positions[i * 3 + 1] = (Math.random() - 0.5) * posterHeightM * 0.92;
        positions[i * 3 + 2] = -0.2 + Math.random() * 0.65;
      }
    }
    const sparkCanvas = document.createElement('canvas');
    sparkCanvas.width = 64;
    sparkCanvas.height = 64;
    const spCtx = sparkCanvas.getContext('2d');
    if (spCtx) {
      const grad = spCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,245,1)');
      grad.addColorStop(0.35, 'rgba(253,224,71,0.85)');
      grad.addColorStop(1, 'rgba(251,146,60,0)');
      spCtx.fillStyle = grad;
      spCtx.fillRect(0, 0, 64, 64);
    }
    sparkTex = new THREE.CanvasTexture(sparkCanvas);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      map: sparkTex,
      color: isGoldenBillboard ? 0xfff3b0 : effect === 'tearing' ? 0xfbbf24 : 0x38bdf8,
      size: isGoldenBillboard ? 0.032 : 0.028,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    particlePoints = new THREE.Points(pGeo, pMat);
    doorwayGroup.add(particlePoints);
    disposableGeos.push(pGeo);
    disposableMats.push(pMat);
  }

  if (effect === 'cinematic' || effect === 'tearing' || effect === 'glowing') {
    rimLight = new THREE.SpotLight(0x93c5fd, 3.0, 0, Math.PI / 5, 0.5);
    rimLight.position.set(0, posterHeightM * 0.7, -0.4);
    doorwayGroup.add(rimLight);
    doorwayGroup.add(rimLight.target);
    rimLight.target.position.set(0, 0, 1.2);
  }

  // 5. Ground Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d');
  if (sctx) {
    const grad = sctx.createRadialGradient(64, 64, 5, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.72)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.PlaneGeometry(1.15, 0.75);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: config.shadowIntensity,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.visible = false;
  portalGroup.add(contactShadow);
  disposableGeos.push(shadowGeo);
  disposableMats.push(shadowMat);

  const applyClippingToMaterials = (mats: THREE.Material[], enabled: boolean) => {
    if (enabled) {
      // Must update ancestors (e.g. MindAR trackedRoot) so world matrix is not stale Identity at (0,0,0)!
      portalGroup.updateWorldMatrix(true, true);
      const normal = new THREE.Vector3(0, 0, 1);
      const point = new THREE.Vector3(0, 0, isGoldenBillboard ? -0.45 : -0.82);
      normal.transformDirection(portalGroup.matrixWorld).normalize();
      point.applyMatrix4(portalGroup.matrixWorld);
      clippingPlane.setFromNormalAndCoplanarPoint(normal, point);
    }

    characterAnchor.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.renderOrder < 5) {
        obj.renderOrder = 5;
      }
    });

    for (const m of mats) {
      const prev = m.userData.__portalClipEnabled;
      if (prev !== enabled) {
        m.userData.__portalClipEnabled = enabled;
        m.clippingPlanes = enabled ? [clippingPlane] : [];
        m.clipShadows = enabled;
        m.needsUpdate = true;
      }
    }
  };

  const updateEffects = (elapsedSec: number, activationProgress: number) => {
    const chamberVisible = doorwayGroup.visible && activationProgress > 0.02;
    chamberMesh.visible = chamberVisible;
    for (const r of depthRings) r.visible = chamberVisible;
    chamberMat.opacity = chamberVisible
      ? Math.min(isGoldenBillboard ? 0.94 : 0.88, activationProgress * 1.15)
      : 0;
    doorwayLight.intensity = doorwayGroup.visible ? (isGoldenBillboard ? 2.4 : 2.6) * activationProgress : 0;
    ringMat.uniforms.uOpen.value = activationProgress;
    ringMat.uniforms.uTime.value = elapsedSec;

    if (shaderMat) {
      shaderMat.uniforms.uTime.value = elapsedSec;
      shaderMat.uniforms.uProgress.value = doorwayGroup.visible ? activationProgress : 0;
    }
    if (particlePoints) {
      particlePoints.visible = doorwayGroup.visible && activationProgress > 0.05;
      if (particlePoints.visible) {
        (particlePoints.material as THREE.PointsMaterial).opacity = Math.min(0.95, activationProgress * 1.1);
        const posAttr = particlePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          let z = posAttr.getZ(i) + 0.008;
          if (z > 0.65) z = 0.0;
          posAttr.setZ(i, z);
        }
        posAttr.needsUpdate = true;
      }
    }
    if (rimLight) {
      rimLight.intensity = doorwayGroup.visible ? 3.5 * activationProgress : 0;
    }
  };

  const setContactShadowVisible = (visible: boolean, floorY: number, charZ: number) => {
    contactShadow.visible = visible;
    contactShadow.renderOrder = 4;
    contactShadow.position.set(0, floorY + 0.004, charZ);
  };

  const setDoorwayVisible = (visible: boolean) => {
    doorwayGroup.visible = visible;
  };

  const dispose = () => {
    shadowTex.dispose();
    sparkTex?.dispose();
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
  };

  return {
    portalGroup,
    characterAnchor,
    clippingPlane,
    portalDoorSize: { width: doorW, height: doorH },
    applyClippingToMaterials,
    updateEffects,
    setContactShadowVisible,
    setDoorwayVisible,
    dispose,
  };
}
