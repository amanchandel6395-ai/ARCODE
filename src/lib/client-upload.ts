import { upload } from '@vercel/blob/client';

export interface UploadedAssetResult {
  url: string;
  fileSize: number;
  fileType: string;
  storage: 'vercel-blob-client' | 'server-upload';
}

/**
 * Uploads small or large (up to 250 MB) files cleanly on Vercel.
 * Uses direct-to-Blob multipart client uploads to bypass Vercel's 4.5 MB serverless body limit,
 * with automatic fallback to `/api/upload` for small files or local dev without Blob tokens.
 */
export async function uploadAssetFile(
  file: File,
  folder = 'uploads',
  onProgress?: (percentage: number) => void
): Promise<UploadedAssetResult> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const pathname = `${folder}/${Date.now()}-${safeName}`;

  try {
    const blob = await upload(pathname, file, {
      access: 'public',
      handleUploadUrl: '/api/blob-upload',
      multipart: file.size > 8 * 1024 * 1024,
      onUploadProgress: (ev) => {
        if (onProgress) onProgress(Math.round(ev.percentage));
      },
    });
    if (onProgress) onProgress(100);
    return {
      url: blob.url,
      fileSize: file.size,
      fileType: file.type || 'application/octet-stream',
      storage: 'vercel-blob-client',
    };
  } catch (blobErr) {
    // Only fall back to /api/upload when file fits under Vercel's 4.4 MB limit
    if (file.size > 4.4 * 1024 * 1024) {
      throw blobErr instanceof Error
        ? blobErr
        : new Error('Direct cloud upload failed for large file.');
    }

    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Upload failed');
    }
    if (onProgress) onProgress(100);
    return {
      url: data.url,
      fileSize: data.fileSize || file.size,
      fileType: data.fileType || file.type || 'application/octet-stream',
      storage: 'server-upload',
    };
  }
}
