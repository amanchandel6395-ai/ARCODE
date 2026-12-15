import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const pages = await prisma.customPage.findMany({
    where: { userId: user.id },
    include: { arCode: true },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ data: pages });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const body = await req.json();
    const {
      slug,
      title,
      subtitle,
      logoUrl,
      bannerUrl,
      primaryColor,
      ctaLabel,
      ctaUrl,
      metaPixelId,
      gaMeasurementId,
      arCodeId,
    } = body;

    if (!slug || !title) {
      return NextResponse.json({ error: 'Slug and title are required' }, { status: 400 });
    }

    const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const page = await prisma.customPage.create({
      data: {
        slug: cleanSlug,
        title,
        subtitle,
        logoUrl,
        bannerUrl,
        primaryColor: primaryColor || '#3b82f6',
        ctaLabel,
        ctaUrl,
        metaPixelId,
        gaMeasurementId,
        arCodeId,
        userId: user.id,
      },
    });

    return NextResponse.json(page, { status: 201 });
  } catch (error) {
    console.error('CustomPage create error:', error);
    return NextResponse.json({ error: 'Failed to create custom page (slug may already exist)' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'CustomPage ID is required' }, { status: 400 });
  }

  await prisma.customPage.delete({ where: { id, userId: user.id } });
  return NextResponse.json({ success: true });
}
