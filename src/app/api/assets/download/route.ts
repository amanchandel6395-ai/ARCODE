import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';

export const dynamic = 'force-dynamic';

function sanitizeFileName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_') || 'asset.glb';
}

export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get('url') || '';
  const requestedName = req.nextUrl.searchParams.get('name');

  if (!targetUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  // Handle local /uploads/ path cleanly
  if (targetUrl.startsWith('/uploads/')) {
    const safeFile = sanitizeFileName(path.basename(targetUrl));
    const filePath = path.join(process.cwd(), 'public', 'uploads', safeFile);
    try {
      const data = await readFile(filePath);
      const fileName = sanitizeFileName(requestedName || safeFile);
      return new NextResponse(data, {
        status: 200,
        headers: {
          'Content-Type': 'model/gltf-binary',
          'Content-Disposition': `attachment; filename="${fileName}"`,
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
  }

  // Only proxy verified Vercel Blob public URLs (never act as open SSRF proxy)
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid URL' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.public.blob.vercel-storage.com')) {
    return NextResponse.json({ error: 'Unsupported asset host' }, { status: 403 });
  }

  const upstream = await fetch(parsed.toString(), { cache: 'no-store' });
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: 'Upstream asset not found' }, { status: 404 });
  }

  const fallbackName = path.basename(parsed.pathname) || 'model.glb';
  const fileName = sanitizeFileName(requestedName || fallbackName);
  const contentType = upstream.headers.get('content-type') || 'model/gltf-binary';

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Access-Control-Allow-Origin': '*',
    },
  });
}
