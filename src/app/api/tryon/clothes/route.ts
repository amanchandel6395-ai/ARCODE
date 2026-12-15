import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { isServerlessReadOnly } from '@/lib/runtime-env';

const execFileAsync = promisify(execFile);

export async function POST(req: NextRequest) {
  if (isServerlessReadOnly()) {
    const pythonBackendUrl = process.env.PYTHON_BACKEND_URL?.replace(/\/+$/, '');
    if (pythonBackendUrl) {
      const formData = await req.formData();
      const forwardRes = await fetch(`${pythonBackendUrl}/api/tryon/clothes`, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(55000),
      });
      const data = await forwardRes.json().catch(() => ({ error: 'Upstream VTON error' }));
      return NextResponse.json(data, { status: forwardRes.status });
    }
    return NextResponse.json(
      {
        error:
          'AI Clothes Try-On image synthesis requires configuring PYTHON_BACKEND_URL (dedicated Python/GPU worker) or running Local Studio. 3D Footwear/Bag Try-On & Size Calculator run natively in cloud.',
      },
      { status: 503 }
    );
  }

  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const formData = await req.formData();
    const personFile = formData.get('person') as File | null;
    const garmentFile = formData.get('garment') as File | null;
    const garmentUrl = formData.get('garmentUrl') as string | null;
    const productId = formData.get('productId') as string | null;
    const category = (formData.get('category') as string) || 'upper_body';

    if (!personFile) {
      return NextResponse.json({ error: 'Person photo is required' }, { status: 400 });
    }
    if (!garmentFile && !garmentUrl) {
      return NextResponse.json({ error: 'Garment photo or URL is required' }, { status: 400 });
    }

    const uploadDir = path.join(process.cwd(), 'public', 'uploads');
    await mkdir(uploadDir, { recursive: true });

    const pBytes = await personFile.arrayBuffer();
    const pName = `${Date.now()}-person-${personFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const personPath = path.join(uploadDir, pName);
    await writeFile(personPath, Buffer.from(pBytes));

    let garmentPath = '';
    if (garmentFile) {
      const gBytes = await garmentFile.arrayBuffer();
      const gName = `${Date.now()}-garment-${garmentFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      garmentPath = path.join(uploadDir, gName);
      await writeFile(garmentPath, Buffer.from(gBytes));
    } else if (garmentUrl) {
      if (garmentUrl.startsWith('/uploads/')) {
        garmentPath = path.join(process.cwd(), 'public', garmentUrl.replace(/^\/+/, ''));
      } else {
        const resp = await fetch(garmentUrl);
        if (!resp.ok) throw new Error('Could not download garment image');
        const arrBuf = await resp.arrayBuffer();
        const gName = `${Date.now()}-garment.jpg`;
        garmentPath = path.join(uploadDir, gName);
        await writeFile(garmentPath, Buffer.from(arrBuf));
      }
    }

    const scriptPath = path.join(process.cwd(), 'scripts', 'wearfits_ai.py');
    const { stdout } = await execFileAsync(
      'python',
      [
        scriptPath,
        '--mode', 'clothes',
        '--person', personPath,
        '--garment', garmentPath,
        '--category', category,
        '--output-dir', uploadDir,
      ],
      { maxBuffer: 10 * 1024 * 1024, timeout: 90000 }
    );

    const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
    if (!parsed.ok || !parsed.resultImageUrl) {
      throw new Error('AI Clothes Try-On failed');
    }

    const session = await prisma.tryOnSession.create({
      data: {
        category: 'clothes',
        userPhotoUrl: `/uploads/${pName}`,
        resultImageUrl: parsed.resultImageUrl,
        productId: productId || null,
        userId: user.id,
      },
    });

    if (productId) {
      await prisma.tryOnProduct.update({
        where: { id: productId },
        data: { tryOnCount: { increment: 1 } },
      }).catch(() => {});
    }

    return NextResponse.json({
      ...parsed,
      userPhotoUrl: `/uploads/${pName}`,
      session,
    }, { status: 201 });
  } catch (error: any) {
    console.error('AI Clothes Try-On error:', error);
    return NextResponse.json({ error: error?.message || 'Try-on failed' }, { status: 500 });
  }
}
