import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { authenticateApiRequest } from '@/lib/api-auth';
import { dispatchWebhookEvent } from '@/lib/webhooks';

// RapidAPI-compatible Edit endpoint: accepts referenceid + password (or x-api-key)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { referenceid, password, title, description, brand_color, cta_text, cta_url, data, settings } = body;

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

    const currentSettings = code.settings ? JSON.parse(code.settings) : {};
    const nextSettings = {
      ...currentSettings,
      ...(settings || {}),
      ...(data
        ? {
            dataFields: Object.entries(data).map(([k, v]) => ({ key: k, value: String(v) })),
            lastUpdated: new Date().toISOString(),
          }
        : {}),
    };

    const updated = await prisma.aRCode.update({
      where: { id: code.id },
      data: {
        title: title ?? code.title,
        description: description ?? code.description,
        brandColor: brand_color ?? code.brandColor,
        ctaText: cta_text ?? code.ctaText,
        ctaUrl: cta_url ?? code.ctaUrl,
        settings: JSON.stringify(nextSettings),
      },
    });

    dispatchWebhookEvent(code.userId, 'code_updated', {
      id: updated.id,
      referenceid: updated.referenceId,
      title: updated.title,
    });

    return NextResponse.json({
      error: 0,
      referenceid: updated.referenceId || updated.id,
      arcode: updated.arExperienceUrl,
      msg: 'updated',
    });
  } catch (error) {
    console.error('RapidAPI edit error:', error);
    return NextResponse.json({ error: 1, msg: 'Failed to update AR Code' }, { status: 500 });
  }
}
