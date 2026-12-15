import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';

export async function GET(
  _req: NextRequest,
  { params }: { params: { file: string } }
) {
  const safeFile = path.basename(params.file);
  const filePath = path.join(process.cwd(), 'public', 'uploads', safeFile);

  try {
    const data = await readFile(filePath);
    const ext = path.extname(safeFile).toLowerCase();

    const contentType =
      ext === '.usdz'
        ? 'model/vnd.usdz+zip'
        : ext === '.glb'
        ? 'model/gltf-binary'
        : ext === '.png'
        ? 'image/png'
        : 'application/octet-stream';

    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `inline; filename="${safeFile}"`,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }
}
