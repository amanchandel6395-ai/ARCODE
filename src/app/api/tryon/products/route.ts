import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { list } from '@vercel/blob';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { isServerlessReadOnly } from '@/lib/runtime-env';
import { hasBlobStorage, loadPersistentRecord, savePublicAsset } from '@/lib/blob-storage';
import { buildWallArtGlb } from '@/lib/glb-builder';
import { persistTryOnProductRecord } from '@/lib/persistent-records';
import type { TryOnProduct } from '@prisma/client';

const execFileAsync = promisify(execFile);

const DEFAULT_SIZE_CHART = JSON.stringify([
  { eu: 38, us: 5.5, uk: 5, mm: 240, widthMm: 92 },
  { eu: 39, us: 6.5, uk: 6, mm: 248, widthMm: 94 },
  { eu: 40, us: 7, uk: 6.5, mm: 255, widthMm: 96 },
  { eu: 41, us: 8, uk: 7, mm: 262, widthMm: 98 },
  { eu: 42, us: 8.5, uk: 7.5, mm: 268, widthMm: 100 },
  { eu: 43, us: 9.5, uk: 8.5, mm: 275, widthMm: 103 },
  { eu: 44, us: 10, uk: 9, mm: 282, widthMm: 105 },
  { eu: 45, us: 11, uk: 10, mm: 290, widthMm: 108 },
]);

