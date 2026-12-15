import { del, get, head, put } from '@vercel/blob';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { isServerlessReadOnly } from '@/lib/runtime-env';

export function hasBlobStorage(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export interface StoredAssetResult {
  url: string;
  downloadUrl: string;
  storage: 'vercel-blob' | 'local-fs';
}

export async function savePublicAsset(
  fileName: string,
  data: Buffer,
  contentType: string,
  folder = 'assets'
): Promise<StoredAssetResult> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');

  if (hasBlobStorage() && (isServerlessReadOnly() || process.env.USE_VERCEL_BLOB === 'true')) {
    const pathname = `${folder}/${Date.now()}-${safeName}`;
    const blob = await put(pathname, data, {
      access: 'public',
      contentType,
      addRandomSuffix: true,
    });
    return {
      url: blob.url,
      downloadUrl: blob.downloadUrl,
      storage: 'vercel-blob',
    };
  }

  const uploadDir = path.join(process.cwd(), 'public', 'uploads');
  await mkdir(uploadDir, { recursive: true });
  const uniqueName = `${Date.now()}-${safeName}`;
  await writeFile(path.join(uploadDir, uniqueName), data);

  return {
    url: `/uploads/${uniqueName}`,
    downloadUrl: `/uploads/${uniqueName}`,
    storage: 'local-fs',
  };
}

export type PersistentRecordKind =
  | 'ar-codes'
  | 'refs'
  | 'portals'
  | 'models'
  | 'tryon-products';

function buildRecordPath(kind: PersistentRecordKind, key: string): string {
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `state/${kind}/${safeKey}.json`;
}

export async function savePersistentRecord(
  kind: PersistentRecordKind,
  key: string,
  payload: unknown
): Promise<void> {
  if (!hasBlobStorage() || !key) return;
  try {
    await put(buildRecordPath(kind, key), JSON.stringify(payload), {
      access: 'public',
      contentType: 'application/json',
      allowOverwrite: true,
      addRandomSuffix: false,
    });
  } catch (err) {
    console.warn(`Failed to sync persistent record ${kind}/${key}:`, err);
  }
}

export async function loadPersistentRecord<T>(
  kind: PersistentRecordKind,
  key: string
): Promise<T | null> {
  if (!hasBlobStorage() || !key) return null;
  const pathname = buildRecordPath(kind, key);
  try {
    const res = await get(pathname, { access: 'public', useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) {
      return null;
    }
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as T;
  } catch {
    try {
      const meta = await head(pathname);
      if (!meta?.url) return null;
      const resp = await fetch(meta.url, { cache: 'no-store' });
      if (!resp.ok) return null;
      return (await resp.json()) as T;
    } catch {
      return null;
    }
  }
}

export async function deletePersistentRecord(
  kind: PersistentRecordKind,
  key: string
): Promise<void> {
  if (!hasBlobStorage() || !key) return;
  try {
    await del(buildRecordPath(kind, key));
  } catch {
    // ignore missing blob deletion
  }
}
