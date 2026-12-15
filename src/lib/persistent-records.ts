import type { ARCode, Model3D, PortalExperience, TryOnProduct } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  hasBlobStorage,
  loadPersistentRecord,
  savePersistentRecord,
} from '@/lib/blob-storage';

export type ARCodeWithModel = ARCode & {
  model: Model3D | null;
};

export async function persistARCodeRecord(code: ARCodeWithModel): Promise<void> {
  if (!hasBlobStorage()) return;
  await Promise.all([
    savePersistentRecord('ar-codes', code.id, code),
    code.referenceId
      ? savePersistentRecord('refs', code.referenceId, { id: code.id })
      : Promise.resolve(),
    code.model ? savePersistentRecord('models', code.model.id, code.model) : Promise.resolve(),
  ]);
}

export async function findARCodePersistent(
  idOrRef: string
): Promise<ARCodeWithModel | null> {
  const local = await prisma.aRCode.findFirst({
    where: {
      OR: [{ id: idOrRef }, { referenceId: idOrRef }],
    },
    include: { model: true },
  });
  if (!hasBlobStorage()) return local;

  let remote = await loadPersistentRecord<ARCodeWithModel>('ar-codes', local?.id || idOrRef);
  if (!remote && !local) {
    const refPtr = await loadPersistentRecord<{ id: string }>('refs', idOrRef);
    if (refPtr?.id) {
      remote = await loadPersistentRecord<ARCodeWithModel>('ar-codes', refPtr.id);
    }
  }

  if (remote) {
    const hydrated: ARCodeWithModel = {
      ...remote,
      createdAt: new Date(remote.createdAt),
      updatedAt: new Date(remote.updatedAt),
    };
    if (!local || hydrated.updatedAt.getTime() >= new Date(local.updatedAt).getTime()) {
      return hydrated;
    }
  }
  return local;
}

export async function persistModelRecord(model: Model3D): Promise<void> {
  if (!hasBlobStorage()) return;
  await savePersistentRecord('models', model.id, model);
}

export async function persistPortalRecord(portal: PortalExperience): Promise<void> {
  if (!hasBlobStorage()) return;
  await Promise.all([
    savePersistentRecord('portals', portal.slug, portal),
    savePersistentRecord('portals', portal.id, portal),
  ]);
}

export async function findPortalPersistent(
  slugOrId: string
): Promise<PortalExperience | null> {
  const local = await prisma.portalExperience.findFirst({
    where: { OR: [{ slug: slugOrId }, { id: slugOrId }] },
  });
  if (local) return local;
  if (!hasBlobStorage()) return null;

  const remote = await loadPersistentRecord<PortalExperience>('portals', slugOrId);
  if (!remote) return null;
  return {
    ...remote,
    createdAt: new Date(remote.createdAt),
    updatedAt: new Date(remote.updatedAt),
  };
}

export async function persistTryOnProductRecord(product: TryOnProduct): Promise<void> {
  if (!hasBlobStorage()) return;
  await savePersistentRecord('tryon-products', product.id, product);
}

export async function findTryOnProductPersistent(
  id: string
): Promise<TryOnProduct | null> {
  const local = await prisma.tryOnProduct.findUnique({ where: { id } });
  if (local) return local;
  if (!hasBlobStorage()) return null;
  const remote = await loadPersistentRecord<TryOnProduct>('tryon-products', id);
  if (!remote) return null;
  return {
    ...remote,
    createdAt: new Date(remote.createdAt),
    updatedAt: new Date(remote.updatedAt),
  };
}
