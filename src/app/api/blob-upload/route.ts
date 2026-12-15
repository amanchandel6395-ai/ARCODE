import { NextRequest, NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { getAuthUser } from '@/lib/auth';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => {
        const user = await getAuthUser(req);
        if (!user) {
          throw new Error('Unauthorized: Please sign in first.');
        }

        return {
          allowedContentTypes: [
            'video/mp4',
            'video/quicktime',
            'video/webm',
            'video/x-m4v',
            'model/gltf-binary',
            'model/gltf+json',
            'model/vnd.usdz+zip',
            'application/octet-stream',
            'image/jpeg',
            'image/png',
            'image/webp',
          ],
          maximumSizeInBytes: 250 * 1024 * 1024, // 250 MB max directly to Vercel Blob
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ userId: user.id }),
        };
      },
      onUploadCompleted: async () => {
        // Asset URL is immediately usable from client-upload return value
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Blob upload token error';
    const status = msg.startsWith('Unauthorized') ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
