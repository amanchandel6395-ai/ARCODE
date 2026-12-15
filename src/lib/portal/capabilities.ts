import type { CapabilityLevel } from '@/lib/portal-types';

export interface CapabilityReport {
  level: CapabilityLevel;
  levelLabel: string;
  supportsWebXR: boolean;
  supportsCamera: boolean;
  supportsStencil: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isLowEndDevice: boolean;
  recommendedDpr: number;
  deviceSummary: string;
  honestNote: string;
}

export async function detectARCapabilities(): Promise<CapabilityReport> {
  if (typeof window === 'undefined') {
    return {
      level: 'level_3_preview',
      levelLabel: 'Level 3 — Interactive 3D Preview',
      supportsWebXR: false,
      supportsCamera: false,
      supportsStencil: true,
      isIOS: false,
      isAndroid: false,
      isLowEndDevice: false,
      recommendedDpr: 1.5,
      deviceSummary: 'SSR / Non-browser',
      honestNote: 'Running server-side; capability check executes in client browser.',
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  const isLowEndDevice = Boolean((mem && mem <= 3) || cores <= 4);

  const supportsCamera = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
  );

  // Check WebGL stencil buffer availability
  let supportsStencil = false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { stencil: true }) || canvas.getContext('webgl', { stencil: true });
    if (gl) {
      supportsStencil = gl.getContextAttributes()?.stencil ?? false;
    }
  } catch {
    supportsStencil = false;
  }

  // Check genuine W3C WebXR immersive-ar support
  let supportsWebXR = false;
  const navWithXR = navigator as Navigator & {
    xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
  };
  if (navWithXR.xr && typeof navWithXR.xr.isSessionSupported === 'function') {
    try {
      supportsWebXR = await navWithXR.xr.isSessionSupported('immersive-ar');
    } catch {
      supportsWebXR = false;
    }
  }

  let level: CapabilityLevel = 'level_3_preview';
  let levelLabel = 'Level 3 — Interactive 3D Preview';
  let honestNote =
    'This device/browser does not expose WebXR or rear-camera AR tracking. Running genuine Interactive 3D Portal Preview.';

  if (supportsWebXR && isAndroid) {
    level = 'level_1_spatial';
    levelLabel = 'Level 1 — Full Spatial AR (WebXR + Anchors)';
    honestNote =
      'Android WebXR ARCore supported: genuine plane detection, hit-test floor alignment, and independent world anchoring active.';
  } else if (supportsCamera && (isIOS || isAndroid)) {
    level = 'level_2_image';
    levelLabel = 'Level 2 — Image-Tracked AR (MindAR)';
    honestNote = isIOS
      ? 'iPhone/iPad Safari lacks native WebXR SLAM; using genuine MindAR poster image tracking (Level 2). Independent world anchoring on iOS requires a commercial SDK (Onirix/Zappar) or App Clip.'
      : 'Using genuine MindAR computer-vision poster tracking (Level 2). Character stays anchored to the physical poster.';
  } else if (supportsCamera) {
    level = 'level_2_image';
    levelLabel = 'Level 2 — Image-Tracked AR (Webcam)';
    honestNote =
      'Desktop camera detected: MindAR poster tracking is available, or switch to Interactive 3D Preview.';
  }

  return {
    level,
    levelLabel,
    supportsWebXR,
    supportsCamera,
    supportsStencil,
    isIOS,
    isAndroid,
    isLowEndDevice,
    recommendedDpr: isLowEndDevice ? 1.0 : Math.min(window.devicePixelRatio || 1, 2),
    deviceSummary: `${isIOS ? 'iOS' : isAndroid ? 'Android' : 'Desktop'} • ${cores} cores${mem ? ` • ${mem}GB RAM` : ''}`,
    honestNote,
  };
}
