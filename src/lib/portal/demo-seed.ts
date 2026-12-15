import { prisma } from '@/lib/prisma';
import { generateQRCode, generateQRCodeSVG } from '@/lib/qr-generator';
import { DEFAULT_PORTAL_CONFIG } from '@/lib/portal-types';
import { findPortalPersistent } from '@/lib/persistent-records';
import type { PortalExperience } from '@prisma/client';

const PORTAL_ALIASES: Record<string, string> = {
  demo: 'bolta-poster-demo',
  'bolta-demo': 'bolta-poster-demo',
  'bolta-poster': 'bolta-poster-demo',
  rahul: 'rahul-gandhi-ji-mxarur53',
  'rahul-gandhi': 'rahul-gandhi-ji-mxarur53',
  'rahul-gandhi-ji': 'rahul-gandhi-ji-mxarur53',
  'rahul-photo': 'rahul-gandhi-ji-mxarur53',
  'rahul-poster': 'rahul-gandhi-ji-mxarur53',
  chunav: 'chunav-2027',
  'chunav-2027': 'chunav-2027',
  'vidhan-sabha-2027': 'chunav-2027',
  'election-2027': 'chunav-2027',
};

/**
 * Normalizes a portal slug/id candidate coming from route params so mobile copy-paste
 * punctuation, whitespace, or uppercase differences resolve cleanly.
 */
