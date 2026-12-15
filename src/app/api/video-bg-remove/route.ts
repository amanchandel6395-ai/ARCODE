import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { generateQRCode } from '@/lib/qr-generator';
import { generateReferenceId } from '@/lib/api-auth';
import { isServerlessReadOnly } from '@/lib/runtime-env';
import { hasBlobStorage, savePublicAsset } from '@/lib/blob-storage';
import { persistARCodeRecord } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';

const execFileAsync = promisify(execFile);

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || 'Transparent 3D AR Video';
    const removeBg = (formData.get('removeBg') as string) !== 'false';
    const requestedKeyColor = (formData.get('keyColor') as string) || '#00ff00';
    const rawDepth = parseFloat((formData.get('depth25D') as string) || '0.78');
    const depth25D = Number.isFinite(rawDepth) ? Math.max(0, Math.min(1.2, rawDepth)) : 0.78;
    const cleanCornerLogo = (formData.get('cleanCornerLogo') as string) !== 'false';
    const autoOpenCamera = (formData.get('autoOpenCamera') as string) !== 'false';
    const enablePhotoCapture = (formData.get('enablePhotoCapture') as string) !== 'false';
    const enableVideoRecord = (formData.get('enableVideoRecord') as string) !== 'false';
    const rawTol = parseFloat((formData.get('tolerance') as string) || '0.42');
    const tolerance = Number.isFinite(rawTol) ? Math.max(0.12, Math.min(0.78, rawTol)) : 0.42;
    const rawSmooth = parseFloat((formData.get('smoothness') as string) || '0.16');
    const smoothness = Number.isFinite(rawSmooth) ? Math.max(0.04, Math.min(0.45, rawSmooth)) : 0.16;
    const rawScale = parseFloat((formData.get('scale') as string) || '1.0');
    const scale = Number.isFinite(rawScale) ? Math.max(0.45, Math.min(2.0, rawScale)) : 1.0;

    if (!file) {
      return NextResponse.json({ error: 'No video file provided' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    if (buffer.length === 0) {
      return NextResponse.json({ error: 'Uploaded video file is empty' }, { status: 400 });
    }

    const pythonBackendUrl = process.env.PYTHON_BACKEND_URL?.replace(/\/+$/, '');
    let finalVideoUrl = '';
    let keyColor = requestedKeyColor;
    let bgMode = 'chroma_client';
    let elapsedMs = 0;

    if (isServerlessReadOnly()) {
      // If external GPU/FFmpeg microservice is configured and user asked for non-chroma AI removal, forward there
      if (pythonBackendUrl && removeBg) {
        const forwardFd = new FormData();
        forwardFd.append('file', new Blob([new Uint8Array(buffer)], { type: file.type || 'video/mp4' }), file.name);
        forwardFd.append('title', title);
        forwardFd.append('removeBg', 'true');
        const extRes = await fetch(`${pythonBackendUrl}/api/video-bg-remove`, {
          method: 'POST',
          body: forwardFd,
          signal: AbortSignal.timeout(55000),
        });
        if (extRes.ok) {
          return NextResponse.json(await extRes.json(), { status: 201 });
        }
      }

      if (!hasBlobStorage()) {
        return NextResponse.json(
          {
            error:
              'Video storage requires Vercel Blob (BLOB_READ_WRITE_TOKEN) or external PYTHON_BACKEND_URL.',
          },
          { status: 503 }
        );
      }

      const stored = await savePublicAsset(file.name, buffer, file.type || 'video/mp4', 'videos');
      finalVideoUrl = stored.url;
      keyColor = removeBg ? requestedKeyColor : '#033b20';
      bgMode = removeBg ? 'realtime_webgl_chroma' : 'direct';
    } else {
      const uploadDir = path.join(process.cwd(), 'public', 'uploads');
      await mkdir(uploadDir, { recursive: true });

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const rawPath = path.join(uploadDir, `${Date.now()}-${safeName}`);
      await writeFile(rawPath, buffer);
      finalVideoUrl = `/uploads/${path.basename(rawPath)}`;

      if (removeBg) {
        const scriptPath = path.join(process.cwd(), 'scripts', 'remove_video_bg.py');
        const { stdout } = await execFileAsync(
          'python',
          [scriptPath, '--input', rawPath, '--output-dir', uploadDir],
          { maxBuffer: 10 * 1024 * 1024, timeout: 180000 }
        );
        const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
        if (parsed.ok && parsed.videoUrl) {
          finalVideoUrl = parsed.videoUrl;
          keyColor = parsed.keyColor || '#00ff00';
          bgMode = parsed.mode || 'ai_bg_removed';
          elapsedMs = parsed.elapsedMs || 0;
        }
      }
    }

    const activeOrigin = resolveRequestOrigin(req.headers);
    const referenceId = generateReferenceId(8);
    const arCode = await prisma.aRCode.create({
      data: {
        referenceId,
        title,
        description: 'Background-removed 2D video projected as a 3D hologram in Augmented Reality.',
        type: 'ar_video',
        status: 'active',
        brandColor: '#10b981',
        ctaText: 'Open Fullscreen AR',
        userId: user.id,
        settings: JSON.stringify({
          videoUrl: finalVideoUrl,
          keyColor,
          chromaKey: removeBg,
          depth25D,
          cleanCornerLogo,
          autoOpenCamera,
          enablePhotoCapture,
          enableVideoRecord,
          tolerance,
          smoothness,
          scale,
          autoPlay: true,
          loop: true,
          bgMode,
        }),
      },
    });

    const arExperienceUrl = `${activeOrigin}/ar/${arCode.id}`;
    const qrCodeUrl = await generateQRCode(arExperienceUrl, { color: { dark: '#10b981' } });

    const updated = await prisma.aRCode.update({
      where: { id: arCode.id },
      data: { arExperienceUrl, qrCodeUrl, ctaUrl: arExperienceUrl },
      include: { model: true },
    });

    await persistARCodeRecord(updated);

    return NextResponse.json(
      {
        ok: true,
        bgMode,
        keyColor,
        videoUrl: finalVideoUrl,
        elapsedMs,
        arCode: updated,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Video BG remove error:', error);
    return NextResponse.json(
      { error: error?.message || 'Video background removal failed' },
      { status: 500 }
    );
  }
}
