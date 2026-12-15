export interface User {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  plan: string;
  apiKey: string | null;
  createdAt: Date;
}

export interface ARCode {
  id: string;
  title: string;
  description: string | null;
  type: ARCodeType;
  status: 'active' | 'paused' | 'expired';
  qrCodeUrl: string | null;
  arExperienceUrl: string | null;
  customPage: string | null;
  brandColor: string;
  brandLogo: string | null;
  ctaText: string | null;
  ctaUrl: string | null;
  scanCount: number;
  maxScans: number | null;
  settings: ARCodeSettings | null;
  userId: string;
  modelId: string | null;
  model?: Model3D;
  createdAt: Date;
  updatedAt: Date;
}

export type ARCodeType =
  | '3d_model'
  | 'ar_video'
  | 'ar_text'
  | 'ar_photo'
  | 'ar_portal'
  | 'ar_face_filter'
  | 'ar_data'
  | 'ar_splat';

export interface ARCodeSettings {
  autoRotate?: boolean;
  cameraControls?: boolean;
  arModes?: string[];
  backgroundColor?: string;
  exposure?: number;
  shadowIntensity?: number;
  animation?: string;
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}

export interface Model3D {
  id: string;
  name: string;
  description: string | null;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  thumbnailUrl: string | null;
  glbUrl: string | null;
  usdzUrl: string | null;
  format: string;
  status: 'processing' | 'ready' | 'error';
  metadata: ModelMetadata | null;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ModelMetadata {
  vertices?: number;
  faces?: number;
  materials?: number;
  textures?: number;
  animations?: string[];
  dimensions?: { width: number; height: number; depth: number };
}

export interface AnalyticsData {
  id: string;
  event: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  country: string | null;
  city: string | null;
  device: string | null;
  os: string | null;
  browser: string | null;
  referrer: string | null;
  arCodeId: string | null;
  userId: string | null;
  createdAt: Date;
}

export interface DashboardStats {
  totalCodes: number;
  totalScans: number;
  activeModels: number;
  scansTrend: number;
  recentScans: { date: string; count: number }[];
  topCodes: { id: string; title: string; scans: number }[];
  deviceBreakdown: { device: string; count: number }[];
  geoData: { country: string; count: number }[];
}

export interface PricingPlan {
  id: string;
  name: string;
  price: number;
  period: string;
  description: string;
  features: string[];
  highlighted?: boolean;
  maxCodes: number;
  maxScans: number;
  badge?: string;
}
