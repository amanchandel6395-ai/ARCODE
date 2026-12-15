import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';

export const PLAN_LIMITS: Record<string, { maxCodes: number; maxScans: number }> = {
  trial: { maxCodes: 10, maxScans: 1000 },
  standard: { maxCodes: 1000, maxScans: 100000 },
  enterprise: { maxCodes: Infinity, maxScans: Infinity },
};

export function generateReferenceId(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function authenticateApiRequest(req: NextRequest) {
  const key =
    req.headers.get('x-api-key') ||
    req.headers.get('x-rapidapi-key') ||
    req.nextUrl.searchParams.get('api_key');

  if (!key) return null;

  // Check multi-key table first
  const apiKeyRecord = await prisma.apiKey.findUnique({
    where: { key },
    include: { user: true },
  });

  if (apiKeyRecord) {
    await prisma.apiKey.update({
      where: { id: apiKeyRecord.id },
      data: {
        requestCount: { increment: 1 },
        lastUsedAt: new Date(),
      },
    });
    return { user: apiKeyRecord.user, scopes: apiKeyRecord.scopes.split(',') };
  }

  // Fallback to User.apiKey
  const user = await prisma.user.findUnique({ where: { apiKey: key } });
  if (!user) return null;

  return { user, scopes: ['read', 'write', 'analytics'] };
}

export async function checkPlanQuota(userId: string, plan: string) {
  const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.trial;
  const codeCount = await prisma.aRCode.count({ where: { userId } });
  if (limits.maxCodes !== Infinity && codeCount >= limits.maxCodes) {
    return {
      allowed: false,
      reason: `Plan limit reached (${codeCount}/${limits.maxCodes} AR codes). Upgrade to create more.`,
    };
  }
  return { allowed: true, codeCount, limits };
}
