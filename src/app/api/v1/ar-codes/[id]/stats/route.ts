import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest } from '@/lib/api-auth';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await authenticateApiRequest(req);
  if (!auth) {
    return NextResponse.json({ error: 1, msg: 'Missing or invalid API key' }, { status: 401 });
  }

  const code = await prisma.aRCode.findFirst({
    where: {
      userId: auth.user.id,
      OR: [{ id: params.id }, { referenceId: params.id }],
    },
  });

  if (!code) {
    return NextResponse.json({ error: 1, msg: 'AR Code not found' }, { status: 404 });
  }

  const events = await prisma.analytics.findMany({
    where: { arCodeId: code.id },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  const deviceCounts: Record<string, number> = {};
  const countryCounts: Record<string, number> = {};
  const osCounts: Record<string, number> = {};

  for (const ev of events) {
    const dev = ev.device || 'Unknown';
    const cty = ev.country || 'Unknown';
    const os = ev.os || 'Unknown';
    deviceCounts[dev] = (deviceCounts[dev] || 0) + 1;
    countryCounts[cty] = (countryCounts[cty] || 0) + 1;
    osCounts[os] = (osCounts[os] || 0) + 1;
  }

  return NextResponse.json({
    error: 0,
    referenceid: code.referenceId || code.id,
    scans: code.scanCount,
    deviceBreakdown: deviceCounts,
    osBreakdown: osCounts,
    countryBreakdown: countryCounts,
    recentEvents: events.slice(0, 20),
  });
}
