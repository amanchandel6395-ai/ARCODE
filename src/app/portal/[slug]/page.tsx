import { prisma } from '@/lib/prisma';
import { getOriginFromHeaders, resolvePortalExperience } from '@/lib/portal/demo-seed';
import PortalARExperience from '@/components/portal/PortalARExperience';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { Sparkles, Wifi, ArrowLeft } from 'lucide-react';
import type { PortalExperienceDTO } from '@/lib/portal-types';

export const dynamic = 'force-dynamic';

interface Props {
  params: { slug: string };
  searchParams?: { mode?: string };
}

export async function generateMetadata({ params }: Props) {
  const origin = getOriginFromHeaders(headers());
  const exp = await resolvePortalExperience(params.slug, origin);
  if (!exp) return { title: 'AR Character Portal | Zuit Ar Studio' };
  return {
    title: `${exp.title} — Bolta Poster 3D | Zuit Ar Studio`,
    description: exp.description || 'Point your camera at the poster to watch the 3D character step out and speak.',
  };
}

export default async function PublicPortalExperiencePage({ params, searchParams }: Props) {
  const origin = getOriginFromHeaders(headers());
  const exp = await resolvePortalExperience(params.slug, origin);

  if (!exp) {
    notFound();
  }

  if (exp.slug !== params.slug && exp.id !== params.slug) {
    const modeQuery = searchParams?.mode ? `?mode=${encodeURIComponent(searchParams.mode)}` : '';
    redirect(`/portal/${exp.slug}${modeQuery}`);
  }

  try {
    await prisma.portalExperience.update({
      where: { id: exp.id },
      data: { scanCount: { increment: 1 } },
    });
    await prisma.portalAnalytics.create({
      data: { experienceId: exp.id, event: 'qr_scan' },
    });
  } catch {
    // Non-blocking analytics on read-only environments
  }

  const dto: PortalExperienceDTO = {
    ...exp,
    createdAt: exp.createdAt.toISOString(),
    updatedAt: exp.updatedAt.toISOString(),
  };

  const initialMode =
    searchParams?.mode === 'scan' ? 'scan' : searchParams?.mode === 'preview' ? 'preview' : 'auto';

  return (
    <div className="min-h-screen bg-dark-950 text-white flex flex-col">
      <header className="w-full border-b border-dark-800 px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-base text-white">{exp.title}</h1>
            <p className="text-xs text-slate-400">AR Character Portal — Bolta Poster 3D</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
            <Wifi className="w-3.5 h-3.5" />
            WebAR Ready
          </span>
          <Link
            href="/dashboard/tools/character-portal"
            className="text-xs text-slate-300 hover:text-white flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Zuit Ar Studio
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6">
        <PortalARExperience
          experience={dto}
          initialMode={initialMode}
          fullscreenDefault={initialMode !== 'preview'}
        />
      </main>
    </div>
  );
}
