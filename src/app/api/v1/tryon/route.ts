import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid x-api-key' }, { status: 401 });
  }

  const category = req.nextUrl.searchParams.get('category');
  const where: any = { userId: auth.user.id };
  if (category) where.category = category;

  const products = await prisma.tryOnProduct.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || (host?.includes('trycloudflare.com') ? 'https' : 'http');
  const origin = host ? `${proto}://${host}` : 'http://localhost:3000';

  return NextResponse.json({
    error: 0,
    products: products.map((p) => ({
      ...p,
      tryon_url: `${origin}/tryon/${p.id}`,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid x-api-key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { name, brand, category = 'footwear', sku, image_url, glb_url, usdz_url } = body;

    if (!name || !image_url) {
      return NextResponse.json({ error: 1, msg: 'name and image_url are required' }, { status: 400 });
    }

    const product = await prisma.tryOnProduct.create({
      data: {
        name,
        brand: brand || 'WearFits Studio',
        category,
        sku,
        imageUrl: image_url,
        glbUrl: glb_url || null,
        usdzUrl: usdz_url || null,
        userId: auth.user.id,
      },
    });

    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const proto = req.headers.get('x-forwarded-proto') || (host?.includes('trycloudflare.com') ? 'https' : 'http');
    const origin = host ? `${proto}://${host}` : 'http://localhost:3000';

    return NextResponse.json(
      {
        error: 0,
        id: product.id,
        tryon_url: `${origin}/tryon/${product.id}`,
        product,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('v1 tryon API error:', error);
    return NextResponse.json({ error: 1, msg: 'Internal API error' }, { status: 500 });
  }
}
