import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest } from '@/lib/api-auth';
import { dispatchWebhookEvent } from '@/lib/webhooks';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const code = await prisma.aRCode.findFirst({
    where: {
      userId: auth.user.id,
      OR: [{ id: params.id }, { referenceId: params.id }],
    },
    include: { model: true },
  });

  if (!code) {
    return NextResponse.json({ error: 1, msg: 'AR Code not found' }, { status: 404 });
  }

  return NextResponse.json({
    error: 0,
    referenceid: code.referenceId || code.id,
    scans: code.scanCount,
    code,
  });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const existing = await prisma.aRCode.findFirst({
    where: {
      userId: auth.user.id,
      OR: [{ id: params.id }, { referenceId: params.id }],
    },
  });

  if (!existing) {
    return NextResponse.json({ error: 1, msg: 'AR Code not found' }, { status: 404 });
  }

  const body = await req.json();
  const updated = await prisma.aRCode.update({
    where: { id: existing.id },
    data: {
      title: body.title ?? existing.title,
      description: body.description ?? existing.description,
      status: body.status ?? existing.status,
      brandColor: body.brand_color ?? body.brandColor ?? existing.brandColor,
      ctaText: body.cta_text ?? body.ctaText ?? existing.ctaText,
      ctaUrl: body.cta_url ?? body.ctaUrl ?? existing.ctaUrl,
      settings: body.settings ? JSON.stringify(body.settings) : existing.settings,
    },
  });

  dispatchWebhookEvent(auth.user.id, 'code_updated', {
    id: updated.id,
    referenceid: updated.referenceId,
    title: updated.title,
  });

  return NextResponse.json({
    error: 0,
    referenceid: updated.referenceId || updated.id,
    arcode: updated.arExperienceUrl,
    msg: 'updated',
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const existing = await prisma.aRCode.findFirst({
    where: {
      userId: auth.user.id,
      OR: [{ id: params.id }, { referenceId: params.id }],
    },
  });

  if (!existing) {
    return NextResponse.json({ error: 1, msg: 'AR Code not found' }, { status: 404 });
  }

  await prisma.aRCode.delete({ where: { id: existing.id } });
  return NextResponse.json({ error: 0, msg: 'deleted' });
}
