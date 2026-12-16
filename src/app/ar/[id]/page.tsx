import { prisma } from '@/lib/prisma';
import { findARCodePersistent } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';
import ModelViewer from '@/components/ar/ModelViewer';
import ChromaVideoAR from '@/components/ar/ChromaVideoAR';
import UniversalARViewer from '@/components/ar/UniversalARViewer';
import PortalARExperience from '@/components/portal/PortalARExperience';
import ARCodePreview from '@/components/ar/ARCodePreview';
import type { PortalExperienceDTO } from '@/lib/portal-types';
import { Smartphone, Sparkles, ExternalLink, QrCode, Wifi } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import {
  getOriginFromHeaders,
  normalizePortalLookupKey,
  resolvePortalExperience,
} from '@/lib/portal/demo-seed';

export const dynamic = 'force-dynamic';

interface Props {
  params: {
    id: string;
  };
}

export async function generateMetadata({ params }: Props) {
  const normalizedId = normalizePortalLookupKey(params.id) || params.id;
  const arCode =
    (await findARCodePersistent(params.id)) ||
    (normalizedId !== params.id ? await findARCodePersistent(normalizedId) : null);

  if (!arCode) {
    const portalExp = await resolvePortalExperience(params.id, getOriginFromHeaders(headers()));
    if (portalExp) {
      return {
        title: `${portalExp.title} — Bolta Poster 3D | Zuit Ar Studio`,
        description: portalExp.description || 'Point your camera at the poster to watch the 3D character step out and speak.',
      };
    }
    return { title: 'AR Experience Not Found' };
  }

  return {
    title: `${arCode.title} - AR Experience | Zuit Ar Studio`,
    description: arCode.description || 'Scan to view in Augmented Reality with no app required.',
  };
}

