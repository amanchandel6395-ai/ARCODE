import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile } from 'fs/promises';
import path from 'path';
import { list } from '@vercel/blob';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { generateQRCode } from '@/lib/qr-generator';
import { isServerlessReadOnly } from '@/lib/runtime-env';
import { hasBlobStorage, loadPersistentRecord, savePublicAsset } from '@/lib/blob-storage';
import { buildWallArtGlb } from '@/lib/glb-builder';
import { persistARCodeRecord, type ARCodeWithModel } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';

const execFileAsync = promisify(execFile);

async function loadPhotoBytes(photoUrl: string): Promise<{ buf: Buffer; mimeType: string }> {
  if (photoUrl.startsWith('data:image/')) {
    const m = photoUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!m) throw new Error('Invalid base64 image data URI');
    return { mimeType: m[1], buf: Buffer.from(m[2], 'base64') };
  }
  if (photoUrl.startsWith('https://') || photoUrl.startsWith('http://')) {
    const r = await fetch(photoUrl, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`Failed to fetch photo (${r.status})`);
    return {
      mimeType: r.headers.get('content-type') || 'image/png',
      buf: Buffer.from(await r.arrayBuffer()),
    };
  }
  const abs = path.join(process.cwd(), 'public', photoUrl.replace(/^\/+/, ''));
  const buf = await readFile(abs);
  const ext = path.extname(abs).toLowerCase();
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  return { buf, mimeType };
}

