import { findARCodePersistent } from '@/lib/persistent-records';
import {
  getOriginFromHeaders,
  normalizePortalLookupKey,
  resolvePortalExperience,
} from '@/lib/portal/demo-seed';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ShortReferenceRedirect({
  params,
}: {
  params: { ref: string };
}) {
  const normalized = normalizePortalLookupKey(params.ref) || params.ref;
  const code =
    (await findARCodePersistent(params.ref)) ||
    (normalized !== params.ref ? await findARCodePersistent(normalized) : null);

  if (code) {
    redirect(`/ar/${code.id}`);
  }

  const portalExp = await resolvePortalExperience(params.ref, getOriginFromHeaders(headers()));
  if (portalExp) {
    redirect(`/portal/${portalExp.slug}`);
  }

  notFound();
}
