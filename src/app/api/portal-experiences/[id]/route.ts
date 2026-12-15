import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { generateQRCode, generateQRCodeSVG } from '@/lib/qr-generator';
import { DEFAULT_PORTAL_CONFIG } from '@/lib/portal-types';
import { getOriginFromHeaders, resolvePortalExperience } from '@/lib/portal/demo-seed';
import { persistPortalRecord, findPortalPersistent } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';

export const dynamic = 'force-dynamic';

async function findByIdOrSlug(idOrSlug: string) {
  return findPortalPersistent(idOrSlug);
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const exp = await resolvePortalExperience(params.id, getOriginFromHeaders(req.headers));
  if (!exp) {
    return NextResponse.json({ error: 'Portal experience not found' }, { status: 404 });
  }
  return NextResponse.json({ data: exp });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const existing = await findByIdOrSlug(params.id);
  if (!existing) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  if (existing.userId !== user.id && existing.slug !== 'bolta-poster-demo') {
    return unauthorized();
  }

  try {
    const body = await req.json();
    const updateData: Record<string, unknown> = {};

    const directFields = [
      'title',
      'description',
      'status',
      'posterImageUrl',
      'trackingTargetUrl',
      'trackingProvider',
      'characterMode',
      'characterModelUrl',
      'characterVideoUrl',
      'ttsText',
      'ttsLang',
      'audioUrl',
      'portalEffect',
      'emergenceAnimation',
    ];
    for (const key of directFields) {
      if (body[key] !== undefined) updateData[key] = body[key];
    }

    if (body.posterWidthCm !== undefined) updateData.posterWidthCm = Number(body.posterWidthCm);
    if (body.posterHeightCm !== undefined) updateData.posterHeightCm = Number(body.posterHeightCm);
    if (body.videoChromaKey !== undefined) updateData.videoChromaKey = Boolean(body.videoChromaKey);
    if (body.characterHeightM !== undefined) updateData.characterHeightM = Number(body.characterHeightM);
    if (body.characterScale !== undefined) updateData.characterScale = Number(body.characterScale);
    if (body.audioVolume !== undefined) updateData.audioVolume = Number(body.audioVolume);
    if (body.visemeTimeline !== undefined) {
      updateData.visemeTimeline =
        typeof body.visemeTimeline === 'string'
          ? body.visemeTimeline
          : JSON.stringify(body.visemeTimeline);
    }
    if (body.portalConfig !== undefined) {
      const prev = existing.portalConfig ? JSON.parse(existing.portalConfig) : DEFAULT_PORTAL_CONFIG;
      updateData.portalConfig = JSON.stringify({ ...prev, ...body.portalConfig });
    }

    // Note: slug, publicUrl, qrCodePngUrl, qrCodeSvg are intentionally preserved
    // so admins can update poster/avatar/audio/animation without breaking printed QR codes.
    const updated = await prisma.portalExperience.update({
      where: { id: existing.id },
      data: updateData,
    });

    if (existing.arCodeId) {
      await prisma.aRCode
        .update({
          where: { id: existing.arCodeId },
          data: {
            title: `[Portal] ${updated.title}`,
            status: updated.status === 'published' ? 'active' : 'paused',
          },
        })
        .catch(() => {});
    }

    await persistPortalRecord(updated);
    return NextResponse.json({ data: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to update portal experience' },
      { status: 500 }
    );
  }
}

// Duplicate an existing experience
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const existing = await findByIdOrSlug(params.id);
  if (!existing) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const slug = `${existing.slug.slice(0, 24)}-copy-${Date.now().toString(36)}`;
  const publicUrl = `${resolveRequestOrigin(req.headers)}/portal/${slug}`;

  const [qrCodePngUrl, qrCodeSvg] = await Promise.all([
    generateQRCode(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
    generateQRCodeSVG(publicUrl, { color: { dark: '#4f46e5', light: '#ffffff' } }),
  ]);

  const copy = await prisma.portalExperience.create({
    data: {
      slug,
      title: `${existing.title} (Copy)`,
      description: existing.description,
      status: 'draft',
      userId: user.id,
      posterImageUrl: existing.posterImageUrl,
      posterWidthCm: existing.posterWidthCm,
      posterHeightCm: existing.posterHeightCm,
      trackingTargetUrl: existing.trackingTargetUrl,
      trackingProvider: existing.trackingProvider,
      characterMode: existing.characterMode,
      characterModelUrl: existing.characterModelUrl,
      characterVideoUrl: existing.characterVideoUrl,
      videoChromaKey: existing.videoChromaKey,
      characterHeightM: existing.characterHeightM,
      characterScale: existing.characterScale,
      audioUrl: existing.audioUrl,
      ttsText: existing.ttsText,
      ttsLang: existing.ttsLang,
      audioVolume: existing.audioVolume,
      visemeTimeline: existing.visemeTimeline,
      portalEffect: existing.portalEffect,
      emergenceAnimation: existing.emergenceAnimation,
      portalConfig: existing.portalConfig,
      publicUrl,
      qrCodePngUrl,
      qrCodeSvg,
    },
  });

  await persistPortalRecord(copy);
  return NextResponse.json({ data: copy }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const existing = await findByIdOrSlug(params.id);
  if (!existing) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  if (existing.slug === 'bolta-poster-demo') {
    return NextResponse.json(
      { error: 'Built-in live demo experience cannot be deleted' },
      { status: 400 }
    );
  }
  if (existing.userId !== user.id) {
    return unauthorized();
  }

  await prisma.portalExperience.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
