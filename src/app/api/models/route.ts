import { NextRequest, NextResponse } from 'next/server';
import { list } from '@vercel/blob';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { hasBlobStorage, loadPersistentRecord } from '@/lib/blob-storage';
import { persistModelRecord } from '@/lib/persistent-records';
import type { Model3D } from '@prisma/client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const localModels = await prisma.model3D.findMany({
      where: { userId: user.id },
      include: { _count: { select: { arCodes: true } } },
      orderBy: { createdAt: 'desc' },
    });

    let merged = localModels.map((m) => ({
      ...m,
      downloadUrl:
        m.fileUrl.startsWith('https://') || m.fileUrl.startsWith('/uploads/')
          ? `/api/assets/download?url=${encodeURIComponent(m.fileUrl)}&name=${encodeURIComponent(m.name.replace(/\s+/g, '_') + '.glb')}`
          : m.fileUrl,
    }));

    if (hasBlobStorage()) {
      try {
        const listed = await list({ prefix: 'state/models/', limit: 40 });
        const existingIds = new Set(localModels.map((m) => m.id));
        const remoteRecords = await Promise.all(
          listed.blobs
            .map((b) => {
              const id = b.pathname.replace('state/models/', '').replace(/\.json$/, '');
              return existingIds.has(id) ? Promise.resolve(null) : loadPersistentRecord<Model3D>('models', id);
            })
        );
        for (const rec of remoteRecords) {
          if (rec && rec.userId === user.id && !existingIds.has(rec.id)) {
            merged.push({
              ...rec,
              createdAt: new Date(rec.createdAt),
              updatedAt: new Date(rec.updatedAt),
              _count: { arCodes: 1 },
              downloadUrl:
                rec.fileUrl.startsWith('https://') || rec.fileUrl.startsWith('/uploads/')
                  ? `/api/assets/download?url=${encodeURIComponent(rec.fileUrl)}&name=${encodeURIComponent(rec.name.replace(/\s+/g, '_') + '.glb')}`
                  : rec.fileUrl,
            });
          }
        }
        merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      } catch {
        // Ignore blob list failure and return Prisma rows cleanly
      }
    }

    return NextResponse.json({ data: merged });
  } catch (error) {
    console.error('Fetch models error:', error);
    return NextResponse.json({ error: 'Failed to fetch models' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const body = await req.json();
    const { name, description, fileUrl, fileType, fileSize, format, usdzUrl } = body;

    if (!name || !fileUrl) {
      return NextResponse.json({ error: 'Name and fileUrl are required' }, { status: 400 });
    }

    const detectedFormat =
      format ||
      fileUrl.split('?')[0].split('.').pop()?.toUpperCase() ||
      'GLB';

    const model = await prisma.model3D.create({
      data: {
        name,
        description: description || 'Uploaded 3D AR asset',
        fileUrl,
        fileType: fileType || 'model/gltf-binary',
        fileSize: fileSize || 0,
        format: detectedFormat,
        usdzUrl: usdzUrl || (detectedFormat === 'USDZ' ? fileUrl : null),
        glbUrl: detectedFormat === 'GLB' ? fileUrl : null,
        status: 'ready',
        userId: user.id,
      },
    });

    await persistModelRecord(model);

    return NextResponse.json(model, { status: 201 });
  } catch (error) {
    console.error('Create model error:', error);
    return NextResponse.json({ error: 'Failed to create model' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Model ID is required' }, { status: 400 });
    }

    await prisma.model3D.delete({
      where: { id, userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete model error:', error);
    return NextResponse.json({ error: 'Failed to delete model' }, { status: 500 });
  }
}