export default async function ARExperiencePage({ params }: Props) {
  const origin = resolveRequestOrigin(headers());
  const normalizedId = normalizePortalLookupKey(params.id) || params.id;
  const arCode =
    (await findARCodePersistent(params.id)) ||
    (normalizedId !== params.id ? await findARCodePersistent(normalizedId) : null);

  if (!arCode) {
    const portalExp = await resolvePortalExperience(params.id, origin);
    if (portalExp) {
      redirect(`/portal/${portalExp.slug}`);
    }
    notFound();
  }

  // Record scan event in the background
  try {
    await prisma.aRCode.update({
      where: { id: arCode.id },
      data: { scanCount: { increment: 1 } },
    });

    await prisma.analytics.create({
      data: {
        event: 'scan',
        arCodeId: arCode.id,
        userId: arCode.userId,
      },
    });
  } catch (err) {
    console.error('Scan tracking error:', err);
  }

  const settings = arCode.settings ? JSON.parse(arCode.settings) : {};
  const isPortal = arCode.type === 'ar_character_portal' && Boolean(settings.portalSlug);
  const portalExp = isPortal
    ? await resolvePortalExperience(String(settings.portalSlug), origin)
    : null;
  const portalDto: PortalExperienceDTO | null = portalExp
    ? {
        ...portalExp,
        createdAt: portalExp.createdAt.toISOString(),
        updatedAt: portalExp.updatedAt.toISOString(),
      }
    : null;

  const isVideo = arCode.type === 'ar_video';
  const isPhotoWithWallModel = arCode.type === 'ar_photo' && Boolean(arCode.model?.fileUrl);
  const is3DModel = arCode.type === '3d_model' || isPhotoWithWallModel;
  const videoUrl = settings.videoUrl || '/uploads/user-video-portrait.mp4';
  const modelUrl = arCode.model?.fileUrl || '/uploads/gold-gem.glb';
  const iosUrl = arCode.model?.usdzUrl;

  const activeOrigin = resolveRequestOrigin(headers());
  const phoneNetworkUrl = `${activeOrigin}/ar/${arCode.id}`;

  return (
    <div className="min-h-screen bg-dark-950 text-white flex flex-col">
      {/* Top Brand Bar */}
      <header
        className="w-full border-b border-dark-800 px-6 py-4 flex items-center justify-between"
        style={{ borderTop: `4px solid ${arCode.brandColor}` }}
      >
        <div className="flex items-center gap-3">
          {arCode.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={arCode.brandLogo} alt="Logo" className="w-8 h-8 rounded-lg object-contain" />
          ) : (
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs"
              style={{ backgroundColor: arCode.brandColor }}
            >
              AR
            </div>
          )}
          <div>
            <h1 className="font-bold text-base text-white">{arCode.title}</h1>
            <p className="text-xs text-dark-400 capitalize">
              {isVideo ? '3D Transparent Video AR' : `${arCode.type.replace('_', ' ')} WebAR`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
            <Wifi className="w-3.5 h-3.5" />
            <span>HTTPS Mobile Ready</span>
          </div>

          <Link
            href="/"
            className="text-xs text-dark-400 hover:text-white flex items-center gap-1 transition-colors"
          >
            <span>Powered by</span>
            <span className="font-semibold text-primary-400">Zuit Ar Studio</span>
          </Link>
        </div>
      </header>

      {/* Main Experience Arena */}
      <main className="flex-1 container-custom py-8 flex flex-col lg:flex-row gap-8 items-center justify-center">
        {/* Left: 3D / AR Viewport */}
        <div className="w-full lg:w-2/3 h-[520px] lg:h-[660px] relative rounded-3xl overflow-hidden border border-dark-800 bg-dark-900 shadow-2xl flex flex-col items-center justify-center">
          {portalDto ? (
            <div className="w-full h-full overflow-y-auto p-3">
              <PortalARExperience experience={portalDto} />
            </div>
          ) : isVideo ? (
            /* Transparent 2.5D Volumetric Chroma-Keyed AR Video Player */
            <ChromaVideoAR
              videoSrc={videoUrl}
              keyColor={settings.keyColor || '#00ff00'}
              initialTolerance={settings.tolerance ?? 0.42}
              initialSmoothness={settings.smoothness ?? 0.16}
              initialDepth25D={settings.depth25D ?? 0.78}
              initialCleanCornerLogo={settings.cleanCornerLogo ?? true}
              initialScale={settings.scale ?? 1.0}
              initialHeightCm={settings.heightCm ?? 170}
              initialOrientationMode={settings.orientationMode ?? 'auto'}
              initialFloorOffset={settings.floorOffset ?? 0}
              chromaEnabled={settings.chromaKey ?? true}
              autoPlay={settings.autoPlay ?? true}
              loop={settings.loop ?? true}
              autoOpenCamera={settings.autoOpenCamera ?? true}
              enablePhotoCapture={settings.enablePhotoCapture ?? true}
              enableVideoRecord={settings.enableVideoRecord ?? true}
              title={arCode.title}
              brandColor={arCode.brandColor}
            />
          ) : is3DModel ? (
            /* 3D Model / Wall-Anchored Artwork WebAR Viewport */
            <ModelViewer
              src={modelUrl}
              iosSrc={iosUrl || undefined}
              alt={arCode.title}
              autoRotate={isPhotoWithWallModel ? false : (settings.autoRotate ?? true)}
              shadowIntensity={settings.shadowIntensity ?? 1.2}
              exposure={settings.exposure ?? 1.1}
              arPlacement={isPhotoWithWallModel ? 'wall' : (settings.arPlacement || 'floor')}
              className="w-full h-full"
            />
          ) : arCode.type === 'ar_photo' && typeof settings.photoUrl === 'string' && settings.photoUrl ? (
            /* World-Space 2.5D / WebXR Image Billboard AR Viewport */
            <ChromaVideoAR
              videoSrc=""
              imageSrc={settings.photoUrl}
              keyColor={settings.keyColor || '#00ff00'}
              initialTolerance={settings.tolerance ?? 0.38}
              initialSmoothness={settings.smoothness ?? 0.16}
              initialDepth25D={settings.chromaKey ? 0.72 : 0.0}
              initialCleanCornerLogo={false}
              initialScale={settings.scale ?? 1.0}
              initialHeightCm={settings.heightCm ?? 170}
              initialOrientationMode={settings.orientationMode ?? 'auto'}
              initialFloorOffset={settings.floorOffset ?? 0}
              chromaEnabled={settings.chromaKey ?? false}
              autoPlay={false}
              loop={false}
              autoOpenCamera={settings.autoOpenCamera ?? true}
              enablePhotoCapture={settings.enablePhotoCapture ?? true}
              enableVideoRecord={settings.enableVideoRecord ?? true}
              title={arCode.title}
              brandColor={arCode.brandColor}
            />
          ) : (
            /* Universal Live Camera AR for Text, Portal, Face Filter, Data, Splat */
            <UniversalARViewer
              id={arCode.id}
              type={arCode.type}
              title={arCode.title}
              brandColor={arCode.brandColor}
              settings={settings}
            />
          )}

          {arCode.ctaText && arCode.ctaUrl && (
            <div className="absolute top-4 left-4 z-20">
              <a
                href={arCode.ctaUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs text-white shadow-lg backdrop-blur-md transition-all hover:scale-105"
                style={{ backgroundColor: arCode.brandColor }}
              >
                <span>{arCode.ctaText}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Right: Info & Cross-Device Phone QR Code */}
        <div className="w-full lg:w-1/3 flex flex-col items-center lg:items-start text-center lg:text-left space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              {isVideo ? '3D Background Removed (Transparent AR)' : 'Instant AR Placement'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-2">{arCode.title}</h2>
            <p className="text-dark-400 text-sm leading-relaxed">
              {arCode.description || 'Scan using your mobile phone camera to project this character into your physical room.'}
            </p>
          </div>

          {/* Desktop QR Scan Card (Encoded with direct Mobile Network URL) */}
          <div className="w-full bg-dark-900 rounded-2xl p-6 border border-dark-800 flex flex-col items-center">
            <p className="text-xs font-bold text-white mb-2 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              Scan with your iPhone or Android
            </p>
            <p className="text-[11px] text-dark-400 mb-4 text-center">
              Directly launches the transparent 3D AR camera on your mobile device!
            </p>

            <div className="bg-white p-3 rounded-2xl mb-4 shadow-xl">
              <ARCodePreview
                url={phoneNetworkUrl}
                title={arCode.title}
                brandColor={arCode.brandColor}
                size={190}
                showDownload={true}
              />
            </div>

            <div className="w-full p-2.5 rounded-xl bg-dark-800/80 border border-dark-700/60 text-center">
              <span className="text-[10px] text-dark-400 block mb-0.5">Direct Mobile Link:</span>
              <a
                href={phoneNetworkUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-mono text-emerald-400 hover:underline break-all"
              >
                {phoneNetworkUrl}
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
