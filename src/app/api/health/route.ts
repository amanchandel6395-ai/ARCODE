import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasBlobStorage } from '@/lib/blob-storage';
import { isServerlessReadOnly } from '@/lib/runtime-env';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'ar-code-platform.vercel.app';
  const proto = req.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
  const origin = `${proto}://${host}`;
  const deepCheck = req.nextUrl.searchParams.get('deep') === 'true';

  let dbConnected = false;
  let dbError: string | null = null;
  let arCodeCount = 0;
  let portalCount = 0;
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    [arCodeCount, portalCount] = await Promise.all([
      prisma.aRCode.count(),
      prisma.portalExperience.count(),
    ]);
    dbConnected = true;
  } catch (err: unknown) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  let cloudEngines: Array<{ name: string; ok: boolean; status: number }> | undefined;
  if (deepCheck) {
    const targets = [
      { name: 'instantmesh', url: 'https://tencentarc-instantmesh.hf.space/config' },
      { name: 'trellis', url: 'https://trellis-community-trellis.hf.space/config' },
      { name: 'triposg', url: 'https://vast-ai-triposg.hf.space/config' },
    ];
    cloudEngines = await Promise.all(
      targets.map(async (t) => {
        try {
          const r = await fetch(t.url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
          return { name: t.name, ok: r.ok, status: r.status };
        } catch {
          return { name: t.name, ok: false, status: 0 };
        }
      })
    );
  }

  const dbUrl = process.env.DATABASE_URL || '';
  const dbProvider = dbUrl.startsWith('postgres') ? 'postgresql' : 'sqlite-bundled';

  const statusPayload = {
    ok: dbConnected,
    status: dbConnected ? 'healthy' : 'degraded',
    service: 'ar-code-platform',
    origin,
    runtime: isServerlessReadOnly() ? 'vercel-serverless' : 'node-server',
    database: {
      connected: dbConnected,
      provider: dbProvider,
      ephemeralInServerless: isServerlessReadOnly() && dbProvider !== 'postgresql',
      arCodes: arCodeCount,
      portals: portalCount,
      error: dbError,
    },
    storage: {
      blobConfigured: hasBlobStorage(),
      mode: hasBlobStorage() ? 'vercel-blob' : isServerlessReadOnly() ? 'ephemeral' : 'local-fs',
    },
    aiEngines: {
      cloud3dConfigured: true,
      hfTokenSet: Boolean(process.env.HF_TOKEN || process.env.HUGGINGFACE_HUB_TOKEN),
      pythonBackendConfigured: Boolean(process.env.PYTHON_BACKEND_URL),
      ...(cloudEngines ? { deepProbe: cloudEngines } : {}),
    },
    latencyMs: Date.now() - startedAt,
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(statusPayload, {
    status: dbConnected ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