export function normalizePortalLookupKey(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded
    .trim()
    .toLowerCase()
    .replace(/^[\s"'`(*[\]]+|[\s.,;:!?)'"`*\]]+$/g, '');
}

async function resolveOwnerUserId(): Promise<string> {
  const firstUser = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
  if (firstUser) return firstUser.id;
  const systemUser = await prisma.user.upsert({
    where: { email: 'portal-system@zuitar.studio' },
    update: {},
    create: {
      email: 'portal-system@zuitar.studio',
      name: 'Zuit Ar Studio',
      password: 'disabled-system-account',
    },
  });
  return systemUser.id;
}

export async function ensureDemoPortalExperience(userId: string, origin: string) {
  const existing = await prisma.portalExperience.findUnique({
    where: { slug: 'bolta-poster-demo' },
  });
  if (existing) return existing;

  const publicUrl = `${origin}/portal/bolta-poster-demo`;
  const [qrCodePngUrl, qrCodeSvg] = await Promise.all([
    generateQRCode(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
    generateQRCodeSVG(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
  ]);

  return prisma.portalExperience.create({
    data: {
      slug: 'bolta-poster-demo',
      title: 'Bolta Poster 3D — Live Prototype',
      description:
        'Official ZuitAR prototype: print the test poster, scan it, and watch a rigged 3D character step out onto the floor and speak with lip-sync.',
      status: 'published',
      userId,
      posterImageUrl: '/api/portal-experiences/demo-poster',
      posterWidthCm: 42,
      posterHeightCm: 59.4,
      trackingTargetUrl: '/uploads/bolta-demo-poster.mind',
      trackingProvider: 'hybrid_webxr_mindar',
      characterMode: '3d_avatar',
      characterModelUrl: 'builtin://humanoid-presenter',
      characterHeightM: 1.72,
      characterScale: 1.0,
      ttsText:
        'Namaste! Main Bolta Poster 3D hoon. Dekhiye main is deewar ke poster se bahar aakar aapke saamne khada ho gaya hoon!',
      ttsLang: 'hi-IN',
      audioVolume: 1.0,
      portalEffect: 'invisible',
      emergenceAnimation: 'walk_out_greet',
      portalConfig: JSON.stringify(DEFAULT_PORTAL_CONFIG),
      publicUrl,
      qrCodePngUrl,
      qrCodeSvg,
    },
  });
}

export async function ensureRahulPortalExperience(userId: string, origin: string) {
  const slug = 'rahul-gandhi-ji-mxarur53';
  const existing = await prisma.portalExperience.findUnique({ where: { slug } });
  if (existing) return existing;

  const publicUrl = `${origin}/portal/${slug}`;
  const [qrCodePngUrl, qrCodeSvg] = await Promise.all([
    generateQRCode(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
    generateQRCodeSVG(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
  ]);

  return prisma.portalExperience.create({
    data: {
      slug,
      title: 'Rahul Gandhi Ji',
      description: 'Scan the printed poster to watch the character walk out and speak.',
      status: 'published',
      userId,
      posterImageUrl: '/uploads/rahul-poster.jpg',
      posterWidthCm: 42,
      posterHeightCm: 63,
      trackingTargetUrl: '/uploads/rahul-poster.mind',
      trackingProvider: 'hybrid_webxr_mindar',
      characterMode: 'photo_rig',
      characterModelUrl: '/uploads/rahul-photo-green.jpg',
      characterVideoUrl: '/uploads/rahul-greenscreen.mp4',
      videoChromaKey: true,
      characterHeightM: 1.72,
      characterScale: 1.0,
      audioUrl: '/uploads/rahul-voice.mp3',
      ttsText: 'Namaste! Main poster se nikal kar aapke saamne khada ho gaya hoon.',
      ttsLang: 'hi-IN',
      audioVolume: 1.0,
      portalEffect: 'golden_billboard',
      emergenceAnimation: 'walk_out_greet',
      portalConfig: JSON.stringify({
        ...DEFAULT_PORTAL_CONFIG,
        walkingDistanceM: 1.05,
        entryDurationSec: 3.2,
        speakingDurationSec: 15,
        lightingIntensity: 1.15,
        manualFloorY: -0.85,
        chromaColor: '#00ff00',
      }),
      publicUrl,
      qrCodePngUrl,
      qrCodeSvg,
    },
  });
}

export async function ensureChunavPortalExperience(userId: string, origin: string) {
  const slug = 'chunav-2027';
  const existing = await prisma.portalExperience.findUnique({ where: { slug } });
  if (existing) return existing;

  const publicUrl = `${origin}/portal/${slug}`;
  const [qrCodePngUrl, qrCodeSvg] = await Promise.all([
    generateQRCode(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
    generateQRCodeSVG(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
  ]);

  return prisma.portalExperience.create({
    data: {
      slug,
      title: 'Vidhan Sabha Chunav 2027',
      description: 'Scan the printed billboard or open Khali Space to watch the candidate climb out and speak.',
      status: 'published',
      userId,
      posterImageUrl: '/uploads/chunav-2027-poster.jpg',
      posterWidthCm: 64,
      posterHeightCm: 36,
      trackingTargetUrl: '/uploads/chunav-2027-poster.mind',
      trackingProvider: 'hybrid_webxr_mindar',
      characterMode: 'photo_rig',
      characterModelUrl: '/uploads/chunav-2027-photo-green.jpg',
      characterVideoUrl: '/uploads/chunav-2027-speaker.mp4',
      videoChromaKey: true,
      characterHeightM: 1.72,
      characterScale: 1.0,
      ttsText: 'Bhaiyon aur behno, Vidhan Sabha Chunav 2027 mein mujhe aapka pyaar, saath aur aashirvaad chahiye, dhanyavaad.',
      ttsLang: 'hi-IN',
      audioVolume: 1.0,
      portalEffect: 'golden_billboard',
      emergenceAnimation: 'walk_out_greet',
      portalConfig: JSON.stringify({
        ...DEFAULT_PORTAL_CONFIG,
        walkingDistanceM: 1.05,
        entryDurationSec: 3.2,
        speakingDurationSec: 10,
        lightingIntensity: 1.15,
        manualFloorY: -0.85,
        chromaColor: '#00ff00',
        videoHasSpeech: false,
        preserveFrameAlignment: false,
      }),
      publicUrl,
      qrCodePngUrl,
      qrCodeSvg,
    },
  });
}

export function getOriginFromHeaders(reqHeaders: { get(name: string): string | null }): string {
  const host = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host');
  const proto =
    reqHeaders.get('x-forwarded-proto') ||
    (host?.includes('vercel.app') || host?.includes('trycloudflare.com') ? 'https' : 'http');
  return host ? `${proto}://${host}` : 'https://ar-code-platform.vercel.app';
}

/**
 * Single owning lookup for public portal routes and short links.
 * Handles exact slug/id, trailing mobile copy-paste punctuation, short aliases,
 * unique slug prefixes, and auto-provisioning built-in experiences on fresh DBs.
 */
export async function resolvePortalExperience(
  rawKey: string,
  origin = 'https://ar-code-platform.vercel.app'
): Promise<PortalExperience | null> {
  const normalized = normalizePortalLookupKey(rawKey);
  if (!normalized) return null;

  const aliasTarget = PORTAL_ALIASES[normalized];
  const candidates = Array.from(new Set([rawKey, normalized, aliasTarget].filter(Boolean) as string[]));

  const exact = await prisma.portalExperience.findFirst({
    where: {
      OR: [
        ...candidates.map((c) => ({ slug: c })),
        ...candidates.map((c) => ({ id: c })),
      ],
    },
  });
  if (exact) return exact;

  // Case-insensitive & prefix match across existing portals
  const all = await prisma.portalExperience.findMany({
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  const byLower = all.find(
    (row) => row.slug.toLowerCase() === normalized || row.id.toLowerCase() === normalized
  );
  if (byLower) return byLower;

  if (normalized.length >= 5) {
    const prefixMatches = all.filter((row) => row.slug.toLowerCase().startsWith(normalized));
    if (prefixMatches.length === 1) return prefixMatches[0];
  }

  const targetSlug = aliasTarget || normalized;
  const fromBlob =
    (await findPortalPersistent(targetSlug)) ||
    (rawKey !== targetSlug ? await findPortalPersistent(rawKey) : null);
  if (fromBlob) return fromBlob;

  if (targetSlug === 'bolta-poster-demo') {
    const ownerId = await resolveOwnerUserId();
    return ensureDemoPortalExperience(ownerId, origin);
  }
  if (targetSlug === 'rahul-gandhi-ji-mxarur53') {
    const ownerId = await resolveOwnerUserId();
    return ensureRahulPortalExperience(ownerId, origin);
  }
  if (targetSlug === 'chunav-2027') {
    const ownerId = await resolveOwnerUserId();
    return ensureChunavPortalExperience(ownerId, origin);
  }

  return null;
}
