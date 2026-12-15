import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthUser, unauthorized } from '@/lib/auth';
import { parseUserAgent } from '@/lib/user-agent';
import { dispatchWebhookEvent } from '@/lib/webhooks';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();

  try {
    const [totalScans, recentAnalytics] = await Promise.all([
      prisma.analytics.count({ where: { userId: user.id, event: 'scan' } }),
      prisma.analytics.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    const deviceBreakdown: Record<string, number> = {};
    const osBreakdown: Record<string, number> = {};
    const countryBreakdown: Record<string, number> = {};

    for (const ev of recentAnalytics) {
      const dev = ev.device || 'Unknown';
      const os = ev.os || 'Unknown';
      const cty = ev.country || 'Unknown';
      deviceBreakdown[dev] = (deviceBreakdown[dev] || 0) + 1;
      osBreakdown[os] = (osBreakdown[os] || 0) + 1;
      countryBreakdown[cty] = (countryBreakdown[cty] || 0) + 1;
    }

    return NextResponse.json({
      totalScans,
      deviceBreakdown,
      osBreakdown,
      countryBreakdown,
      recent: recentAnalytics.slice(0, 50),
    });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch analytics' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { arCodeId, event = 'scan', country, city, metadata } = body;

    const userAgent = req.headers.get('user-agent') || null;
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || null;
    const cfCountry = req.headers.get('cf-ipcountry') || null;
    const referrer = req.headers.get('referer') || null;
    const parsed = parseUserAgent(userAgent);

    let ownerUserId: string | undefined;
    if (arCodeId) {
      const code = await prisma.aRCode.findUnique({ where: { id: arCodeId } });
      if (code) {
        ownerUserId = code.userId;
        if (event === 'scan') {
          await prisma.aRCode.update({
            where: { id: arCodeId },
            data: { scanCount: { increment: 1 } },
          });
        }
      }
    }

    const analytics = await prisma.analytics.create({
      data: {
        arCodeId,
        userId: ownerUserId,
        event,
        country: country || cfCountry || 'Unknown',
        city: city || null,
        device: parsed.device,
        os: parsed.os,
        browser: parsed.browser,
        referrer,
        userAgent,
        ipAddress: ip,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    });

    if (ownerUserId) {
      dispatchWebhookEvent(ownerUserId, event, {
        arCodeId,
        device: parsed.device,
        os: parsed.os,
        country: analytics.country,
      });
    }

    return NextResponse.json(analytics, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to log analytics' }, { status: 500 });
  }
}
