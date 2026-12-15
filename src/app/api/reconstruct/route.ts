import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, mkdir, readFile } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { generateQRCode } from '@/lib/qr-generator';
import { reconstructViaCloudNode } from '@/lib/cloud-3d';
import { isServerlessReadOnly } from '@/lib/runtime-env';
import { hasBlobStorage, savePublicAsset } from '@/lib/blob-storage';
import { parseGlbStats } from '@/lib/glb-builder';
import { persistARCodeRecord } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);

async function fetchOrReadImageBuffer(candidateUrl: string): Promise<{ imageBuffer: Buffer; mimeType: string }> {
  if (candidateUrl.startsWith('data:image/')) {
    const match = candidateUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) throw new Error('Invalid base64 image data URI');
    return { mimeType: match[1], imageBuffer: Buffer.from(match[2], 'base64') };
  }

  if (candidateUrl.startsWith('https://') || candidateUrl.startsWith('http://')) {
    const res = await fetch(candidateUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Failed to fetch input image (${res.status})`);
    const mimeType = res.headers.get('content-type') || 'image/png';
    return { mimeType, imageBuffer: Buffer.from(await res.arrayBuffer()) };
  }

  const localPublicPath = path.join(process.cwd(), 'public', candidateUrl.replace(/^\/+/, ''));
  const imageBuffer = await readFile(localPublicPath);
  const ext = path.extname(localPublicPath).toLowerCase();
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  return { imageBuffer, mimeType };
}

async function resolveInputImageBuffer(
  contentType: string,
  req: NextRequest
): Promise<{
  imageBuffer: Buffer;
  mimeType: string;
  mode: 'mesh' | 'splat';
  title: string;
  originalName: string;
  rawFile?: File | null;
}> {
  let mode: 'mesh' | 'splat' = 'mesh';
  let title = 'Reconstructed 3D Asset';
  let originalName = 'asset.png';

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const previewImage = formData.get('previewImage') as File | null;
    const file = formData.get('file') as File | null;
    mode = (formData.get('mode') as string) === 'splat' ? 'splat' : 'mesh';
    title = (formData.get('title') as string) || title;

    if (previewImage) {
      return {
        imageBuffer: Buffer.from(await previewImage.arrayBuffer()),
        mimeType: previewImage.type || 'image/png',
        mode,
        title,
        originalName: file?.name || previewImage.name || originalName,
        rawFile: file,
      };
    }

    if (!file) throw new Error('No image or video file provided');
    if (!file.type.startsWith('image/')) {
      throw new Error('Please upload a PNG/JPG photo or allow browser video frame capture before submitting.');
    }

    return {
      imageBuffer: Buffer.from(await file.arrayBuffer()),
      mimeType: file.type || 'image/png',
      mode,
      title,
      originalName: file.name || originalName,
      rawFile: file,
    };
  }

  const body = await req.json();
  mode = body.mode === 'splat' ? 'splat' : 'mesh';
  title = body.title || title;
  const candidateUrl: string =
    body.previewImageUrl ||
    (/\.(png|jpe?g|webp)$/i.test(body.fileUrl || '') ? body.fileUrl : '/uploads/1796331872336-2.png');
  originalName = path.basename(candidateUrl.split('?')[0]) || originalName;

  const loaded = await fetchOrReadImageBuffer(candidateUrl);
  return { ...loaded, mode, title, originalName };
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const startedAt = Date.now();

  try {
    const contentType = req.headers.get('content-type') || '';

    let mode: 'mesh' | 'splat' = 'mesh';
    let title = 'Reconstructed 3D Asset';
    let originalName = 'asset';
    let recon: {
      ok: boolean;
      mode: string;
      engine?: string;
      device: string;
      glbUrl: string;
      downloadUrl?: string;
      glbSize: number;
      vertices: number;
      triangles: number;
      points?: number;
      plyUrl?: string;
      splatUrl?: string;
      storage?: string;
    };

    if (isServerlessReadOnly()) {
      const resolved = await resolveInputImageBuffer(contentType, req);
      mode = resolved.mode;
      title = resolved.title;
      originalName = resolved.originalName;

      if (resolved.imageBuffer.length === 0) {
        return NextResponse.json({ error: 'Input image is empty' }, { status: 400 });
      }

      const cloud = await reconstructViaCloudNode(resolved.imageBuffer, resolved.mimeType);
      const glbStats = parseGlbStats(cloud.glbBuffer);
      if (!glbStats.valid) {
        throw new Error(`Cloud engine (${cloud.engine}) returned invalid GLB output`);
      }

      let glbUrl: string;
      let downloadUrl: string;
      let storageMode: string;

      if (hasBlobStorage()) {
        const safeBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
        const stored = await savePublicAsset(
          `${safeBase}-${Date.now()}.glb`,
          cloud.glbBuffer,
          'model/gltf-binary',
          'models'
        );
        glbUrl = stored.url;
        downloadUrl = `/api/assets/download?url=${encodeURIComponent(stored.url)}&name=${encodeURIComponent(`${safeBase}.glb`)}`;
        storageMode = stored.storage;
      } else {
        glbUrl = `data:model/gltf-binary;base64,${cloud.glbBuffer.toString('base64')}`;
        downloadUrl = glbUrl;
        storageMode = 'inline-data-uri';
      }

      recon = {
        ok: true,
        mode,
        engine: cloud.engine,
        device: cloud.engine,
        glbUrl,
        downloadUrl,
        glbSize: cloud.glbSize,
        vertices: glbStats.vertices,
        triangles: glbStats.triangles,
        points: mode === 'splat' ? glbStats.vertices : undefined,
        storage: storageMode,
      };
    } else {
      const uploadDir = path.join(process.cwd(), 'public', 'uploads');
      await mkdir(uploadDir, { recursive: true });

      let inputFilePath = '';
      if (contentType.includes('multipart/form-data')) {
        const formData = await req.formData();
        const file = formData.get('file') as File | null;
        mode = (formData.get('mode') as string) === 'splat' ? 'splat' : 'mesh';
        title = (formData.get('title') as string) || title;
        if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        originalName = file.name;
        const bytes = await file.arrayBuffer();
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        inputFilePath = path.join(uploadDir, `${Date.now()}-${safeName}`);
        await writeFile(inputFilePath, Buffer.from(bytes));
      } else {
        const body = await req.json();
        mode = body.mode === 'splat' ? 'splat' : 'mesh';
        title = body.title || title;
        const fileUrl: string = body.fileUrl || '/uploads/user-video-portrait.mp4';
        originalName = path.basename(fileUrl);
        inputFilePath = path.join(process.cwd(), 'public', fileUrl.replace(/^\/+/, ''));
      }

      const scriptPath = path.join(process.cwd(), 'scripts', 'reconstruct_3d.py');
      const { stdout } = await execFileAsync(
        'python',
        [scriptPath, '--input', inputFilePath, '--output-dir', uploadDir, '--mode', mode],
        { maxBuffer: 10 * 1024 * 1024, timeout: 240000 }
      );
      const lines = stdout.trim().split(/\r?\n/);
      recon = JSON.parse(lines[lines.length - 1]);
      if (!recon.ok || !recon.glbUrl) {
        throw new Error('3D reconstruction failed to produce a GLB asset');
      }
      recon.downloadUrl = recon.glbUrl.startsWith('/uploads/')
        ? `/api/assets/download?url=${encodeURIComponent(recon.glbUrl)}`
        : recon.glbUrl;
    }

    const model = await prisma.model3D.create({
      data: {
        name: `${title} (${mode.toUpperCase()})`,
        description: `3D mesh reconstructed from ${originalName} via ${recon.engine || recon.device}`,
        fileUrl: recon.glbUrl,
        glbUrl: recon.glbUrl,
        fileType: 'model/gltf-binary',
        fileSize: recon.glbSize || 0,
        format: 'GLB',
        status: 'ready',
        userId: user.id,
        metadata: JSON.stringify({
          mode: recon.mode,
          engine: recon.engine,
          device: recon.device,
          glbSize: recon.glbSize,
          vertices: recon.vertices,
          triangles: recon.triangles,
          storage: recon.storage || 'local-fs',
        }),
      },
    });

    const activeOrigin = resolveRequestOrigin(req.headers);
    const ctaDownloadUrl = recon.downloadUrl && !recon.downloadUrl.startsWith('data:')
      ? recon.downloadUrl
      : !recon.glbUrl.startsWith('data:')
      ? recon.glbUrl
      : undefined;

    const arCode = await prisma.aRCode.create({
      data: {
        title,
        description: `Real 3D mesh reconstructed via ${recon.device}`,
        type: '3d_model',
        status: 'active',
        brandColor: mode === 'splat' ? '#0d9488' : '#0891b2',
        ctaText: ctaDownloadUrl ? 'Download GLB' : undefined,
        ctaUrl: ctaDownloadUrl,
        userId: user.id,
        modelId: model.id,
        settings: JSON.stringify({
          autoRotate: true,
          shadowIntensity: 1.2,
          exposure: 1.1,
          reconMode: mode,
          plyUrl: recon.plyUrl,
          splatUrl: recon.splatUrl,
        }),
      },
    });

    const arExperienceUrl = `${activeOrigin}/ar/${arCode.id}`;
    const qrCodeUrl = await generateQRCode(arExperienceUrl, {
      color: { dark: arCode.brandColor },
    });

    const updatedCode = await prisma.aRCode.update({
      where: { id: arCode.id },
      data: { arExperienceUrl, qrCodeUrl },
      include: { model: true },
    });

    await persistARCodeRecord(updatedCode);

    return NextResponse.json({
      ...recon,
      elapsedMs: Date.now() - startedAt,
      model,
      arCode: updatedCode,
    });
  } catch (error: any) {
    console.error('3D Reconstruction error:', error);
    const msg = error?.message || '3D reconstruction failed';
    const status = msg.includes('Cloud 3D AI unavailable') ? 503 : msg.includes('empty') || msg.includes('Please upload') ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
