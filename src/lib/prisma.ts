import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { isServerlessReadOnly } from '@/lib/runtime-env';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function resolveSqliteForServerless(): string | undefined {
  const envUrl = process.env.DATABASE_URL;
  const isSqlite = !envUrl || envUrl.startsWith('file:');
  if (!isSqlite) return envUrl;

  if (isServerlessReadOnly()) {
    const tmpDb = '/tmp/dev.db';
    const stampFile = '/tmp/dev.db.stamp';
    const candidates = [
      path.join(process.cwd(), 'prisma', 'dev.db'),
      path.join(process.cwd(), 'dev.db'),
      '/var/task/prisma/dev.db',
    ];
    for (const src of candidates) {
      if (fs.existsSync(src)) {
        const stat = fs.statSync(src);
        const expectedStamp = `${stat.size}:${Math.floor(stat.mtimeMs)}`;
        const currentStamp = fs.existsSync(stampFile)
          ? fs.readFileSync(stampFile, 'utf8').trim()
          : '';
        if (!fs.existsSync(tmpDb) || currentStamp !== expectedStamp) {
          for (const sidecar of [`${tmpDb}-wal`, `${tmpDb}-shm`]) {
            if (fs.existsSync(sidecar)) {
              try {
                fs.unlinkSync(sidecar);
              } catch {
                // ignore cleanup failure
              }
            }
          }
          fs.copyFileSync(src, tmpDb);
          fs.writeFileSync(stampFile, expectedStamp, 'utf8');
        }
        break;
      }
    }
    process.env.DATABASE_URL = `file:${tmpDb}`;
    return `file:${tmpDb}`;
  }

  return envUrl;
}

const resolvedUrl = resolveSqliteForServerless();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(
    resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : undefined
  );

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
