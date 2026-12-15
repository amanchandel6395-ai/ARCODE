import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { isServerlessReadOnly } from '@/lib/runtime-env';
import { savePublicAsset } from '@/lib/blob-storage';

const execFileAsync = promisify(execFile);

const BRAND_OFFSETS_MM: Record<string, number> = {
  Nike: 3,
  Adidas: 0,
  Puma: 2,
  Zara: -2,
  'WearFits Studio': 0,
};

const SIZE_CHART = [
  { eu: 38, us: 5.5, uk: 5, mm: 240, widthMm: 92 },
  { eu: 39, us: 6.5, uk: 6, mm: 248, widthMm: 94 },
  { eu: 40, us: 7, uk: 6.5, mm: 255, widthMm: 96 },
  { eu: 41, us: 8, uk: 7, mm: 262, widthMm: 98 },
  { eu: 42, us: 8.5, uk: 7.5, mm: 268, widthMm: 100 },
  { eu: 43, us: 9.5, uk: 8.5, mm: 275, widthMm: 103 },
  { eu: 44, us: 10, uk: 9, mm: 282, widthMm: 105 },
  { eu: 45, us: 11, uk: 10, mm: 290, widthMm: 108 },
];

function evaluateFit(footLengthMm: number, footWidthMm: number, brand: string) {
  const offset = BRAND_OFFSETS_MM[brand] ?? 0;
  const targetMm = footLengthMm + 5 + offset;

  let best = SIZE_CHART[0];
  let minDiff = Infinity;
  for (const row of SIZE_CHART) {
    const diff = Math.abs(row.mm - targetMm);
    if (diff < minDiff) {
      minDiff = diff;
      best = row;
    }
  }

  const lenDiff = best.mm - footLengthMm;
  const widthDiff = best.widthMm - footWidthMm;

  const toeBox = lenDiff < 3 ? 'Tight' : lenDiff <= 9 ? 'Perfect' : 'Loose';
  const width = widthDiff < -2 ? 'Tight' : widthDiff <= 4 ? 'Perfect' : 'Loose';
  const arch = widthDiff < -1 ? 'Snug' : 'Perfect';
  const heel = lenDiff > 10 ? 'Loose' : 'Perfect';

  const fitScore = Math.max(
    72,
    Math.min(99, Math.round(98 - Math.abs(lenDiff - 6) * 2.2 - Math.abs(widthDiff - 1) * 1.8))
  );

  return {
    recommendedSize: `EU ${best.eu} / US ${best.us} / UK ${best.uk}`,
    sizeDetails: best,
    fitScore,
    fitHeatmap: { toeBox, width, arch, heel },
  };
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const contentType = req.headers.get('content-type') || '';
    let footLengthMm = 262;
    let footWidthMm = 98;
    let brand = 'Nike';
    let productId: string | null = null;
    let userPhotoUrl: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      brand = (formData.get('brand') as string) || 'Nike';
      productId = (formData.get('productId') as string) || null;
      const footFile = formData.get('file') as File | null;
      footLengthMm = parseFloat((formData.get('footLengthMm') as string) || '262');
      footWidthMm = parseFloat((formData.get('footWidthMm') as string) || '98');

      if (footFile) {
        const bytes = Buffer.from(await footFile.arrayBuffer());
        if (isServerlessReadOnly()) {
          const stored = await savePublicAsset(
            `foot-${footFile.name}`,
            bytes,
            footFile.type || 'image/jpeg',
            'tryon'
          );
          userPhotoUrl = stored.url;
        } else {
          const uploadDir = path.join(process.cwd(), 'public', 'uploads');
          await mkdir(uploadDir, { recursive: true });
          const fName = `${Date.now()}-foot-${footFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const footPath = path.join(uploadDir, fName);
          await writeFile(footPath, bytes);
          userPhotoUrl = `/uploads/${fName}`;

          const scriptPath = path.join(process.cwd(), 'scripts', 'wearfits_ai.py');
          const { stdout } = await execFileAsync(
            'python',
            [scriptPath, '--mode', 'foot_scan', '--input', footPath],
            { timeout: 60000 }
          );
          const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
          if (parsed.ok) {
            footLengthMm = parsed.footLengthMm;
            footWidthMm = parsed.footWidthMm;
          }
        }
      }
    } else {
      const body = await req.json();
      footLengthMm = Number(body.footLengthMm || 262);
      footWidthMm = Number(body.footWidthMm || 98);
      brand = body.brand || 'Nike';
      productId = body.productId || null;
    }

    const fit = evaluateFit(footLengthMm, footWidthMm, brand);

    const session = await prisma.tryOnSession.create({
      data: {
        category: 'footwear_size',
        userPhotoUrl,
        recommendedSize: fit.recommendedSize,
        fitScore: fit.fitScore,
        fitHeatmap: JSON.stringify(fit.fitHeatmap),
        footLengthMm,
        footWidthMm,
        productId,
        userId: user.id,
      },
    });

    return NextResponse.json({
      ok: true,
      brand,
      footLengthMm,
      footWidthMm,
      ...fit,
      session,
    });
  } catch (error: any) {
    console.error('Size recommend error:', error);
    return NextResponse.json({ error: error?.message || 'Size calculation failed' }, { status: 500 });
  }
}
