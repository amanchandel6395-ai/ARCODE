import { NextRequest, NextResponse } from 'next/server';
import { list } from '@vercel/blob';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { generateQRCode, generateQRCodeSVG } from '@/lib/qr-generator';
import { DEFAULT_PORTAL_CONFIG } from '@/lib/portal-types';
import { ensureDemoPortalExperience } from '@/lib/portal/demo-seed';
import { hasBlobStorage, loadPersistentRecord } from '@/lib/blob-storage';
import { persistARCodeRecord, persistPortalRecord } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';
import type { PortalExperience } from '@prisma/client';

export const dynamic = 'force-dynamic';

function buildOrigin(req: NextRequest): string {
  return resolveRequestOrigin(req.headers);
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const origin = buildOrigin(req);
  await ensureDemoPortalExperience(user.id, origin);

  const localExps = await prisma.portalExperience.findMany({
    where: { OR: [{ userId: user.id }, { slug: 'bolta-poster-demo' }] },
    orderBy: { updatedAt: 'desc' },
  });

  const merged = [...localExps];
  if (hasBlobStorage()) {
    try {
      const listed = await list({ prefix: 'state/portals/', limit: 40 });
      const seen = new Set<string>();
      for (const e of localExps) {
        seen.add(e.id);
        seen.add(e.slug);
      }
      const extras = await Promise.all(
        listed.blobs.map((b) => {
          const key = b.pathname.replace('state/portals/', '').replace(/\.json$/, '');
          return seen.has(key) ? Promise.resolve(null) : loadPersistentRecord<PortalExperience>('portals', key);
        })
      );
      for (const item of extras) {
        if (item && (item.userId === user.id || item.slug === 'bolta-poster-demo') && !seen.has(item.id)) {
          seen.add(item.id);
          seen.add(item.slug);
          merged.push({
            ...item,
            createdAt: new Date(item.createdAt),
            updatedAt: new Date(item.updatedAt),
          });
        }
      }
      merged.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    } catch {
      // ignore remote list error
    }
  }

  return NextResponse.json({ data: merged });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const body = await req.json();
    const title = String(body.title || 'Bolta Poster Experience').trim();
    const slugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const slug = `${slugBase || 'portal'}-${Date.now().toString(36)}`;

    const origin = buildOrigin(req);
    const publicUrl = `${origin}/portal/${slug}`;
    const brandColor = body.portalConfig?.brandColor || '#4f46e5';

    const [qrCodePngUrl, qrCodeSvg] = await Promise.all([
      generateQRCode(publicUrl, { color: { dark: brandColor, light: '#ffffff' } }),
      generateQRCodeSVG(publicUrl, { color: { dark: brandColor, light: '#ffffff' } }),
    ]);

    const status = body.status === 'published' ? 'published' : 'draft';

    // Also create a linked ARCode entry so it integrates with My AR Codes & existing QR tracking
    const arCode = await prisma.aRCode.create({
      data: {
        title: `[Portal] ${title}`,
        description: body.description || 'AR Character Portal — Bolta Poster 3D experience',
        type: 'ar_character_portal',
        status: status === 'published' ? 'active' : 'paused',
        brandColor,
        arExperienceUrl: publicUrl,
        qrCodeUrl: qrCodePngUrl,
        userId: user.id,
        settings: JSON.stringify({ portalSlug: slug }),
      },
    });

    const created = await prisma.portalExperience.create({
      data: {
        slug,
        title,
        description: body.description || null,
        status,
        userId: user.id,
        posterImageUrl: body.posterImageUrl || '/api/portal-experiences/demo-poster',
        posterWidthCm: Number(body.posterWidthCm) || 60,
        posterHeightCm: Number(body.posterHeightCm) || 90,
        trackingTargetUrl: body.trackingTargetUrl || null,
        trackingProvider: body.trackingProvider || 'hybrid_webxr_mindar',
        characterMode: body.characterMode || '3d_avatar',
        characterModelUrl: body.characterModelUrl || 'builtin://humanoid-presenter',
        characterVideoUrl: body.characterVideoUrl || null,
        videoChromaKey: body.videoChromaKey !== undefined ? Boolean(body.videoChromaKey) : true,
        characterHeightM: Number(body.characterHeightM) || 1.7,
        characterScale: Number(body.characterScale) || 1.0,
        audioUrl: body.audioUrl || null,
        ttsText: body.ttsText || null,
        ttsLang: body.ttsLang || 'hi-IN',
        audioVolume: body.audioVolume !== undefined ? Number(body.audioVolume) : 1.0,
        visemeTimeline: body.visemeTimeline ? JSON.stringify(body.visemeTimeline) : null,
        portalEffect: body.portalEffect || 'invisible',
        emergenceAnimation: body.emergenceAnimation || 'walk_out_greet',
        portalConfig: JSON.stringify({ ...DEFAULT_PORTAL_CONFIG, ...(body.portalConfig || {}) }),
        arCodeId: arCode.id,
        publicUrl,
        qrCodePngUrl,
        qrCodeSvg,
      },
    });

    await Promise.all([
      persistPortalRecord(created),
      persistARCodeRecord({ ...arCode, model: null }),
    ]);

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error: any) {
    console.error('Create PortalExperience error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to create portal experience' },
      { status: 500 }
    );
  }
}
