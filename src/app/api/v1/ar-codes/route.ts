import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest, checkPlanQuota, generateReferenceId } from '@/lib/api-auth';
import { generateQRCode } from '@/lib/qr-generator';
import { dispatchWebhookEvent } from '@/lib/webhooks';
import { persistARCodeRecord } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';

export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const page = Math.max(1, parseInt(req.nextUrl.searchParams.get('page') || '1'));
  const limit = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '20')));
  const type = req.nextUrl.searchParams.get('type');

  const where: any = { userId: auth.user.id };
  if (type) where.type = type;

  const [codes, total] = await Promise.all([
    prisma.aRCode.findMany({
      where,
      include: { model: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.aRCode.count({ where }),
  ]);

  return NextResponse.json({
    error: 0,
    data: codes,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const quota = await checkPlanQuota(auth.user.id, auth.user.plan);
  if (!quota.allowed) {
    return NextResponse.json({ error: 1, msg: quota.reason }, { status: 403 });
  }

  try {
    const body = await req.json();
    const {
      title,
      description,
      type = '3d_model',
      brand_color,
      cta_text,
      cta_url,
      model_url,
      password,
      meta_pixel_id,
      ga_measurement_id,
      settings,
      data: arDataPayload,
    } = body;

    if (!title) {
      return NextResponse.json({ error: 1, msg: 'Title is required' }, { status: 400 });
    }

    const referenceId = generateReferenceId(8);
    const editPassword = password ? await bcrypt.hash(String(password), 10) : null;

    let modelId: string | undefined;
    if (model_url) {
      const m = await prisma.model3D.create({
        data: {
          name: `${title} Model`,
          fileUrl: model_url,
          glbUrl: model_url,
          fileType: 'model/gltf-binary',
          fileSize: 0,
          format: model_url.split('.').pop()?.toUpperCase() || 'GLB',
          status: 'ready',
          userId: auth.user.id,
        },
      });
      modelId = m.id;
    }

    const mergedSettings = {
      ...(settings || {}),
      ...(arDataPayload ? { dataFields: Object.entries(arDataPayload).map(([k, v]) => ({ key: k, value: String(v) })) } : {}),
    };

    const arCode = await prisma.aRCode.create({
      data: {
        referenceId,
        editPassword,
        title,
        description,
        type,
        brandColor: brand_color || '#3b82f6',
        ctaText: cta_text,
        ctaUrl: cta_url,
        metaPixelId: meta_pixel_id,
        gaMeasurementId: ga_measurement_id,
        modelId,
        userId: auth.user.id,
        settings: Object.keys(mergedSettings).length > 0 ? JSON.stringify(mergedSettings) : null,
      },
    });

    const origin = resolveRequestOrigin(req.headers);

    const arExperienceUrl = `${origin}/ar/${arCode.id}`;
    const shortUrl = `${origin}/r/${referenceId}`;
    const qrPng = await generateQRCode(arExperienceUrl, {
      color: { dark: arCode.brandColor },
    });

    const updated = await prisma.aRCode.update({
      where: { id: arCode.id },
      data: { arExperienceUrl, qrCodeUrl: qrPng },
      include: { model: true },
    });

    await persistARCodeRecord(updated);

    dispatchWebhookEvent(auth.user.id, 'code_created', {
      id: updated.id,
      referenceid: referenceId,
      title: updated.title,
      type: updated.type,
      arcode: arExperienceUrl,
    });

    return NextResponse.json(
      {
        error: 0,
        id: updated.id,
        referenceid: referenceId,
        title: updated.title,
        type: updated.type,
        arcode: arExperienceUrl,
        short_url: shortUrl,
        qr_png: qrPng,
        msg: 'generated',
        created_at: updated.createdAt,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('v1 create AR code error:', error);
    return NextResponse.json({ error: 1, msg: 'Internal API error' }, { status: 500 });
  }
}
