import { prisma } from '@/lib/prisma';
import { getOriginFromHeaders, resolvePortalExperience } from '@/lib/portal/demo-seed';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import Script from 'next/script';
import { Sparkles, ExternalLink, Smartphone } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function HostedCustomPage({
  params,
}: {
  params: { slug: string };
}) {
  const page = await prisma.customPage.findUnique({
    where: { slug: params.slug },
    include: { arCode: true },
  });

  if (!page) {
    const portalExp = await resolvePortalExperience(params.slug, getOriginFromHeaders(headers()));
    if (portalExp) {
      redirect(`/portal/${portalExp.slug}`);
    }
    notFound();
  }

  const arTargetUrl = page.arCode ? `/ar/${page.arCode.id}` : '/';

  return (
    <div className="min-h-screen bg-dark-950 text-white flex flex-col items-center justify-center p-6">
      {/* Meta Pixel Injection (when configured) */}
      {page.metaPixelId && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
          n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
          document,'script','https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '${page.metaPixelId}'); fbq('track', 'PageView');`}
        </Script>
      )}

      {/* GA4 Injection (when configured) */}
      {page.gaMeasurementId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${page.gaMeasurementId}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-tag" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${page.gaMeasurementId}');`}
          </Script>
        </>
      )}

      <div
        className="max-w-md w-full rounded-3xl bg-dark-900 border border-dark-800 p-8 text-center shadow-2xl space-y-6"
        style={{ borderTop: `4px solid ${page.primaryColor}` }}
      >
        {page.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.logoUrl} alt={page.title} className="w-16 h-16 rounded-2xl mx-auto object-contain" />
        )}

        <div>
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-3 text-white"
            style={{ backgroundColor: `${page.primaryColor}33`, color: page.primaryColor }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            WebAR Branded Experience
          </span>
          <h1 className="text-2xl font-bold">{page.title}</h1>
          {page.subtitle && <p className="text-sm text-dark-400 mt-2">{page.subtitle}</p>}
        </div>

        <div className="space-y-3 pt-2">
          <Link
            href={arTargetUrl}
            className="w-full py-3.5 px-6 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.02]"
            style={{ backgroundColor: page.primaryColor }}
          >
            <Smartphone className="w-4 h-4" />
            Launch Augmented Reality
          </Link>

          {page.ctaLabel && page.ctaUrl && (
            <a
              href={page.ctaUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full py-3 px-6 rounded-xl font-semibold text-sm bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center gap-2 transition-colors"
            >
              <span>{page.ctaLabel}</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
