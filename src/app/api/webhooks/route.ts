import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const webhooks = await prisma.webhook.findMany({
    where: { userId: user.id },
    include: { logs: { orderBy: { createdAt: 'desc' }, take: 5 } },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ data: webhooks });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const { name, url, events } = await req.json();
    if (!name || !url) {
      return NextResponse.json({ error: 'Name and URL are required' }, { status: 400 });
    }

    const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const webhook = await prisma.webhook.create({
      data: {
        name,
        url,
        secret,
        events: events || 'scan,cta_click,code_created,code_updated',
        userId: user.id,
      },
    });

    return NextResponse.json(webhook, { status: 201 });
  } catch (error) {
    console.error('Webhook create error:', error);
    return NextResponse.json({ error: 'Failed to create webhook' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Webhook ID is required' }, { status: 400 });
  }

  await prisma.webhook.delete({ where: { id, userId: user.id } });
  return NextResponse.json({ success: true });
}
