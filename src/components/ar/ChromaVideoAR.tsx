'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  Play,
  Pause,
  Maximize2,
  Move,
  Sliders,
  Sparkles,
  RotateCcw,
  Layers,
  Eraser,
  Aperture,
  Circle,
  Square,
  Download,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  captureARPhoto,
  startARVideoRecording,
  type ARSavedMedia,
  type ARVideoRecorderHandle,
} from '@/lib/ar-capture';

export type AROrientationMode = 'auto' | 'vertical' | 'horizontal-stand' | 'horizontal-flat' | 'wall-billboard';

export interface ChromaVideoARProps {
  videoSrc: string;
  imageSrc?: string;
  keyColor?: string;
  initialTolerance?: number;
  initialSmoothness?: number;
  initialDepth25D?: number;
  initialCleanCornerLogo?: boolean;
  initialScale?: number;
  initialHeightCm?: number;
  initialOrientationMode?: AROrientationMode;
  initialFloorOffset?: number;
  chromaEnabled?: boolean;
  autoPlay?: boolean;
  loop?: boolean;
  autoOpenCamera?: boolean;
  enablePhotoCapture?: boolean;
  enableVideoRecord?: boolean;
  embeddedPreview?: boolean;
  title?: string;
  brandColor?: string;
}

const DEPTH_W = 48;
const DEPTH_H = 72;

function createDualFootGroundShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 1024);

  const drawSoftShadowLayer = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    coreAlpha: number,
    midAlpha: number,
    rotationRad = 0
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (rotationRad !== 0) ctx.rotate(rotationRad);
    ctx.scale(1, ry / Math.max(1, rx));
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    g.addColorStop(0.0, `rgba(6, 5, 4, ${coreAlpha})`);
    g.addColorStop(0.38, `rgba(8, 6, 5, ${midAlpha})`);
    g.addColorStop(0.72, `rgba(12, 9, 7, ${midAlpha * 0.36})`);
    g.addColorStop(1.0, 'rgba(12, 9, 7, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Tier 1 & 2: Wide ambient & downward body shadow
  drawSoftShadowLayer(512, 524, 440, 290, 0.44, 0.22);
  drawSoftShadowLayer(512, 524, 310, 195, 0.72, 0.46);
  // Tier 3: Stance occlusion between feet
  drawSoftShadowLayer(512, 526, 215, 118, 0.92, 0.68);
  // Tier 4: Left & Right shoe-sole deep contact umbra (welds shoes to floor)
  drawSoftShadowLayer(444, 522, 112, 74, 0.99, 0.84, -0.06);
  drawSoftShadowLayer(436, 536, 92, 58, 0.97, 0.78, -0.04);
  drawSoftShadowLayer(580, 522, 112, 74, 0.99, 0.84, 0.06);
  drawSoftShadowLayer(588, 536, 92, 58, 0.97, 0.78, 0.04);
  drawSoftShadowLayer(512, 524, 115, 68, 0.95, 0.76);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const VERTEX_25D_SHADER = /* glsl */ `
  uniform sampler2D uDepthMap;
  uniform float uDepthScale;
  uniform float uLayerOffset;
  uniform float uLayerExpand;
  uniform float uShoeSoleNorm;
  varying vec2 vUv;
  varying float vDepth;
  varying float vLumaRelief;

  void main() {
    vUv = uv;
    vec4 dSample = texture2D(uDepthMap, uv);
    float silDepth = dSample.r;
    float lumaDetail = dSample.g;
    vDepth = silDepth;
    vLumaRelief = lumaDetail;

    vec3 pos = position;
    pos.x *= uLayerExpand;
    pos.y *= mix(1.0, uLayerExpand, 0.5);
    // Shoe-taper relief: Z-depth tapers to 0 at shoe soles so shoes lock flat onto floor shadow
    float nyAboveShoes = clamp((uv.y - uShoeSoleNorm) / max(0.2, 1.0 - uShoeSoleNorm), 0.0, 1.0);
    float footAnchorTaper = min(1.0, nyAboveShoes / 0.08);
    // Genuine 2.5D silhouette cushion extrusion + facial/garment micro-relief along +Z
    float extrude = silDepth * uDepthScale + (lumaDetail - 0.5) * uDepthScale * 0.14 * silDepth;
    pos.z += (extrude + uLayerOffset * max(0.25, uDepthScale * 4.5)) * footAnchorTaper;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAGMENT_25D_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uDepthMap;
  uniform vec3 uKeyColor;
  uniform int uKeyMode;
  uniform float uChromaEnabled;
  uniform float uTolerance;
  uniform float uSmoothness;
  uniform float uCleanCorners;
  uniform float uDepthScale;
  uniform float uLayerTint;
  uniform float uIsShadow;
  varying vec2 vUv;
  varying float vDepth;

  float evalKeyAlpha(vec3 col, vec2 uv) {
    if (uChromaEnabled < 0.5) return 1.0;

    // Suppress isolated corner generator logos/watermarks outside central subject corridor
    if (uCleanCorners > 0.5) {
      bool inBotRight = uv.x > 0.84 && uv.y < 0.18;
      bool inBotLeft  = uv.x < 0.16 && uv.y < 0.16;
      bool inTopRight = uv.x > 0.84 && uv.y > 0.88;
      if (inBotRight || inBotLeft || inTopRight) {
        return 0.0;
      }
    }

    float maxRB = max(col.r, col.b);
    float dist = length(col - uKeyColor);

    if (uKeyMode == 1) {
      // Perceptual green screen + corner-calibrated distance (handles #00ff00, Veo #37a556, dark #033b20 & under-leg shadows)
      float greenExcess = col.g - maxRB;
      float greenPurity = greenExcess / max(col.g, 0.05);
      float tolCut = max(0.11, 0.27 - uTolerance * 0.34);
      float feather = max(0.04, uSmoothness * 0.45);
      float excessGate = smoothstep(0.018, 0.055, greenExcess);
      float purityKey = smoothstep(tolCut, tolCut + feather, greenPurity) * excessGate;

      float colorKey = 1.0 - smoothstep(uTolerance * 0.56, uTolerance * 0.56 + max(0.08, uSmoothness * 0.7), dist);
      float isGreenish = smoothstep(0.045, 0.095, greenExcess);
      float keyStrength = max(purityKey, colorKey * isGreenish);
      return clamp(1.0 - keyStrength, 0.0, 1.0);
    }

    if (uKeyMode == 2) {
      float blueExcess = col.b - max(col.r, col.g);
      float bluePurity = blueExcess / max(col.b, 0.05);
      float tolCut = max(0.11, 0.27 - uTolerance * 0.34);
      float purityKey = smoothstep(tolCut, tolCut + max(0.04, uSmoothness * 0.45), bluePurity) * smoothstep(0.02, 0.06, blueExcess);
      float colorKey = 1.0 - smoothstep(uTolerance * 0.62, uTolerance * 0.62 + max(0.08, uSmoothness * 0.7), dist);
      return clamp(1.0 - max(purityKey, colorKey * step(0.02, blueExcess)), 0.0, 1.0);
    }

    float bgKey = 1.0 - smoothstep(uTolerance * 0.45, uTolerance * 0.45 + max(0.06, uSmoothness * 0.55), dist);
    return clamp(1.0 - bgKey, 0.0, 1.0);
  }

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    vec3 col = tex.rgb;
    float alpha = evalKeyAlpha(col, vUv);
    if (alpha < 0.03) discard;

    if (uIsShadow > 0.5) {
      // Soft feather across silhouette depth & height so cast shadow blends naturally on the floor
      float softMask = smoothstep(0.03, 0.34, vDepth) * alpha;
      float heightFade = mix(0.32, 0.02, smoothstep(0.0, 0.85, vUv.y));
      gl_FragColor = vec4(0.0, 0.0, 0.0, softMask * heightFade);
      return;
    }

    // Spill suppression so skin, hair & white garments have zero green/yellow outline
    if (uChromaEnabled > 0.5) {
      if (uKeyMode == 1) {
        float maxRB = max(col.r, col.b);
        if (col.g > maxRB) {
          float spill = col.g - maxRB;
          float edgeMask = smoothstep(0.98, 0.12, alpha);
          col.g = mix(col.g, maxRB + min(spill * 0.12, 0.005), clamp(edgeMask + 0.65, 0.0, 1.0));
        }
      } else if (uKeyMode == 2) {
        float maxRG = max(col.r, col.g);
        if (col.b > maxRG) {
          col.b = mix(col.b, maxRG + 0.01, 0.65);
        }
      }
    }

    // Derive 3D surface normals from live 2.5D depth gradients for directional light + holographic rim
    vec2 stepUv = vec2(1.0 / 48.0, 1.0 / 72.0);
    float dL = texture2D(uDepthMap, vUv - vec2(stepUv.x, 0.0)).r;
    float dR = texture2D(uDepthMap, vUv + vec2(stepUv.x, 0.0)).r;
    float dD = texture2D(uDepthMap, vUv - vec2(0.0, stepUv.y)).r;
    float dU = texture2D(uDepthMap, vUv + vec2(0.0, stepUv.y)).r;
    float bump = uDepthScale * 5.2;
    vec3 norm = normalize(vec3((dL - dR) * bump, (dD - dU) * bump, 1.0));

    vec3 keyLightDir = normalize(vec3(0.32, 0.55, 0.78));
    float diff = clamp(dot(norm, keyLightDir), 0.25, 1.0);
    float rim = pow(clamp(1.0 - norm.z, 0.0, 1.0), 1.8) * clamp(uDepthScale * 5.0, 0.0, 1.0);
    float lighting = mix(1.0, 0.88 + 0.18 * diff, clamp(uDepthScale * 5.0, 0.0, 1.0));

    vec3 finalCol = col * lighting * uLayerTint;
    float finalAlpha = alpha;
    if (uLayerTint > 0.85) {
      // Subtle sculpted rim highlight on front relief curves
      finalCol += vec3(0.06, 0.10, 0.12) * rim * 0.45;
    } else {
      // Deeper ambient-occluded side thickness strictly inside foreground edge (no dark shoulder caps)
      finalCol *= 0.86;
      finalAlpha *= smoothstep(0.04, 0.20, vDepth);
      if (finalAlpha < 0.04) discard;
    }

    gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), finalAlpha);
  }
`;

export default function ChromaVideoAR({
  videoSrc,
  imageSrc,
  keyColor = '#00ff00',
  initialTolerance = 0.42,
  initialSmoothness = 0.16,
  initialDepth25D = 0.78,
  initialCleanCornerLogo = true,
  initialScale = 1.0,
  initialHeightCm = 170,
  initialOrientationMode = 'auto',
  initialFloorOffset = 0,
  chromaEnabled = true,
  autoPlay = true,
  loop = true,
  autoOpenCamera = true,
  enablePhotoCapture = true,
  enableVideoRecord = true,
  embeddedPreview = false,
  title = '2.5D Spatial Video AR',
  brandColor = '#10b981',
}: ChromaVideoARProps) {
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const recorderRef = useRef<ARVideoRecorderHandle | null>(null);
  const autoCamTriedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraNeedsTap, setCameraNeedsTap] = useState(false);
  const [tolerance, setTolerance] = useState(initialTolerance);
  const [smoothness, setSmoothness] = useState(initialSmoothness);
  const [depth25D, setDepth25D] = useState(initialDepth25D);
  const [cleanCorners, setCleanCorners] = useState(initialCleanCornerLogo);
  const adminFixedScale = Math.max(0.35, Math.min(1.65, initialHeightCm / 170)) * initialScale;
  const [scale, setScale] = useState(adminFixedScale);
  const xrHud = useRef<HTMLDivElement>(null);
  const [orientationMode, setOrientationMode] = useState<AROrientationMode>(initialOrientationMode);
  const [floorOffset, setFloorOffset] = useState(initialFloorOffset);
  const [isWallPinned, setIsWallPinned] = useState(false);
  const [gyroFollowsRoom, setGyroFollowsRoom] = useState(false);
  const [xrSupported, setXrSupported] = useState(false);
  const [isWebXRActive, setIsWebXRActive] = useState(false);
  const [isIOSDevice, setIsIOSDevice] = useState(false);
  const [lightEstActive, setLightEstActive] = useState(false);
  const [detectedShapeLabel, setDetectedShapeLabel] = useState('Auto Shape');
  const [placeXZ, setPlaceXZ] = useState({ x: 0, z: 0 });
  const [rotY, setRotY] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [detectedModeLabel, setDetectedModeLabel] = useState('Auto 2.5D Depth');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [savedMedia, setSavedMedia] = useState<ARSavedMedia | null>(null);

  const paramsRef = useRef({
    tolerance: initialTolerance,
    smoothness: initialSmoothness,
    depth25D: initialDepth25D,
    cleanCorners: initialCleanCornerLogo,
    chromaEnabled,
    scale: initialScale,
    orientationMode: initialOrientationMode as AROrientationMode,
    floorOffset: initialFloorOffset,
    isWallPinned: true,
    x: 0,
    z: 0,
    rotY: 0,
    isCameraActive: false,
  });

  const gyroTiltRef = useRef({ yaw: 0, pitch: 0 });
  const rawOrientRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const smoothBetaRef = useRef<number>(72);
  const wallAnchorRef = useRef<{ alpha: number; beta: number } | null>(null);
  const anchorQuatInvRef = useRef<THREE.Quaternion | null>(null);
  const smoothCamQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const prevRawQuatRef = useRef<THREE.Quaternion | null>(null);
  const currentWScaleRef = useRef(1.0);
  const xrStartRef = useRef<(() => Promise<void>) | null>(null);
  const isCameraActiveRef = useRef(false);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; angle: number; scale: number; rotY: number } | null>(null);
  const recalibrateTriggerRef = useRef(0);

  useEffect(() => {
    paramsRef.current.tolerance = tolerance;
    paramsRef.current.smoothness = smoothness;
    paramsRef.current.depth25D = depth25D;
    paramsRef.current.cleanCorners = cleanCorners;
    paramsRef.current.chromaEnabled = chromaEnabled;
    paramsRef.current.scale = scale;
    paramsRef.current.orientationMode = orientationMode;
    paramsRef.current.floorOffset = floorOffset;
    paramsRef.current.isWallPinned = isWallPinned && gyroFollowsRoom;
    paramsRef.current.x = placeXZ.x;
    paramsRef.current.z = placeXZ.z;
    paramsRef.current.rotY = rotY;
    paramsRef.current.isCameraActive = isCameraActive;
    isCameraActiveRef.current = isCameraActive;
  }, [tolerance, smoothness, depth25D, cleanCorners, chromaEnabled, scale, orientationMode, floorOffset, isWallPinned, gyroFollowsRoom, placeXZ, rotY, isCameraActive]);

  useEffect(() => {
    setOrientationMode(initialOrientationMode);
  }, [initialOrientationMode]);

  useEffect(() => {
    setFloorOffset(initialFloorOffset);
  }, [initialFloorOffset]);

  useEffect(() => {
    setDepth25D(initialDepth25D);
  }, [initialDepth25D]);

  useEffect(() => {
    setCleanCorners(initialCleanCornerLogo);
  }, [initialCleanCornerLogo]);

  useEffect(() => {
    setTolerance(initialTolerance);
  }, [initialTolerance]);

  useEffect(() => {
    setSmoothness(initialSmoothness);
  }, [initialSmoothness]);

  useEffect(() => {
    recalibrateTriggerRef.current += 1;
    if (typeof navigator !== 'undefined') {
      setIsIOSDevice(/iPhone|iPad|iPod/i.test(navigator.userAgent || ''));
    }
  }, [videoSrc, imageSrc, keyColor]);

  // Gyroscope 2.5D Parallax + Spatial World-Space Wall Pinning in Live Camera Mode
  useEffect(() => {
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      gyroTiltRef.current.yaw = THREE.MathUtils.clamp((e.gamma || 0) * 0.008, -0.35, 0.35);
      gyroTiltRef.current.pitch = THREE.MathUtils.clamp(((e.beta || 55) - 55) * 0.005, -0.22, 0.22);
      rawOrientRef.current = {
        alpha: e.alpha ?? 0,
        beta: e.beta ?? 75,
        gamma: e.gamma ?? 0,
      };
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, []);

  const pinWallHere = async () => {
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function'
    ) {
      try {
        await (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
      } catch {
        // ignore denied permission
      }
    }
    wallAnchorRef.current = rawOrientRef.current
      ? { alpha: rawOrientRef.current.alpha, beta: rawOrientRef.current.beta }
      : null;
    anchorQuatInvRef.current = null;
    prevRawQuatRef.current = null;
    setIsWallPinned(true);
    setPlaceXZ({ x: 0, z: 0 });
    setRotY(0);
    toast.success('Billboard pinned to this wall!');
  };

  useEffect(() => {
    const xrNav = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (xrNav?.isSessionSupported) {
      xrNav.isSessionSupported('immersive-ar').then((ok) => setXrSupported(Boolean(ok))).catch(() => {});
    }
  }, []);

  // Main Three.js WebGL 2.5D Volumetric Video Engine
  useEffect(() => {
    const container = stageContainerRef.current;
    const video = videoRef.current;
    if (!container || !video) return;

    let disposed = false;
    let rafId = 0;

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 540;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    webglCanvasRef.current = renderer.domElement;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.9);
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(1.6, 3.4, 2.2);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);

    const aspect = width / Math.max(1, height);
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.05, 40);
    const camZ = aspect < 0.65 ? 3.75 : aspect < 1.0 ? 3.40 : 3.15;
    camera.position.set(0, 1.38, camZ);
    threeCameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.84, 0);
    controls.minDistance = 1.25;
    controls.maxDistance = 4.6;
    controls.minPolarAngle = 0.45;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.minAzimuthAngle = -1.15;
    controls.maxAzimuthAngle = 1.15;
    controls.enablePan = false;

    // 3D Ground Grid & Hologram Floor Ring (hidden when real floor camera feed is active)
    const studioFloorGroup = new THREE.Group();
    const grid = new THREE.GridHelper(5.5, 16, new THREE.Color(brandColor), 0x1e293b);
    grid.position.y = 0.001;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    studioFloorGroup.add(grid);

    const ringGeo = new THREE.RingGeometry(0.32, 0.36, 48).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(brandColor),
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.003;
    studioFloorGroup.add(ringMesh);
    scene.add(studioFloorGroup);

    // Live Video or Static Image Texture + 48x72 Distance-Transform Depth Texture
    const videoTex = new THREE.VideoTexture(video);
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;
    videoTex.colorSpace = THREE.NoColorSpace;

    let imgEl: HTMLImageElement | null = null;
    let imageTex: THREE.Texture | null = null;
    let imageReady = false;
    if (imageSrc) {
      imgEl = new Image();
      imgEl.crossOrigin = 'anonymous';
      imageTex = new THREE.Texture(imgEl);
      imageTex.minFilter = THREE.LinearFilter;
      imageTex.magFilter = THREE.LinearFilter;
      imageTex.colorSpace = THREE.NoColorSpace;
      imgEl.onload = () => {
        imageReady = true;
        if (imageTex) imageTex.needsUpdate = true;
        recalibrateTriggerRef.current += 1;
      };
      imgEl.src = imageSrc;
    }
    const activeMediaTex: THREE.Texture = imageTex || videoTex;

    const depthBytes = new Uint8Array(DEPTH_W * DEPTH_H * 4);
    for (let i = 0; i < DEPTH_W * DEPTH_H; i++) {
      depthBytes[i * 4] = 160;
      depthBytes[i * 4 + 1] = 128;
      depthBytes[i * 4 + 2] = 0;
      depthBytes[i * 4 + 3] = 255;
    }
    const depthTex = new THREE.DataTexture(depthBytes, DEPTH_W, DEPTH_H, THREE.RGBAFormat);
    depthTex.minFilter = THREE.LinearFilter;
    depthTex.magFilter = THREE.LinearFilter;
    depthTex.needsUpdate = true;

    const parseHexRgb = (hexStr: string): THREE.Vector3 => {
      const h = hexStr.replace('#', '');
      if (h.length === 6) {
        return new THREE.Vector3(
          parseInt(h.slice(0, 2), 16) / 255,
          parseInt(h.slice(2, 4), 16) / 255,
          parseInt(h.slice(4, 6), 16) / 255
        );
      }
      return new THREE.Vector3(0, 1, 0);
    };

    const makeLayerMaterial = (opts: { offset: number; expand: number; tint: number; shadow: boolean }) =>
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: !opts.shadow && opts.tint > 0.9,
        uniforms: {
          uMap: { value: activeMediaTex },
          uDepthMap: { value: depthTex },
          uKeyColor: { value: parseHexRgb(keyColor) },
          uKeyMode: { value: 1 },
          uChromaEnabled: { value: chromaEnabled ? 1.0 : 0.0 },
          uTolerance: { value: paramsRef.current.tolerance },
          uSmoothness: { value: paramsRef.current.smoothness },
          uCleanCorners: { value: paramsRef.current.cleanCorners ? 1.0 : 0.0 },
          uDepthScale: { value: paramsRef.current.depth25D * 0.20 },
          uLayerOffset: { value: opts.offset },
          uLayerExpand: { value: opts.expand },
          uLayerTint: { value: opts.tint },
          uIsShadow: { value: opts.shadow ? 1.0 : 0.0 },
          uShoeSoleNorm: { value: 0.05 },
        },
        vertexShader: VERTEX_25D_SHADER,
        fragmentShader: FRAGMENT_25D_SHADER,
      });

    // Build Character Placement Anchor on Y=0 Floor
    const charAnchor = new THREE.Group();
    scene.add(charAnchor);

    // Sub-group adjusted vertically so measured shoe bottom always touches Y=0
    const modelGroup = new THREE.Group();
    charAnchor.add(modelGroup);

    const charHeightM = 1.70;
    const planeGeo = new THREE.PlaneGeometry(1.0, charHeightM, 56, 84);
    planeGeo.translate(0, charHeightM * 0.5, 0);

    // 3 Volumetric Layers: Front 2.5D Sculpted Mesh + 2 Recessed Side-Thickness Shells
    const frontMat = makeLayerMaterial({ offset: 0.0, expand: 1.0, tint: 1.0, shadow: false });
    const midShellMat = makeLayerMaterial({ offset: -0.008, expand: 0.996, tint: 0.78, shadow: false });
    const backShellMat = makeLayerMaterial({ offset: -0.016, expand: 0.992, tint: 0.58, shadow: false });

    const frontMesh = new THREE.Mesh(planeGeo, frontMat);
    const midShellMesh = new THREE.Mesh(planeGeo, midShellMat);
    const backShellMesh = new THREE.Mesh(planeGeo, backShellMat);
    modelGroup.add(backShellMesh);
    modelGroup.add(midShellMesh);
    modelGroup.add(frontMesh);

    // Slim 3D Metallic Bezel Frame + Wall Contact Drop-Shadow for Wall-Mounted Video Billboard mode
    const billboardFrameGeo = new THREE.BoxGeometry(1.0, charHeightM, 0.032);
    billboardFrameGeo.translate(0, charHeightM * 0.5, -0.022);
    const billboardFrameMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const billboardFrameMesh = new THREE.Mesh(billboardFrameGeo, billboardFrameMat);
    billboardFrameMesh.visible = false;
    modelGroup.add(billboardFrameMesh);

    const wShadCanvas = document.createElement('canvas');
    wShadCanvas.width = 128;
    wShadCanvas.height = 128;
    const wShadCtx = wShadCanvas.getContext('2d')!;
    wShadCtx.clearRect(0, 0, 128, 128);
    wShadCtx.filter = 'blur(10px)';
    wShadCtx.fillStyle = 'rgba(0,0,0,0.68)';
    wShadCtx.fillRect(16, 16, 96, 96);
    const wallShadowTex = new THREE.CanvasTexture(wShadCanvas);
    const wallShadowGeo = new THREE.PlaneGeometry(1.0, charHeightM);
    wallShadowGeo.translate(0, charHeightM * 0.5, -0.044);
    const wallShadowMat = new THREE.MeshBasicMaterial({
      map: wallShadowTex,
      transparent: true,
      depthWrite: false,
    });
    const wallShadowMesh = new THREE.Mesh(wallShadowGeo, wallShadowMat);
    wallShadowMesh.visible = false;
    modelGroup.add(wallShadowMesh);

    // 4-Tier Dual-Foot Contact Shadow (AO Umbra) + Floor Shadow Catcher (y = 0)
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.ShadowMaterial({ opacity: 0.32 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    const aoTex = createDualFootGroundShadowTexture();
    const aoGeo = new THREE.PlaneGeometry(1.95, 1.55).rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.94, depthWrite: false });
    const aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.set(0, 0.001, 0.08);
    charAnchor.add(aoMesh);

    // Subtle AR Floor-Touch Contact Ring (helps anchor feet/base visually onto physical floor)
    const contactRingGeo = new THREE.RingGeometry(0.32, 0.36, 48);
    contactRingGeo.rotateX(-Math.PI / 2);
    const contactRingMat = new THREE.MeshBasicMaterial({
      color: brandColor,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const contactRingMesh = new THREE.Mesh(contactRingGeo, contactRingMat);
    contactRingMesh.visible = false;
    contactRingMesh.position.set(0, 0.002, 0);
    charAnchor.add(contactRingMesh);

    const shadowPlaneGeo = new THREE.PlaneGeometry(1.0, charHeightM, 12, 16);
    shadowPlaneGeo.translate(0, charHeightM * 0.5, 0);
    const shadowMat = makeLayerMaterial({ offset: 0, expand: 1.0, tint: 1.0, shadow: true });
    const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2 + 0.04;
    shadowMesh.rotation.z = 0.24;
    shadowMesh.scale.set(1.0, 0.58, 1.0);
    shadowMesh.position.set(0.05, 0.005, -0.02);
    charAnchor.add(shadowMesh);

    // Scratch buffers for zero-GC 48x72 Distance Transform + auto backdrop detection
    const aCanvas = document.createElement('canvas');
    aCanvas.width = DEPTH_W;
    aCanvas.height = DEPTH_H;
    const aCtx = aCanvas.getContext('2d', { willReadFrequently: true })!;
    const fgMask = new Uint8Array(DEPTH_W * DEPTH_H);
    const edt = new Float32Array(DEPTH_W * DEPTH_H);
    const edtSmooth = new Float32Array(DEPTH_W * DEPTH_H);
    const lumBuf = new Float32Array(DEPTH_W * DEPTH_H);

    let lastCalibTrigger = -1;
    let calibratedVideoSrc = '';
    let measuredKeyMode = 1;
    let measuredKeyVec = parseHexRgb(keyColor);
    let lastDepthMs = 0;
    let smoothedMinY = 0.08;
    let smoothedMaxY = 0.95;
    let smoothedMinX = 0.22;
    let smoothedMaxX = 0.78;
    let boundsInitialized = false;

    // Pre-allocated Quaternions for gimbal-lock-free smooth room/wall tracking
    const devEuler = new THREE.Euler();
    const devQuat = new THREE.Quaternion();
    const qScreenOffset = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    const qBaseLook = new THREE.Quaternion();
    const qRel = new THREE.Quaternion();
    const qTargetCam = new THREE.Quaternion();

    const allMats = [frontMat, midShellMat, backShellMat, shadowMat];

    const runAnalysis = (forceColorCalib: boolean): boolean => {
      const mw = imageSrc ? (imgEl?.naturalWidth || 0) : video.videoWidth;
      const mh = imageSrc ? (imgEl?.naturalHeight || 0) : video.videoHeight;
      const ready = imageSrc ? imageReady && mw > 0 && mh > 0 : mw > 0 && mh > 0 && video.readyState >= 2;
      if (!ready) return false;
      aCtx.drawImage(imageSrc && imgEl ? imgEl : video, 0, 0, DEPTH_W, DEPTH_H);
      const px = aCtx.getImageData(0, 0, DEPTH_W, DEPTH_H).data;

      // Update mesh aspect & natural orientation (vertical standing vs horizontal standee vs flat-on-floor)
      const aspect = mw / mh;
      const isWide = aspect >= 1.12;
      const oriMode = paramsRef.current.orientationMode;
      const effOri =
        oriMode === 'auto'
          ? isWide
            ? 'horizontal-stand'
            : 'vertical'
          : oriMode;

      const shapeLabel =
        effOri === 'wall-billboard'
          ? 'Wall Billboard'
          : effOri === 'horizontal-flat'
            ? 'Flat Floor'
            : isWide
              ? 'Horizontal'
              : 'Vertical';
      setDetectedShapeLabel(shapeLabel);

      const activeHeight =
        effOri === 'wall-billboard'
          ? isWide
            ? 1.05
            : 1.48
          : effOri === 'horizontal-flat'
            ? isWide
              ? 1.05
              : 1.5
            : effOri === 'horizontal-stand'
              ? 1.05
              : charHeightM;
      const hRatio = activeHeight / charHeightM;
      const wScale = aspect * activeHeight;
      frontMesh.scale.set(wScale, hRatio, 1);
      midShellMesh.scale.set(wScale, hRatio, 1);
      backShellMesh.scale.set(wScale, hRatio, 1);
      billboardFrameMesh.scale.set(wScale + 0.055, hRatio + 0.032, 1);
      wallShadowMesh.scale.set(wScale + 0.20, hRatio + 0.14, 1);
      wallShadowMesh.position.set(0.015, -0.015, 0);
      shadowMesh.scale.set(wScale * 1.05, 0.58 * hRatio, 1.0);
      currentWScaleRef.current = wScale;

      if (forceColorCalib) {
        const rs: number[] = [];
        const gs: number[] = [];
        const bs: number[] = [];
        let greenVotes = 0;
        let blueVotes = 0;
        let samples = 0;

        for (let y = 0; y < DEPTH_H; y++) {
          for (let x = 0; x < DEPTH_W; x++) {
            const isBorder = y <= 1 || y >= DEPTH_H - 2 || x <= 1 || x >= DEPTH_W - 2;
            if (!isBorder) continue;
            const i = (y * DEPTH_W + x) * 4;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            rs.push(r); gs.push(g); bs.push(b);
            samples++;
            if (g > Math.max(r, b) + 10) greenVotes++;
            else if (b > Math.max(r, g) + 12) blueVotes++;
          }
        }
        rs.sort((a, b) => a - b);
        gs.sort((a, b) => a - b);
        bs.sort((a, b) => a - b);
        const mid = Math.floor(samples * 0.5);
        const kr = (rs[mid] ?? 0) / 255;
        const kg = (gs[mid] ?? 255) / 255;
        const kb = (bs[mid] ?? 0) / 255;

        // If video frame has not decoded yet (all-black border), retry calibration on next tick
        if (kr + kg + kb < 0.04) {
          return false;
        }

        if (greenVotes / Math.max(1, samples) > 0.35) {
          measuredKeyMode = 1;
          measuredKeyVec.set(kr, kg, kb);
          setDetectedModeLabel('Auto Green-Screen + 2.5D');
        } else if (blueVotes / Math.max(1, samples) > 0.35) {
          measuredKeyMode = 2;
          measuredKeyVec.set(kr, kg, kb);
          setDetectedModeLabel('Auto Blue-Screen + 2.5D');
        } else {
          measuredKeyMode = 3;
          measuredKeyVec.set(kr, kg, kb);
          setDetectedModeLabel('Auto Studio Key + 2.5D');
        }
      }

      // Compute foreground mask + Euclidean Distance Transform + Head-to-Shoe boundary detection
      const rowFgCount = new Int16Array(DEPTH_H);
      const colFgCount = new Int16Array(DEPTH_W);
      let solidCount = 0;
      const cleanCorn = paramsRef.current.cleanCorners;
      const tol = paramsRef.current.tolerance;

      for (let y = 0; y < DEPTH_H; y++) {
        for (let x = 0; x < DEPTH_W; x++) {
          const pIdx = y * DEPTH_W + x;
          const o = pIdx * 4;
          const r = px[o] / 255;
          const g = px[o + 1] / 255;
          const b = px[o + 2] / 255;
          lumBuf[pIdx] = 0.299 * r + 0.587 * g + 0.114 * b;

          // Canvas Y=0 is top, Canvas Y=DEPTH_H-1 is bottom (UV v = 1 - y/H)
          const u = x / (DEPTH_W - 1);
          const v = 1 - y / (DEPTH_H - 1);
          let isBg = false;
          if (paramsRef.current.chromaEnabled) {
            if (cleanCorn && ((u > 0.84 && v < 0.18) || (u < 0.16 && v < 0.16) || (u > 0.84 && v > 0.88))) {
              isBg = true;
            } else if (measuredKeyMode === 1) {
              const ex = g - Math.max(r, b);
              const pur = ex / Math.max(g, 0.05);
              const dr = r - measuredKeyVec.x, dg = g - measuredKeyVec.y, db = b - measuredKeyVec.z;
              const dist = Math.sqrt(dr * dr + dg * dg + db * db);
              isBg = (ex > 0.025 && pur > Math.max(0.11, 0.25 - tol * 0.32)) || (ex > 0.015 && dist < tol * 0.72);
            } else if (measuredKeyMode === 2) {
              const ex = b - Math.max(r, g);
              const pur = ex / Math.max(b, 0.05);
              isBg = ex > 0.03 && pur > Math.max(0.12, 0.25 - tol * 0.32);
            } else {
              const dr = r - measuredKeyVec.x, dg = g - measuredKeyVec.y, db = b - measuredKeyVec.z;
              isBg = Math.sqrt(dr * dr + dg * dg + db * db) < tol * 0.52;
            }
          }
          fgMask[pIdx] = isBg ? 0 : 1;
          edt[pIdx] = isBg ? 0 : 999;
          if (!isBg) {
            solidCount++;
            rowFgCount[y]++;
            colFgCount[x]++;
          }
        }
      }

      // Layer 1: Exact Head-to-Shoe pixel boundary detection (minY..maxY, minX..maxX)
      const minHeadRowSolid = Math.max(2, Math.round(DEPTH_W * 0.03));
      const minFootRowSolid = Math.max(2, Math.round(DEPTH_W * 0.01));
      const minColSolid = Math.max(2, Math.round(DEPTH_H * 0.025));

      let minYRow = -1;
      let maxYRow = -1;
      for (let y = 0; y < DEPTH_H; y++) {
        if (minYRow === -1 && rowFgCount[y] >= minHeadRowSolid) {
          minYRow = y;
        }
        if (rowFgCount[y] >= minFootRowSolid) {
          maxYRow = y;
        }
      }
      let minXCol = DEPTH_W - 1;
      let maxXCol = 0;
      for (let x = 3; x < DEPTH_W - 3; x++) {
        if (colFgCount[x] >= minColSolid) {
          if (x < minXCol) minXCol = x;
          if (x > maxXCol) maxXCol = x;
        }
      }

      const hasSubject = solidCount > DEPTH_W * DEPTH_H * 0.02 && minYRow !== -1 && maxYRow > minYRow && maxXCol > minXCol;
      if (hasSubject) {
        const fMinY = minYRow / DEPTH_H;
        const fMaxY = maxYRow / DEPTH_H;
        const fMinX = minXCol / DEPTH_W;
        const fMaxX = maxXCol / DEPTH_W;
        if (!boundsInitialized || Math.abs(fMaxY - smoothedMaxY) > 0.08) {
          smoothedMinY = fMinY;
          smoothedMaxY = fMaxY;
          smoothedMinX = fMinX;
          smoothedMaxX = fMaxX;
          boundsInitialized = true;
        } else {
          smoothedMinY = smoothedMinY * 0.82 + fMinY * 0.18;
          smoothedMaxY = smoothedMaxY * 0.82 + fMaxY * 0.18;
          smoothedMinX = smoothedMinX * 0.82 + fMinX * 0.18;
          smoothedMaxX = smoothedMaxX * 0.82 + fMaxX * 0.18;
        }
      }

      const clampedMinY = Math.max(0.0, Math.min(0.45, smoothedMinY));
      const clampedMaxY = Math.max(0.55, Math.min(1.0, smoothedMaxY));
      const shoeSoleNorm = Math.max(0, Math.min(0.25, 1.0 - clampedMaxY));
      for (const m of [frontMat, midShellMat, backShellMat, shadowMat]) {
        m.uniforms.uShoeSoleNorm.value = shoeSoleNorm;
      }

      // Snap actual shoe/base row onto floor Y=0, flat on floor, or flush on wall billboard
      if (effOri === 'wall-billboard') {
        modelGroup.rotation.x = 0;
        modelGroup.position.set(0, 0.22 + paramsRef.current.floorOffset, 0);
        billboardFrameMesh.visible = true;
        wallShadowMesh.visible = true;
        aoMesh.visible = false;
        shadowMesh.visible = false;
        contactRingMesh.visible = false;
      } else if (effOri === 'horizontal-flat') {
        billboardFrameMesh.visible = false;
        wallShadowMesh.visible = false;
        aoMesh.visible = true;
        contactRingMesh.visible = true;
        modelGroup.rotation.x = -Math.PI / 2;
        modelGroup.position.set(0, 0.018 + paramsRef.current.floorOffset, activeHeight * 0.5);
        aoMesh.scale.set(Math.max(0.75, wScale * 1.05), Math.max(0.75, activeHeight * 1.4), 1);
        aoMesh.position.set(0, 0.003, 0);
        shadowMesh.visible = false;
        contactRingMesh.scale.setScalar(Math.max(1.0, Math.max(wScale, activeHeight) * 1.35));
      } else {
        billboardFrameMesh.visible = false;
        wallShadowMesh.visible = false;
        aoMesh.visible = true;
        contactRingMesh.visible = false;
        modelGroup.rotation.x = 0;
        if (boundsInitialized && paramsRef.current.chromaEnabled) {
          // Layer 2: Empty bottom padding shift so shoes sit at EXACT y = 0.000m,
          // and center shoes horizontally over dual-foot shadow (x = 0, z = 0)
          const bottomEmptyPaddingFrac = Math.max(0.0, 1.0 - clampedMaxY);
          const yOffset = -bottomEmptyPaddingFrac * activeHeight;
          const subjectCenterX = (smoothedMinX + smoothedMaxX) * 0.5;
          const xOffset = -(subjectCenterX - 0.5) * wScale;
          modelGroup.position.set(xOffset, yOffset + paramsRef.current.floorOffset, 0);
        } else {
          modelGroup.position.set(0, paramsRef.current.floorOffset, 0);
        }
        const footSpanFrac = Math.max(0.24, smoothedMaxX - smoothedMinX);
        const footWidthM = Math.max(0.42, wScale * footSpanFrac * 1.15);
        aoMesh.scale.set(Math.max(0.75, footWidthM), Math.max(0.68, footWidthM * 0.82), 1);
        aoMesh.position.set(0, 0.001, 0.08);
        shadowMesh.visible = true;
      }

      // 2-Pass Chamfer Euclidean Distance Transform across foreground silhouette
      for (let y = 0; y < DEPTH_H; y++) {
        for (let x = 0; x < DEPTH_W; x++) {
          const i = y * DEPTH_W + x;
          if (fgMask[i] === 0) continue;
          let d = edt[i];
          if (x > 0) d = Math.min(d, edt[i - 1] + 1);
          if (y > 0) d = Math.min(d, edt[i - DEPTH_W] + 1);
          if (x > 0 && y > 0) d = Math.min(d, edt[i - DEPTH_W - 1] + 1.414);
          if (x < DEPTH_W - 1 && y > 0) d = Math.min(d, edt[i - DEPTH_W + 1] + 1.414);
          edt[i] = d;
        }
      }
      let maxD = 1;
      for (let y = DEPTH_H - 1; y >= 0; y--) {
        for (let x = DEPTH_W - 1; x >= 0; x--) {
          const i = y * DEPTH_W + x;
          if (fgMask[i] === 0) continue;
          let d = edt[i];
          if (x < DEPTH_W - 1) d = Math.min(d, edt[i + 1] + 1);
          if (y < DEPTH_H - 1) d = Math.min(d, edt[i + DEPTH_W] + 1);
          if (x < DEPTH_W - 1 && y < DEPTH_H - 1) d = Math.min(d, edt[i + DEPTH_W + 1] + 1.414);
          if (x > 0 && y < DEPTH_H - 1) d = Math.min(d, edt[i + DEPTH_W - 1] + 1.414);
          edt[i] = d;
          if (d > maxD) maxD = d;
        }
      }

      // Normalize to convex cylindrical profile + light blur for silky 2.5D curvature
      const normRef = Math.max(3.5, maxD * 0.68);
      for (let i = 0; i < DEPTH_W * DEPTH_H; i++) {
        edtSmooth[i] = fgMask[i] === 0 ? 0 : Math.sqrt(Math.min(1, edt[i] / normRef));
      }
      for (let y = 0; y < DEPTH_H; y++) {
        // Flip Y when writing to DataTexture so DataTexture row 0 aligns with OpenGL UV v=0 (bottom)
        const invY = DEPTH_H - 1 - y;
        for (let x = 0; x < DEPTH_W; x++) {
          const i = y * DEPTH_W + x;
          let sum = edtSmooth[i] * 2;
          let cnt = 2;
          if (x > 0) { sum += edtSmooth[i - 1]; cnt++; }
          if (x < DEPTH_W - 1) { sum += edtSmooth[i + 1]; cnt++; }
          if (y > 0) { sum += edtSmooth[i - DEPTH_W]; cnt++; }
          if (y < DEPTH_H - 1) { sum += edtSmooth[i + DEPTH_W]; cnt++; }
          const sm = sum / cnt;
          const outIdx = (invY * DEPTH_W + x) * 4;
          depthBytes[outIdx] = Math.min(255, Math.round(sm * 255));
          depthBytes[outIdx + 1] = Math.min(255, Math.round(lumBuf[i] * 255));
          depthBytes[outIdx + 2] = 0;
          depthBytes[outIdx + 3] = 255;
        }
      }
      depthTex.needsUpdate = true;
      return true;
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 480;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObs?.observe(container);

    const updateMedia = () => {
      if (disposed) return;
      const p = paramsRef.current;

      const activeSrc = imageSrc || videoSrc;
      const needCalib =
        recalibrateTriggerRef.current !== lastCalibTrigger ||
        calibratedVideoSrc !== activeSrc;

      const mediaReady = imageSrc ? imageReady : video.readyState >= 2;
      if (mediaReady) {
        const now = performance.now();
        if (needCalib || (!imageSrc && now - lastDepthMs > 85)) {
          const ok = runAnalysis(needCalib);
          if (ok) {
            lastCalibTrigger = recalibrateTriggerRef.current;
            calibratedVideoSrc = activeSrc;
          }
          lastDepthMs = now;
        }
      }

      const isWallMode = p.orientationMode === 'wall-billboard';
      const camZ = isWallMode && camera.aspect < 0.72 ? 2.85 : 2.55;
      const visibleWorldW = 2 * camZ * Math.tan((21 * Math.PI) / 180) * camera.aspect;
      const portraitFit =
        isWallMode && p.isCameraActive && currentWScaleRef.current > visibleWorldW * 0.88
          ? (visibleWorldW * 0.88) / currentWScaleRef.current
          : 1.0;

      for (const m of allMats) {
        m.uniforms.uKeyColor.value.copy(measuredKeyVec);
        m.uniforms.uKeyMode.value = measuredKeyMode;
        m.uniforms.uChromaEnabled.value = isWallMode ? 0.0 : p.chromaEnabled ? 1.0 : 0.0;
        m.uniforms.uTolerance.value = p.tolerance;
        m.uniforms.uSmoothness.value = p.smoothness;
        m.uniforms.uCleanCorners.value = isWallMode ? 0.0 : p.cleanCorners ? 1.0 : 0.0;
        m.uniforms.uDepthScale.value = isWallMode ? 0.0 : p.depth25D * 0.21;
      }

      const showThickness = !isWallMode && p.depth25D > 0.04;
      midShellMesh.visible = showThickness;
      backShellMesh.visible = !isWallMode && p.depth25D > 0.25;

      return { p, portraitFit, isWallMode, camZ };
    };
    const tick = () => {
      if (disposed) return;
      const media = updateMedia();
      if (!media) return;
      const { p, portraitFit, isWallMode, camZ } = media;
      charAnchor.position.set(p.x, 0, p.z);
      charAnchor.rotation.y = p.rotY;
      charAnchor.scale.setScalar(p.scale * portraitFit);

      studioFloorGroup.visible = !p.isCameraActive && !isWallMode;
      controls.enabled = !p.isCameraActive;

      if (p.isCameraActive) {
        const targetCamZ = isWallMode ? camZ : 2.75;
        // ar-code.com style: ONLY use heavily-smoothed phone tilt (beta) for natural floor perspective — never noisy alpha/gamma that makes the character run away!
        const rawB = rawOrientRef.current?.beta ?? 72;
        const clampedBeta = THREE.MathUtils.clamp(rawB, 30, 105);
        smoothBetaRef.current = smoothBetaRef.current * 0.90 + clampedBeta * 0.10;
        const tiltDelta = (75 - smoothBetaRef.current) * 0.012; // positive when tilting phone down toward floor

        if (isWallMode) {
          camera.position.set(0, 0.92 + tiltDelta * 0.35, targetCamZ);
          camera.lookAt(0, 0.92, 0);
        } else {
          // Character stands 100% straight upright on Y=0 floor; tilting phone down looks naturally onto the shoes & floor shadow
          camera.position.set(0, THREE.MathUtils.clamp(0.95 + tiltDelta * 0.85, 0.55, 1.55), targetCamZ);
          camera.lookAt(0, 0.82, 0);
        }
      } else {
        wallAnchorRef.current = null;
        anchorQuatInvRef.current = null;
        prevRawQuatRef.current = null;
        controls.update();
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    let activeSession: XRSession | undefined;
    let starting = false;
    xrStartRef.current = async () => {
      const hud = xrHud.current;
      if (!navigator.xr || !hud || starting || activeSession) return;
      starting = true;
      const resumeCamera = !!cameraVideoRef.current?.srcObject;
      let source: XRHitTestSource | undefined;
      let anchor: XRAnchor | undefined;
      let lightProbe: { addEventListener?: (e: string, cb: () => void) => void } | undefined;
      let closed = false;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(.085, .1, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({color: 0x19efae, side: THREE.DoubleSide})
      );
      const finish = () => {
        if (closed) return;
        closed = true;
        activeSession = undefined;
        starting = false;
        anchor?.delete();
        source?.cancel();
        scene.remove(ring);
        ring.geometry.dispose();
        ring.material.dispose();
        if (disposed) return;
        renderer.setAnimationLoop(null);
        renderer.xr.enabled = false;
        setLightEstActive(false);
        charAnchor.visible = shadowCatcher.visible = true;
        shadowCatcher.position.set(0,0,0);
        setIsWebXRActive(false);
        cancelAnimationFrame(rafId);
        handleResize();
        rafId = requestAnimationFrame(tick);
        if (resumeCamera) void startCameraStream({requestFs:false,silent:true});
      };
      try {
        if (cameraVideoRef.current?.srcObject) {
          (cameraVideoRef.current.srcObject as MediaStream).getTracks().forEach(t=>t.stop());
          cameraVideoRef.current.srcObject = null;
          setIsCameraActive(false);
        }
        const session = await navigator.xr.requestSession('immersive-ar', {
          requiredFeatures:['hit-test'], optionalFeatures:['anchors','dom-overlay','light-estimation'], domOverlay:{root:hud}
        });
        activeSession = session;
        session.addEventListener('end',finish,{once:true});
        if (disposed) { await session.end(); return; }
        cancelAnimationFrame(rafId);
        setIsWebXRActive(true);
        const reqLightProbe = (session as unknown as { requestLightProbe?: () => Promise<typeof lightProbe> }).requestLightProbe;
        if (reqLightProbe) {
          reqLightProbe.call(session).then((lp) => {
            if (!closed && !disposed && lp) {
              lightProbe = lp;
              setLightEstActive(true);
            }
          }).catch(() => {});
        }
        hud.textContent = 'Scan slowly for a surface';
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType('local');
        await renderer.xr.setSession(session);
        const space = renderer.xr.getReferenceSpace();
        const viewer = await session.requestReferenceSpace('viewer');
        if (!space || !session.requestHitTestSource) throw Error('Surface tracking unavailable');
        source = await session.requestHitTestSource({space:viewer});
        if (!source) throw Error("No hit-test source");
        if (closed || disposed) {source.cancel(); return;}
        camera.position.set(0,0,0);
        camera.quaternion.identity();
        controls.enabled = studioFloorGroup.visible = ring.visible = false;
        scene.add(ring);
        const wall = paramsRef.current.orientationMode === 'wall-billboard';
        let count = 0, placed = false, tapped = false, generation = 0;
        const origin = new THREE.Vector3(), normal = new THREE.Vector3();
        session.addEventListener('select',()=>{ tapped = ring.visible && !placed; });
        space.addEventListener('reset',()=>{
          if (!anchor) { generation++; placed = tapped = ring.visible = false; count = 0; }
        });
        renderer.setAnimationLoop((_time,frame)=>{
          if (!frame || !source || disposed || closed) return;
          updateMedia();
          if (lightProbe) {
            const getLightEst = (frame as unknown as {
              getLightEstimate?: (lp: typeof lightProbe) => {
                primaryLightDirection?: { x: number; y: number; z: number };
                primaryLightIntensity?: { x: number; y: number; z: number };
              } | null;
            }).getLightEstimate;
            const est = getLightEst?.call(frame, lightProbe);
            if (est?.primaryLightDirection) {
              dirLight.position.set(
                est.primaryLightDirection.x * 4,
                Math.max(1.5, est.primaryLightDirection.y * 4),
                est.primaryLightDirection.z * 4
              );
            }
            if (est?.primaryLightIntensity) {
              const lum = Math.max(0.4, Math.min(2.0, (est.primaryLightIntensity.x + est.primaryLightIntensity.y + est.primaryLightIntensity.z) / 3));
              dirLight.intensity = lum;
              hemiLight.intensity = 0.65 + lum * 0.25;
            }
          }
          const view = frame.getViewerPose(space);
          const tracking = !!view && !view.emulatedPosition && session.visibilityState === 'visible';
          ring.visible = false;
          let visible = tracking;
          if (!placed) {
            const hit = tracking ? frame.getHitTestResults(source)[0]?.getPose(space) : null;
            if (hit && view) {
              const pos = new THREE.Vector3().copy(hit.transform.position);
              const n = new THREE.Vector3(0,1,0).applyQuaternion(new THREE.Quaternion().copy(hit.transform.orientation));
              const direction = new THREE.Vector3().copy(view.transform.position).sub(pos);
              const valid = wall ? Math.abs(n.y)<.15 : n.y>.96 && direction.y>.08;
              if (!valid) count = 0;
              else {
                if (!count || origin.distanceTo(pos)>.05 || normal.dot(n)<.98) {
                  origin.copy(pos); normal.copy(n); count = 0;
                }
                origin.lerp(pos,.25);
                ring.visible = ++count >= 8;
                ring.position.copy(origin);
                ring.quaternion.copy(hit.transform.orientation);
                if (tapped && ring.visible) {
                  if (wall) direction.copy(n).multiplyScalar(n.dot(direction)<0?-1:1);
                  charAnchor.position.copy(origin);
                  charAnchor.rotation.y = Math.atan2(direction.x,direction.z);
                  placed = true;
                  ring.visible = false;
                  const version = generation;
                  const pose = new XRRigidTransform(origin,charAnchor.quaternion);
                  frame.createAnchor?.(pose,space).then(a=>{
                    if (closed || disposed || version!==generation) a.delete();
                    else anchor = a;
                  }).catch(()=>{}); // Local reference space still tracks position.
                }
              }
            } else count = 0;
          }
          tapped = false;
          if (anchor && tracking) {
            const pose = frame.getPose(anchor.anchorSpace,space);
            visible = !!pose;
            if (pose) {
              charAnchor.position.copy(pose.transform.position);
              charAnchor.rotation.y = new THREE.Euler().setFromQuaternion(
                new THREE.Quaternion().copy(pose.transform.orientation),'YXZ').y;
            }
          }
          charAnchor.visible = placed && visible;
          charAnchor.scale.setScalar(paramsRef.current.scale);
          shadowCatcher.visible = charAnchor.visible && !wall;
          shadowCatcher.position.copy(charAnchor.position);
          const hint = !visible ? 'Recovering tracking' : placed ? 'Placed' :
            ring.visible ? 'Tap to place' : wall ? 'Scan a wall' : 'Scan a floor or table';
          if (hud.textContent !== hint) hud.textContent = hint;
          renderer.render(scene,camera);
        });
      } catch (e) {
        await activeSession?.end().catch(()=>{});
        finish();
        if (!disposed) toast.error(e instanceof Error ? e.message : 'AR unavailable');
      }
    };

    return () => {
      xrStartRef.current = null;
      disposed = true;
      if (activeSession) {
        renderer.setAnimationLoop(null);
        void activeSession.end().catch(()=>{});
      }
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      planeGeo.dispose();
      billboardFrameGeo.dispose();
      billboardFrameMat.dispose();
      wallShadowGeo.dispose();
      wallShadowMat.dispose();
      wallShadowTex.dispose();
      aoGeo.dispose();
      aoMat.dispose();
      aoTex.dispose();
      contactRingGeo.dispose();
      contactRingMat.dispose();
      shadowPlaneGeo.dispose();
      allMats.forEach((m) => m.dispose());
      depthTex.dispose();
      videoTex.dispose();
      imageTex?.dispose();
      webglCanvasRef.current = null;
      renderer.dispose();
    };
  }, [brandColor, keyColor, chromaEnabled, videoSrc, imageSrc]);

  const startCameraStream = async (opts: { requestFs: boolean; silent: boolean }) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!opts.silent) {
        toast.error('Camera AR requires HTTPS! Please open the https:// link on your phone.');
      }
      return;
    }
    try {
      if (
        !opts.silent &&
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function'
      ) {
        (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission().catch(() => {});
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
        await cameraVideoRef.current.play().catch(() => {});
      }
      if (videoRef.current) {
        videoRef.current.muted = false;
        videoRef.current.play().catch(() => {
          if (videoRef.current) {
            videoRef.current.muted = true;
            videoRef.current.play().catch(() => {});
          }
        });
      }
      setCameraNeedsTap(false);
      setIsCameraActive(true);

      if (opts.requestFs) {
        setIsFullscreen(true);
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
      if (!opts.silent) {
        toast.success('Live AR Camera Active! Drag to place on floor.');
      }
    } catch (err: unknown) {
      setCameraNeedsTap(true);
      if (!opts.silent) {
        const msg = err instanceof Error ? err.message : 'Permission denied';
        toast.error(`Camera error: ${msg}`);
      }
    }
  };

  useEffect(() => {
    setScale(Math.max(0.35, Math.min(1.65, initialHeightCm / 170)) * initialScale);
  }, [initialScale, initialHeightCm]);

  // Direct Auto-Open Rear Camera immediately on QR scan when enabled
  useEffect(() => {
    if (embeddedPreview || !autoOpenCamera || autoCamTriedRef.current) return;
    autoCamTriedRef.current = true;
    startCameraStream({ requestFs: false, silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenCamera, embeddedPreview]);

  useEffect(() => {
    return () => {
      recorderRef.current?.stop();
      if (cameraVideoRef.current?.srcObject) {
        const stream = cameraVideoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleCamera = async () => {
    if (isCameraActive) {
      if (cameraVideoRef.current && cameraVideoRef.current.srcObject) {
        const stream = cameraVideoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        cameraVideoRef.current.srcObject = null;
      }
      setIsCameraActive(false);
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      toast('Returned to 2.5D Hologram Studio');
    } else {
      await startCameraStream({ requestFs: true, silent: false });
    }
  };

  const handleCapturePhoto = async () => {
    const webglCanvas = webglCanvasRef.current;
    if (!webglCanvas) return;
    try {
      const res = await captureARPhoto({
        webglCanvas,
        cameraVideo: isCameraActive ? cameraVideoRef.current : null,
        title,
      });
      setSavedMedia((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return res;
      });
      if (res.method === 'download' || res.method === 'share') {
        toast.success('Photo saved!');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Photo capture failed');
    }
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      recorderRef.current?.stop();
      recorderRef.current = null;
      setIsRecording(false);
      return;
    }
    const webglCanvas = webglCanvasRef.current;
    if (!webglCanvas) return;
    try {
      setRecordSeconds(0);
      setIsRecording(true);
      recorderRef.current = startARVideoRecording({
        webglCanvas,
        cameraVideo: isCameraActive ? cameraVideoRef.current : null,
        audioVideo: videoRef.current,
        title,
        onElapsed: (sec) => setRecordSeconds(sec),
        onComplete: (saved) => {
          recorderRef.current = null;
          setIsRecording(false);
          setSavedMedia((prev) => {
            if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
            return saved;
          });
          toast.success('AR Video recorded! Tap Save if prompt did not open.');
        },
        onError: (err) => {
          recorderRef.current = null;
          setIsRecording(false);
          toast.error(err.message || 'Video recording failed');
        },
      });
    } catch (err: unknown) {
      setIsRecording(false);
      toast.error(err instanceof Error ? err.message : 'Recording not supported');
    }
  };

  // Floor drag + pinch scale/rotate ONLY when live rear camera is active (otherwise OrbitControls rotates 3D camera!)
  const handlePointerDown = (e: React.PointerEvent) => {
    if (videoRef.current) {
      videoRef.current.muted = false;
      if (videoRef.current.paused) videoRef.current.play().catch(() => {});
    }
    if (!isCameraActiveRef.current) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchRef.current = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        angle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        scale: paramsRef.current.scale,
        rotY: paramsRef.current.rotY,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isCameraActiveRef.current || !pointersRef.current.has(e.pointerId)) return;
    const prev = pointersRef.current.get(e.pointerId)!;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      setScale(Math.max(0.45, Math.min(2.0, pinchRef.current.scale * (dist / pinchRef.current.dist))));
      setRotY(pinchRef.current.rotY + (angle - pinchRef.current.angle));
      return;
    }

    if (pointersRef.current.size === 1) {
      const cam = threeCameraRef.current;
      const stage = stageContainerRef.current;
      if (cam && stage) {
        const rect = stage.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
          -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(ndc, cam);
        const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const hit = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(floorPlane, hit)) {
          setPlaceXZ({
            x: Math.max(-2.2, Math.min(2.2, Number(hit.x.toFixed(2)))),
            z: Math.max(-3.2, Math.min(1.25, Number(hit.z.toFixed(2)))),
          });
          return;
        }
      }
      const dx = (e.clientX - prev.x) * 0.0075;
      const dz = (e.clientY - prev.y) * 0.0085;
      setPlaceXZ((p) => ({
        x: Math.max(-2.2, Math.min(2.2, p.x + dx)),
        z: Math.max(-3.2, Math.min(1.25, p.z + dz)),
      }));
    }
  };

  const handleWheelScroll = (e: React.WheelEvent) => {
    if (!isCameraActiveRef.current) return;
    const dx = (e.deltaX || 0) * 0.002;
    const dz = (e.deltaY || 0) * 0.002;
    setPlaceXZ((p) => ({
      x: Math.max(-1.8, Math.min(1.8, p.x - dx)),
      z: Math.max(-2.0, Math.min(1.2, p.z + dz)),
    }));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.muted = false;
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const resetTransform = () => {
    setPlaceXZ({ x: 0, z: 0 });
    setScale(Math.max(0.35, Math.min(1.65, initialHeightCm / 170)) * initialScale);
    setRotY(0);
  };

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (next) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      className={
        isFullscreen || isCameraActive
          ? 'fixed inset-0 z-[100] w-screen h-[100dvh] overflow-hidden select-none bg-black flex flex-col'
          : embeddedPreview
            ? 'relative w-full h-[360px] rounded-2xl overflow-hidden select-none bg-dark-950 border border-dark-800 shadow-2xl flex flex-col'
            : 'relative w-full h-full min-h-[540px] lg:min-h-[660px] rounded-3xl overflow-hidden select-none bg-dark-950 flex flex-col'
      }
      data-testid="chroma-video-25d"
      data-depth-25d={depth25D.toFixed(2)}
    >
      {/* Offscreen Source Video (always playing at native texture sync with direct sound on interaction) */}
      <video
        ref={videoRef}
        src={videoSrc || undefined}
        playsInline
        autoPlay={autoPlay}
        loop={loop}
        crossOrigin="anonymous"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        className="absolute w-px h-px opacity-0 pointer-events-none"
      />

      <div ref={xrHud} className="pointer-events-none text-center pt-12 text-white font-bold" style={{display:isWebXRActive ? "block":"none"}} />
      {/* Live Rear Camera Layer */}
      <video
        ref={cameraVideoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover z-0 transition-opacity duration-200 ${
          isCameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Studio Radial Glow when Camera Off */}
      {!isCameraActive && (
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at 50% 62%, ${brandColor}24 0%, #090d16 58%, #030712 100%)`,
          }}
        />
      )}

      {/* Three.js 2.5D Volumetric Canvas Container */}
      <div
        ref={stageContainerRef}
        className="relative z-10 w-full h-full cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheelScroll}
      />

      {/* Top Status Badge */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-semibold text-white border border-white/15 pointer-events-none">
        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
        <span className="truncate max-w-[180px]">
          {embeddedPreview
            ? detectedModeLabel
            : isWebXRActive
              ? `WebXR 6-DOF${lightEstActive ? ' · Light Est.' : ''}`
              : isCameraActive
                ? isIOSDevice
                  ? 'iOS 3-DOF Preview (No WebXR)'
                  : '3-DOF Preview · Tap 6-DOF AR'
                : title}
        </span>
      </div>

      {/* Top-Right Hint / Controls Toggle */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {!embeddedPreview && (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] text-slate-200 border border-white/15 pointer-events-none">
            <Move className="w-3 h-3 text-emerald-400" />
            <span>{isCameraActive ? 'Drag floor • Pinch resize/rotate' : 'Drag 360° to inspect 2.5D depth'}</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setShowControls((s) => !s)}
          className={`p-2 rounded-full backdrop-blur-md border border-white/15 text-white transition-colors ${
            showControls ? 'bg-emerald-600' : 'bg-black/60 hover:bg-black/80'
          }`}
          title="Chroma Key & 2.5D Depth Settings"
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom Floating HUD Controls */}
      <div className="absolute bottom-2.5 inset-x-2.5 sm:inset-x-4 z-20 flex flex-wrap items-center justify-between gap-1.5 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          {!embeddedPreview && (
            <button
              type="button"
              onClick={toggleCamera}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs shadow-xl backdrop-blur-md transition-all ${
                isCameraActive
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-white text-dark-900 hover:bg-slate-100'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>{isCameraActive ? 'Exit preview' : 'Camera preview'}</span>
            </button>
          )}

          {!embeddedPreview && isCameraActive && (
            <button
              type="button"
              onClick={pinWallHere}
              data-testid="pin-to-wall-btn"
              title="Re-center on Floor"
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-400/50 text-xs font-bold shadow-lg"
            >
              <span>{orientationMode === 'wall-billboard' ? 'Pin Wall' : 'Center'}</span>
            </button>
          )}

          {!embeddedPreview && xrSupported && !isRecording && !isWebXRActive && (
            <button
              type="button"
              onClick={() => xrStartRef.current?.()}
              title="Launch Real 6-DOF WebXR Spatial AR"
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-400/50 text-xs font-bold shadow-lg"
            >
              <span>Place in AR</span>
            </button>
          )}

          {enablePhotoCapture && (
            <button
              type="button"
              onClick={handleCapturePhoto}
              data-testid="ar-photo-capture"
              title="Click AR Photo"
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-md text-white border border-white/20 text-xs font-semibold"
            >
              <Aperture className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Photo</span>
            </button>
          )}

          {enableVideoRecord && (
            <button
              type="button"
              onClick={handleToggleRecord}
              data-testid="ar-video-record"
              title={isRecording ? 'Stop Recording Video' : 'Record AR Video'}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl backdrop-blur-md border text-xs font-semibold transition-all ${
                isRecording
                  ? 'bg-rose-600 hover:bg-rose-700 border-rose-400 text-white animate-pulse'
                  : 'bg-black/75 hover:bg-black/90 border-white/20 text-white'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-white" />
                  <span>REC {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:{String(recordSeconds % 60).padStart(2, '0')}</span>
                </>
              ) : (
                <>
                  <Circle className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                  <span className="hidden sm:inline">Record</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={resetTransform}
            title="Reset Pose"
            className="p-2 rounded-xl bg-black/65 backdrop-blur-md text-white hover:bg-black/85 border border-white/15"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {!embeddedPreview && (
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="p-2 rounded-xl bg-black/65 backdrop-blur-md text-white hover:bg-black/85 border border-white/15"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 text-white">
          <button
            type="button"
            onClick={togglePlay}
            className="p-1.5 rounded-lg hover:bg-white/10"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setDepth25D((d) => (d > 0.05 ? 0.0 : 0.78))}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 ${
              depth25D > 0.05 ? 'bg-emerald-600/85 text-white' : 'bg-white/10 text-slate-300'
            }`}
            title="Toggle 2.5D Volumetric Depth vs Flat 2D"
          >
            <Layers className="w-3 h-3" />
            <span>{depth25D > 0.05 ? '2.5D ON' : '2D'}</span>
          </button>
        </div>
      </div>

      {/* Prompt ONLY if mobile browser blocked auto-open camera until user tap */}
      {!embeddedPreview && autoOpenCamera && !isCameraActive && cameraNeedsTap && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={() => startCameraStream({ requestFs: false, silent: false })}
            className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-2xl flex items-center gap-2 whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            Allow Camera for Live AR
          </button>
        </div>
      )}

      {/* Direct Download / iOS Photos Save Pill for Photo & Video Captures */}
      {savedMedia && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/90 backdrop-blur-md border border-emerald-400/60 text-white text-xs shadow-2xl">
          <a
            href={savedMedia.objectUrl}
            download={savedMedia.fileName}
            onClick={(e) => {
              const isTouchMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
              if (isTouchMobile && typeof navigator.share === 'function') {
                const file = new File([savedMedia.blob], savedMedia.fileName, { type: savedMedia.mimeType });
                if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
                  e.preventDefault();
                  navigator.share({ files: [file], title }).catch(() => {});
                }
              }
            }}
            className="flex items-center gap-1.5 font-semibold text-emerald-300 hover:text-emerald-200 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Save {savedMedia.fileName.endsWith('.png') ? 'Photo' : savedMedia.fileName.endsWith('.mp4') ? 'MP4' : 'Video'}
          </a>
          <button
            type="button"
            onClick={() => setSavedMedia(null)}
            className="text-slate-400 hover:text-white px-1"
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {/* Chroma-Key, Logo Cleanup & 2.5D Depth Tuning Drawer */}
      {showControls && (
        <div className="absolute top-12 right-3 z-30 card p-3.5 bg-dark-900/95 backdrop-blur-xl border border-dark-700 text-white w-64 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between pb-1.5 border-b border-dark-800">
            <span className="text-xs font-bold flex items-center gap-1.5 text-emerald-400">
              <Layers className="w-3.5 h-3.5" />
              2.5D AR &amp; BG Removal
            </span>
            <button
              type="button"
              onClick={() => setShowControls(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>2.5D Depth Relief:</span>
              <span className="font-mono">{Math.round(depth25D * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.2"
              step="0.05"
              value={depth25D}
              onChange={(e) => setDepth25D(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>Green Key Strength:</span>
              <span className="font-mono">{Math.round(tolerance * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.12"
              max="0.78"
              step="0.02"
              value={tolerance}
              onChange={(e) => setTolerance(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>Edge Feather / Despill:</span>
              <span className="font-mono">{Math.round(smoothness * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.04"
              max="0.45"
              step="0.02"
              value={smoothness}
              onChange={(e) => setSmoothness(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer pt-1 border-t border-dark-800">
            <span className="flex items-center gap-1.5">
              <Eraser className="w-3.5 h-3.5 text-emerald-400" />
              Remove Corner Logo/Watermark
            </span>
            <input
              type="checkbox"
              checked={cleanCorners}
              onChange={(e) => setCleanCorners(e.target.checked)}
              className="accent-emerald-500"
            />
          </label>

          <div className="pt-2 border-t border-dark-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Shape &amp; Orientation</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold text-[10px]">
                {detectedShapeLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Auto Match' },
                  { id: 'vertical', label: 'Vertical Stand' },
                  { id: 'horizontal-stand', label: 'Horizontal' },
                  { id: 'horizontal-flat', label: 'Flat on Floor' },
                  { id: 'wall-billboard', label: 'Wall Billboard' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOrientationMode(opt.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                    orientationMode === opt.id
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-dark-800/80 border-dark-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                <span>Floor Touch Offset:</span>
                <button
                  type="button"
                  onClick={() => setFloorOffset(0)}
                  className="font-mono text-[10px] text-emerald-300 hover:underline"
                >
                  {floorOffset >= 0 ? '+' : ''}
                  {Math.round(floorOffset * 100)}cm (Reset)
                </button>
              </div>
              <input
                type="range"
                min="-0.15"
                max="0.15"
                step="0.01"
                value={floorOffset}
                onChange={(e) => setFloorOffset(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
