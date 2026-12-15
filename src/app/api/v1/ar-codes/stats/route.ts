import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest } from '@/lib/api-auth';

// RapidAPI-compatible Statistics endpoint: accepts referenceid + password (or x-api-key)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { referenceid, password } = body;

    if (!referenceid) {
      return NextResponse.json({ error: 1, msg: 'referenceid is required' }, { status: 400 });
    }

    const code = await prisma.aRCode.findFirst({
      where: { OR: [{ referenceId: referenceid }, { id: referenceid }] },
    });

    if (!code) {
      return NextResponse.json({ error: 1, msg: 'AR Code not found' }, { status: 404 });
    }

    const auth = await authenticateApiRequest(req);
    const keyOwnsCode = auth && auth.user.id === code.userId;
    const passwordOk =
      password && code.editPassword ? await bcrypt.compare(String(password), code.editPassword) : false;

    if (!keyOwnsCode && !passwordOk) {
      return NextResponse.json({ error: 1, msg: 'Invalid API key or password' }, { status: 403 });
    }

    return NextResponse.json({
      error: 0,
      referenceid: code.referenceId || code.id,
      scans: code.scanCount,
    });
  } catch (error) {
    console.error('RapidAPI stats error:', error);
    return NextResponse.json({ error: 1, msg: 'Failed to fetch stats' }, { status: 500 });
  }
}