async function ensureStarterProducts(userId: string) {
  const count = await prisma.tryOnProduct.count({ where: { userId } });
  if (count > 0) return;

  await prisma.tryOnProduct.createMany({
    data: [
      {
        name: 'AeroRunner Pro Sneaker',
        brand: 'Nike',
        category: 'footwear',
        sku: 'WF-SHOE-001',
        imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop',
        glbUrl: '/uploads/wearfits-sneaker.glb',
        dimensions: JSON.stringify({ lengthCm: 29.5, widthCm: 10.5, heightCm: 12.0 }),
        sizeChart: DEFAULT_SIZE_CHART,
        userId,
      },
      {
        name: 'Milano Leather Tote Bag',
        brand: 'Zara',
        category: 'bag',
        sku: 'WF-BAG-002',
        imageUrl: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=600&auto=format&fit=crop',
        glbUrl: '/uploads/gold-gem.glb',
        dimensions: JSON.stringify({ lengthCm: 36.0, widthCm: 14.0, heightCm: 28.0 }),
        userId,
      },
      {
        name: 'Classic Street Denim Jacket',
        brand: 'Zara',
        category: 'clothes',
        sku: 'WF-APP-003',
        imageUrl: 'https://images.unsplash.com/photo-1576995853123-5a10305d93c0?w=600&auto=format&fit=crop',
        dimensions: JSON.stringify({ lengthCm: 66.0, widthCm: 54.0, heightCm: 3.0 }),
        userId,
      },
      {
        name: 'Essential Cotton Hoodie',
        brand: 'Adidas',
        category: 'clothes',
        sku: 'WF-APP-004',
        imageUrl: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop',
        dimensions: JSON.stringify({ lengthCm: 70.0, widthCm: 58.0, heightCm: 4.0 }),
        userId,
      },
    ],
  });
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  await ensureStarterProducts(user.id);
  const category = req.nextUrl.searchParams.get('category');

  const where: any = { userId: user.id };
  if (category && category !== 'all') where.category = category;

  const localProducts = await prisma.tryOnProduct.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });

  const products = [...localProducts];
  if (hasBlobStorage()) {
    try {
      const listed = await list({ prefix: 'state/tryon-products/', limit: 40 });
      const seen = new Set(localProducts.map((p) => p.id));
      const extras = await Promise.all(
        listed.blobs.map((b) => {
          const id = b.pathname.replace('state/tryon-products/', '').replace(/\.json$/, '');
          return seen.has(id) ? Promise.resolve(null) : loadPersistentRecord<TryOnProduct>('tryon-products', id);
        })
      );
      for (const item of extras) {
        if (
          item &&
          item.userId === user.id &&
          !seen.has(item.id) &&
          (!category || category === 'all' || item.category === category)
        ) {
          products.push({
            ...item,
            createdAt: new Date(item.createdAt),
            updatedAt: new Date(item.updatedAt),
          });
        }
      }
      products.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch {
      // ignore remote list error
    }
  }

  return NextResponse.json({ data: products });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const contentType = req.headers.get('content-type') || '';

    let name = '';
    let brand = 'WearFits Studio';
    let category = 'footwear';
    let imageUrl = '';
    let glbUrl: string | null = null;
    let usdzUrl: string | null = null;
    let auto3d = true;
    let localImgPath = '';
    let imgBuffer: Buffer | null = null;
    let imgMime = 'image/png';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      name = (formData.get('name') as string) || 'Custom Product';
      brand = (formData.get('brand') as string) || 'WearFits Studio';
      category = (formData.get('category') as string) || 'footwear';
      auto3d = (formData.get('auto3d') as string) !== 'false';
      const file = formData.get('file') as File | null;
      const glbFile = formData.get('glbFile') as File | null;

      if (!file) {
        return NextResponse.json({ error: 'Product image is required' }, { status: 400 });
      }

      imgBuffer = Buffer.from(await file.arrayBuffer());
      imgMime = file.type || 'image/png';

      if (isServerlessReadOnly()) {
        const storedImg = await savePublicAsset(file.name, imgBuffer, imgMime, 'tryon');
        imageUrl = storedImg.url;

        if (glbFile) {
          const gBytes = Buffer.from(await glbFile.arrayBuffer());
          const storedGlb = await savePublicAsset(glbFile.name, gBytes, 'model/gltf-binary', 'tryon');
          glbUrl = storedGlb.url;
        }
      } else {
        const uploadDir = path.join(process.cwd(), 'public', 'uploads');
        await mkdir(uploadDir, { recursive: true });
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const imgName = `${Date.now()}-${safeName}`;
        localImgPath = path.join(uploadDir, imgName);
        await writeFile(localImgPath, imgBuffer);
        imageUrl = `/uploads/${imgName}`;

        if (glbFile) {
          const gBytes = Buffer.from(await glbFile.arrayBuffer());
          const gName = `${Date.now()}-${glbFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          await writeFile(path.join(uploadDir, gName), gBytes);
          glbUrl = `/uploads/${gName}`;
        }
      }
    } else {
      const body = await req.json();
      name = body.name;
      brand = body.brand || brand;
      category = body.category || category;
      imageUrl = body.imageUrl;
      glbUrl = body.glbUrl || null;
      usdzUrl = body.usdzUrl || null;
      auto3d = body.auto3d ?? false;
    }

    if (!name || !imageUrl) {
      return NextResponse.json({ error: 'Name and image are required' }, { status: 400 });
    }

    if (auto3d && !glbUrl && category !== 'clothes') {
      try {
        if (!isServerlessReadOnly() && localImgPath) {
          const uploadDir = path.join(process.cwd(), 'public', 'uploads');
          const scriptPath = path.join(process.cwd(), 'scripts', 'wearfits_ai.py');
          const { stdout } = await execFileAsync(
            'python',
            [scriptPath, '--mode', 'product_3d', '--input', localImgPath, '--output-dir', uploadDir],
            { timeout: 60000 }
          );
          const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
          if (parsed.ok) {
            glbUrl = parsed.glbUrl;
            usdzUrl = parsed.usdzUrl;
          }
        } else if (imgBuffer) {
          const glbBuf = buildWallArtGlb(imgBuffer, imgMime, {
            borderless: true,
            heightM: 0.45,
          });
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
          const storedGlb = await savePublicAsset(`${slug}.glb`, glbBuf, 'model/gltf-binary', 'tryon');
          glbUrl = storedGlb.url;
        }
      } catch (e) {
        console.error('Product 2D-to-3D warning:', e);
      }
    }

    const product = await prisma.tryOnProduct.create({
      data: {
        name,
        brand,
        category,
        imageUrl,
        glbUrl,
        usdzUrl,
        sizeChart: category === 'footwear' ? DEFAULT_SIZE_CHART : null,
        userId: user.id,
      },
    });

    await persistTryOnProductRecord(product);

    return NextResponse.json(product, { status: 201 });
  } catch (error: any) {
    console.error('TryOn product create error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to create product' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Product ID required' }, { status: 400 });

  await prisma.tryOnProduct.delete({ where: { id, userId: user.id } });
  return NextResponse.json({ success: true });
}
