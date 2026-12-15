import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const exp = await prisma.portalExperience.findFirst({
      where: { OR: [{ id: params.id }, { slug: params.id }] },
    });
    if (!exp) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const body = await req.json();
    const event = String(body.event || 'launch');
    const durationSec = typeof body.durationSec === 'number' ? body.durationSec : undefined;

    await prisma.portalAnalytics.create({
      data: {
        experienceId: exp.id,
        event,
        capabilityLevel: body.capabilityLevel || null,
        durationSec: durationSec ?? null,
        device: body.device || null,
        os: body.os || null,
        browser: body.browser || null,
        errorReason: body.errorReason || null,
        metadata: body.metadata ? JSON.stringify(body.metadata) : null,
      },
    });

    const inc: Record<string, unknown> = {};
    if (event === 'qr_scan') inc.scanCount = { increment: 1 };
    if (event === 'launch') inc.launchCount = { increment: 1 };
    if (event === 'poster_detected') inc.detectionCount = { increment: 1 };
    if (event === 'emergence_complete') inc.completionCount = { increment: 1 };
    if (event === 'speech_complete') inc.speechCompletionCount = { increment: 1 };
    if (event === 'session_end' && durationSec && durationSec > 0) {
      const prevAvg = exp.avgDurationSec || durationSec;
      inc.avgDurationSec = Number(((prevAvg * 0.8) + (durationSec * 0.2)).toFixed(2));
    }

    if (Object.keys(inc).length > 0) {
      await prisma.portalExperience.update({
        where: { id: exp.id },
        data: inc,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Analytics failed' }, { status: 500 });
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const exp = await prisma.portalExperience.findFirst({
    where: { OR: [{ id: params.id }, { slug: params.id }] },
  });
  if (!exp) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const events = await prisma.portalAnalytics.findMany({
    where: { experienceId: exp.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const trackingFailures = events.filter((e) => e.event === 'tracking_failure').length;
  const capabilityBreakdown = events.reduce<Record<string, number>>((acc, ev) => {
    if (ev.capabilityLevel) acc[ev.capabilityLevel] = (acc[ev.capabilityLevel] || 0) + 1;
    return acc;
  }, {});

  return NextResponse.json({
    summary: {
      scanCount: exp.scanCount,
      launchCount: exp.launchCount,
      detectionCount: exp.detectionCount,
      completionCount: exp.completionCount,
      speechCompletionCount: exp.speechCompletionCount,
      avgDurationSec: exp.avgDurationSec,
      trackingFailures,
      capabilityBreakdown,
    },
    recentEvents: events.slice(0, 20),
  });
}
