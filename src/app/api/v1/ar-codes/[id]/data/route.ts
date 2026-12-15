import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const apiKey = req.headers.get('x-api-key');
  if (!apiKey) {
    return NextResponse.json({ error: 'Missing x-api-key header' }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { apiKey } });
  if (!user) {
    return NextResponse.json({ error: 'Invalid API key' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const existing = await prisma.aRCode.findUnique({
      where: { id: params.id, userId: user.id },
    });

    if (!existing) {
      return NextResponse.json({ error: 'AR Code not found' }, { status: 404 });
    }

    const currentSettings = existing.settings ? JSON.parse(existing.settings) : {};
    const dataFields = Object.entries(body).map(([key, value]) => ({
      key: key.replace(/_/g, ' '),
      value: String(value),
    }));

    const updated = await prisma.aRCode.update({
      where: { id: params.id },
      data: {
        settings: JSON.stringify({
          ...currentSettings,
          dataFields,
          lastUpdated: new Date().toISOString(),
        }),
      },
    });

    return NextResponse.json({
      id: updated.id,
      dataFields,
      updatedAt: updated.updatedAt,
    });
  } catch (error) {
    console.error('AR Data update error:', error);
    return NextResponse.json({ error: 'Failed to update AR data' }, { status: 500 });
  }
}
