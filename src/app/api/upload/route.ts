import { NextRequest, NextResponse } from 'next/server';
import { hasBlobStorage, savePublicAsset } from '@/lib/blob-storage';
import { isServerlessReadOnly } from '@/lib/runtime-env';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const mimeType = file.type || 'application/octet-stream';

    if (buffer.length === 0) {
      return NextResponse.json({ error: 'Uploaded file is empty' }, { status: 400 });
    }

    if (isServerlessReadOnly() && !hasBlobStorage()) {
      if (buffer.length > 3_500_000) {
        return NextResponse.json(
          {
            error:
              'File exceeds Vercel serverless 3.5MB inline limit because Vercel Blob is not configured.',
          },
          { status: 413 }
        );
      }
      const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
      return NextResponse.json(
        {
          url: dataUrl,
          downloadUrl: dataUrl,
          fileName: file.name,
          fileSize: file.size,
          fileType: mimeType,
          storage: 'vercel-inline',
        },
        { status: 201 }
      );
    }

    const stored = await savePublicAsset(file.name, buffer, mimeType, 'uploads');

    return NextResponse.json(
      {
        url: stored.url,
        downloadUrl: stored.downloadUrl,
        fileName: file.name,
        fileSize: file.size,
        fileType: mimeType,
        storage: stored.storage,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ error: 'File upload failed' }, { status: 500 });
  }
}
