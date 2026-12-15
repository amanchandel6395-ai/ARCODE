import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { deletePersistentRecord } from '@/lib/blob-storage';
import { findARCodePersistent, persistARCodeRecord } from '@/lib/persistent-records';

interface Params {
  params: {
    id: string;
  };
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const arCode = await findARCodePersistent(params.id);

    if (!arCode) {
      return NextResponse.json({ error: 'AR Code not found' }, { status: 404 });
    }

    return NextResponse.json(arCode);
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const existing = await findARCodePersistent(params.id);
    if (!existing) {
      return NextResponse.json({ error: 'AR Code not found' }, { status: 404 });
    }
    if (existing.userId !== user.id) {
      return unauthorized();
    }

    const body = await req.json();
    let mergedSettings = existing.settings;
    if (body.settings !== undefined) {
      let prevObj: Record<string, unknown> = {};
      try {
        prevObj = existing.settings ? JSON.parse(existing.settings) : {};
      } catch {
        prevObj = {};
      }
      const nextObj =
        typeof body.settings === 'string' ? JSON.parse(body.settings) : body.settings;
      mergedSettings = JSON.stringify({ ...prevObj, ...nextObj });
    }

    const nextTitle = body.title !== undefined ? String(body.title) : existing.title;
    const nextDesc =
      body.description !== undefined ? body.description : existing.description;
    const nextBrandColor =
      body.brandColor !== undefined ? String(body.brandColor) : existing.brandColor;
    const nextCtaText = body.ctaText !== undefined ? body.ctaText : existing.ctaText;
    const nextCtaUrl = body.ctaUrl !== undefined ? body.ctaUrl : existing.ctaUrl;
    const nextStatus = body.status !== undefined ? String(body.status) : existing.status;

    // Ensure local SQLite is hydrated even on fresh serverless containers so QR ID never breaks
    if (existing.model) {
      await prisma.model3D
        .upsert({
          where: { id: existing.model.id },
          update: {},
          create: {
            id: existing.model.id,
            name: existing.model.name,
            description: existing.model.description,
            fileUrl: existing.model.fileUrl,
            glbUrl: existing.model.glbUrl,
            usdzUrl: existing.model.usdzUrl,
            fileType: existing.model.fileType,
            fileSize: existing.model.fileSize,
            format: existing.model.format,
            status: existing.model.status,
            userId: existing.model.userId,
          },
        })
        .catch(() => {});
    }

    const updated = await prisma.aRCode.upsert({
      where: { id: existing.id },
      update: {
        title: nextTitle,
        description: nextDesc,
        brandColor: nextBrandColor,
        ctaText: nextCtaText,
        ctaUrl: nextCtaUrl,
        status: nextStatus,
        settings: mergedSettings,
      },
      create: {
        id: existing.id,
        referenceId: existing.referenceId,
        title: nextTitle,
        description: nextDesc,
        type: existing.type,
        status: nextStatus,
        brandColor: nextBrandColor,
        ctaText: nextCtaText,
        ctaUrl: nextCtaUrl,
        arExperienceUrl: existing.arExperienceUrl,
        qrCodeUrl: existing.qrCodeUrl,
        scanCount: existing.scanCount,
        userId: existing.userId,
        modelId: existing.modelId,
        settings: mergedSettings,
      },
      include: { model: true },
    });

    await persistARCodeRecord(updated);

    return NextResponse.json(updated);
  } catch (err) {
    console.error('Update AR code error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const existing = await findARCodePersistent(params.id);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (existing.userId !== user.id) {
      return unauthorized();
    }

    await prisma.aRCode.deleteMany({
      where: { id: existing.id, userId: user.id },
    });
    await Promise.all([
      deletePersistentRecord('ar-codes', existing.id),
      existing.referenceId
        ? deletePersistentRecord('refs', existing.referenceId)
        : Promise.resolve(),
    ]);

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
  }
}