// GET /api/ar-codes - List all AR codes for the authenticated user
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const searchParams = req.nextUrl.searchParams;
  const page = parseInt(searchParams.get('page') || '1');
  const limit = parseInt(searchParams.get('limit') || '20');
  const type = searchParams.get('type');
  const status = searchParams.get('status');

  const where: any = { userId: user.id };
  if (type) where.type = type;
  if (status) where.status = status;

  const [localCodes, localTotal] = await Promise.all([
    prisma.aRCode.findMany({
      where,
      include: { model: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.aRCode.count({ where }),
  ]);

  let arCodes = [...localCodes];
  let total = localTotal;

  if (page === 1 && hasBlobStorage()) {
    try {
      const listed = await list({ prefix: 'state/ar-codes/', limit: 40 });
      const existingIds = new Set(localCodes.map((c) => c.id));
      const extras = await Promise.all(
        listed.blobs.map((b) => {
          const id = b.pathname.replace('state/ar-codes/', '').replace(/\.json$/, '');
          return existingIds.has(id) ? Promise.resolve(null) : loadPersistentRecord<ARCodeWithModel>('ar-codes', id);
        })
      );
      for (const item of extras) {
        if (
          item &&
          item.userId === user.id &&
          !existingIds.has(item.id) &&
          (!type || item.type === type) &&
          (!status || item.status === status)
        ) {
          arCodes.push({
            ...item,
            createdAt: new Date(item.createdAt),
            updatedAt: new Date(item.updatedAt),
          });
          total += 1;
        }
      }
      arCodes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      arCodes = arCodes.slice(0, limit);
    } catch {
      // ignore remote list error and serve local rows
    }
  }

  return NextResponse.json({
    data: arCodes,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}

// POST /api/ar-codes - Create a new AR code
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const body = await req.json();
    const { title, description, type, modelId, settings, brandColor, ctaText, ctaUrl } = body;

    if (!title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    let resolvedModelId = modelId;

    // For ar_photo with a photo URL/data URI, generate a real 3D wall-mountable GLB (Node native in cloud, Python locally)
    if (type === 'ar_photo' && !resolvedModelId && settings?.photoUrl) {
      try {
        const isBorderless = settings.frameStyle === 'borderless' || settings.frameWidth === 0;
        let glbUrl: string | null = null;
        let usdzUrl: string | null = null;
        let glbSize = 0;

        if (!isServerlessReadOnly() && String(settings.photoUrl).startsWith('/uploads/')) {
          const inputImg = path.join(process.cwd(), 'public', String(settings.photoUrl).replace(/^\/+/, ''));
          const outputDir = path.join(process.cwd(), 'public', 'uploads');
          const scriptPath = path.join(process.cwd(), 'scripts', 'photo_to_wall_glb.py');
          const { stdout } = await execFileAsync(
            'python',
            [
              scriptPath,
              '--input',
              inputImg,
              '--output-dir',
              outputDir,
              '--borderless',
              isBorderless ? 'true' : 'false',
              '--frame-color',
              brandColor || '#111827',
            ],
            { timeout: 30000 }
          );
          const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
          if (parsed.ok && parsed.glbUrl) {
            glbUrl = parsed.glbUrl;
            usdzUrl = parsed.usdzUrl || null;
            glbSize = parsed.glbSize || 0;
          }
        } else {
          const { buf, mimeType } = await loadPhotoBytes(String(settings.photoUrl));
          const glbBuf = buildWallArtGlb(buf, mimeType, {
            borderless: isBorderless,
            frameColor: brandColor || '#111827',
            heightM: 0.75,
          });
          glbSize = glbBuf.length;
          if (hasBlobStorage() || !isServerlessReadOnly()) {
            const safeSlug = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wall-art';
            const stored = await savePublicAsset(`${safeSlug}.glb`, glbBuf, 'model/gltf-binary', 'models');
            glbUrl = stored.url;
          } else {
            glbUrl = `data:model/gltf-binary;base64,${glbBuf.toString('base64')}`;
          }
        }

        if (glbUrl) {
          const wallModel = await prisma.model3D.create({
            data: {
              name: `${title} Wall AR`,
              description: 'Surface-anchored 3D wall artwork',
              fileUrl: glbUrl,
              glbUrl,
              usdzUrl,
              fileType: 'model/gltf-binary',
              fileSize: glbSize,
              format: 'GLB',
              status: 'ready',
              userId: user.id,
            },
          });
          resolvedModelId = wallModel.id;
        }
      } catch (e) {
        console.error('Wall GLB conversion warning:', e);
      }
    }

    const activeOrigin = resolveRequestOrigin(req.headers);
    const cleanCtaUrl =
      ctaUrl && !String(ctaUrl).includes('trycloudflare.com')
        ? ctaUrl
        : undefined;

    // Ensure Blob-persisted Model3D records exist in local SQLite before FK link
    if (resolvedModelId) {
      const localModel = await prisma.model3D.findUnique({ where: { id: resolvedModelId } });
      if (!localModel) {
        const remoteModel = await loadPersistentRecord<{
          id: string;
          name: string;
          description?: string | null;
          fileUrl: string;
          glbUrl?: string | null;
          usdzUrl?: string | null;
          fileType?: string | null;
          fileSize?: number;
          format?: string | null;
          status?: string | null;
        }>('models', resolvedModelId);
        if (remoteModel?.fileUrl) {
          await prisma.model3D.create({
            data: {
              id: remoteModel.id,
              name: remoteModel.name || title,
              description: remoteModel.description || null,
              fileUrl: remoteModel.fileUrl,
              glbUrl: remoteModel.glbUrl || remoteModel.fileUrl,
              usdzUrl: remoteModel.usdzUrl || null,
              fileType: remoteModel.fileType || 'model/gltf-binary',
              fileSize: remoteModel.fileSize || 0,
              format: remoteModel.format || 'GLB',
              status: remoteModel.status || 'ready',
              userId: user.id,
            },
          });
        } else {
          resolvedModelId = undefined;
        }
      }
    }

    // Create AR code
    const arCode = await prisma.aRCode.create({
      data: {
        title,
        description,
        type: type || '3d_model',
        modelId: resolvedModelId,
        userId: user.id,
        brandColor: brandColor || '#3b82f6',
        ctaText: cleanCtaUrl ? ctaText : undefined,
        ctaUrl: cleanCtaUrl,
        settings: settings ? JSON.stringify(settings) : null,
      },
    });

    const arExperienceUrl = `${activeOrigin}/ar/${arCode.id}`;
    const qrCodeDataUrl = await generateQRCode(arExperienceUrl, {
      color: { dark: brandColor || '#000000' },
    });

    const updatedCode = await prisma.aRCode.update({
      where: { id: arCode.id },
      data: {
        qrCodeUrl: qrCodeDataUrl,
        arExperienceUrl,
      },
      include: { model: true },
    });

    await persistARCodeRecord(updatedCode);

    return NextResponse.json(updatedCode, { status: 201 });
  } catch (error) {
    console.error('Create AR code error:', error);
    return NextResponse.json({ error: 'Failed to create AR code' }, { status: 500 });
  }
}
