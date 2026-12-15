export type PortalEffectMode =
  | 'invisible'
  | 'golden_billboard'
  | 'glowing'
  | 'tearing'
  | 'digital'
  | 'particles'
  | 'cinematic';

export type CharacterInputMode = '3d_avatar' | 'video_avatar' | 'ai_avatar';

export type TrackingProviderId =
  | 'hybrid_webxr_mindar'
  | 'mindar'
  | 'webxr'
  | 'onirix'
  | 'zappar';

export type CapabilityLevel =
  | 'level_1_spatial'
  | 'level_2_image'
  | 'level_3_preview';

export type CharacterAnimState =
  | 'LOADING'
  | 'SCANNING'
  | 'POSTER_DETECTED'
  | 'PORTAL_ACTIVATION'
  | 'EMERGENCE'
  | 'WALK_OUT'
  | 'WORLD_ANCHORED'
  | 'SPEAKING'
  | 'IDLE'
  | 'COMPLETED';

export interface VisemeCue {
  start: number;
  end: number;
  value: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'X';
}

export interface PortalConfig {
  portalPosX: number;
  portalPosY: number;
  portalOffsetZ: number;
  walkingDistanceM: number;
  walkingDirectionDeg: number;
  entryDurationSec: number;
  speakingDurationSec: number;
  lightingIntensity: number;
  shadowIntensity: number;
  animationSpeed: number;
  manualFloorY: number;
  chromaColor: string;
  brandColor: string;
  climbVideoUrl?: string;
  videoHasSpeech?: boolean;
  preserveFrameAlignment?: boolean;
  khaliBackdropUrl?: string;
  khaliBackdropRect?: { x: number; y: number; w: number; h: number };
}

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  portalPosX: 0,
  portalPosY: 0,
  portalOffsetZ: 0,
  walkingDistanceM: 1.15,
  walkingDirectionDeg: 0,
  entryDurationSec: 3.2,
  speakingDurationSec: 8.0,
  lightingIntensity: 1.15,
  shadowIntensity: 0.75,
  animationSpeed: 1.0,
  manualFloorY: -0.85,
  chromaColor: '#00ff00',
  brandColor: '#4f46e5',
};

export interface PortalExperienceDTO {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: string;
  posterImageUrl: string;
  posterWidthCm: number;
  posterHeightCm: number;
  trackingTargetUrl: string | null;
  trackingProvider: string;
  characterMode: string;
  characterModelUrl: string | null;
  characterVideoUrl: string | null;
  videoChromaKey: boolean;
  characterHeightM: number;
  characterScale: number;
  audioUrl: string | null;
  ttsText: string | null;
  ttsLang: string;
  audioVolume: number;
  visemeTimeline: string | null;
  portalEffect: string;
  emergenceAnimation: string;
  portalConfig: string | null;
  arCodeId: string | null;
  publicUrl: string | null;
  qrCodePngUrl: string | null;
  qrCodeSvg: string | null;
  scanCount: number;
  launchCount: number;
  detectionCount: number;
  completionCount: number;
  speechCompletionCount: number;
  avgDurationSec: number;
  createdAt: string;
  updatedAt: string;
}

export function parsePortalConfig(raw?: string | null): PortalConfig {
  if (!raw) return { ...DEFAULT_PORTAL_CONFIG };
  try {
    return { ...DEFAULT_PORTAL_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PORTAL_CONFIG };
  }
}

export const TRACKING_PROVIDERS_INFO: Record<
  TrackingProviderId,
  {
    name: string;
    license: string;
    cost: string;
    worldTracking: boolean;
    imageTracking: boolean;
    notes: string;
  }
> = {
  hybrid_webxr_mindar: {
    name: 'Hybrid WebXR + MindAR (Open Source)',
    license: 'MIT (Three.js + MindAR + W3C WebXR)',
    cost: '$0 / Free Forever',
    worldTracking: true,
    imageTracking: true,
    notes:
      'Uses MindAR for poster recognition + WebXR hit-test/anchors on supported Android Chrome devices; falls back honestly to Level 2 Image-Tracked AR or Level 3 Interactive 3D.',
  },
  mindar: {
    name: 'MindAR Image Tracking',
    license: 'MIT Open Source',
    cost: '$0 / Free',
    worldTracking: false,
    imageTracking: true,
    notes:
      'Pure browser computer-vision image tracking. Does NOT provide independent SLAM world tracking once poster leaves camera frame.',
  },
  webxr: {
    name: 'W3C WebXR Device API',
    license: 'Open Web Standard',
    cost: '$0 / Free',
    worldTracking: true,
    imageTracking: false,
    notes:
      'True SLAM world anchors & plane hit-testing on Android Chrome ARCore; WebXR Image Tracking flag is experimental and unavailable on iOS Safari.',
  },
  onirix: {
    name: 'Onirix WebAR SDK (External Commercial Adapter)',
    license: 'Commercial SaaS',
    cost: 'Paid plan (requires NEXT_PUBLIC_ONIRIX_TOKEN)',
    worldTracking: true,
    imageTracking: true,
    notes:
      'Commercial image + surface SLAM SDK supporting iOS Safari & Android Chrome when configured with an Onirix project token.',
  },
  zappar: {
    name: 'Zappar Universal AR SDK (External Commercial Adapter)',
    license: 'Commercial / Free dev tier with watermark',
    cost: 'Commercial license for production (requires ZAPPAR_LICENSE_KEY)',
    worldTracking: true,
    imageTracking: true,
    notes:
      'Commercial WebAR SDK supporting image tracking + instant world tracking on iOS Safari and Android Chrome.',
  },
};
