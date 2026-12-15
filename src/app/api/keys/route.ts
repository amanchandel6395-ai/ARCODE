import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const keys = await prisma.apiKey.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({
    primaryKey: user.apiKey,
    data: keys,
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const { name, scopes } = await req.json();
    const key = `ak_live_${crypto.randomBytes(16).toString('hex')}`;

    const record = await prisma.apiKey.create({
      data: {
        name: name || 'Production API Key',
        key,
        scopes: scopes || 'read,write,analytics',
        userId: user.id,
      },
    });

    return NextResponse.json(record, { status: 201 });
  } catch (error) {
    console.error('Create API key error:', error);
    return NextResponse.json({ error: 'Failed to create API key' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Key ID is required' }, { status: 400 });
  }

  await prisma.apiKey.delete({ where: { id, userId: user.id } });
  return NextResponse.json({ success: true });
}
