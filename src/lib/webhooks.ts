import crypto from 'crypto';
import { prisma } from '@/lib/prisma';

export async function dispatchWebhookEvent(
  userId: string,
  event: string,
  payload: Record<string, unknown>
) {
  try {
    const webhooks = await prisma.webhook.findMany({
      where: { userId, active: true },
    });

    const matching = webhooks.filter((wh) =>
      wh.events
        .split(',')
        .map((e) => e.trim())
        .includes(event)
    );

    if (matching.length === 0) return;

    const bodyStr = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    await Promise.allSettled(
      matching.map(async (wh) => {
        const signature = crypto
          .createHmac('sha256', wh.secret)
          .update(bodyStr)
          .digest('hex');

        let statusCode: number | null = null;
        let responseBody = '';

        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const res = await fetch(wh.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-ARCode-Event': event,
              'X-ARCode-Signature': `sha256=${signature}`,
            },
            body: bodyStr,
            signal: controller.signal,
          });
          clearTimeout(timer);
          statusCode = res.status;
          responseBody = (await res.text()).slice(0, 500);
        } catch (err: any) {
          statusCode = 0;
          responseBody = err?.message || 'Delivery failed';
        }

        await prisma.webhook.update({
          where: { id: wh.id },
          data: { lastStatus: statusCode, lastTriggeredAt: new Date() },
        });

        await prisma.webhookLog.create({
          data: {
            webhookId: wh.id,
            event,
            payload: bodyStr,
            statusCode,
            responseBody,
          },
        });
      })
    );
  } catch (err) {
    console.error('Webhook dispatch error:', err);
  }
}
