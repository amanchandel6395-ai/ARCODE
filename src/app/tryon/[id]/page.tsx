import { prisma } from '@/lib/prisma';
import { findTryOnProductPersistent } from '@/lib/persistent-records';
import { resolveRequestOrigin } from '@/lib/request-origin';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { headers } from 'next/headers';
import ModelViewer from '@/components/ar/ModelViewer';
import ARCodePreview from '@/components/ar/ARCodePreview';
import { Sparkles, Ruler, ShoppingBag, Smartphone } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PublicTryOnPage({
  params,
}: {
  params: { id: string };
}) {
  const product = await findTryOnProductPersistent(params.id);

  if (!product) {
    notFound();
  }

  await prisma.tryOnProduct.update({
    where: { id: product.id },
    data: { tryOnCount: { increment: 1 } },
  }).catch(() => {});

  const activeOrigin = resolveRequestOrigin(headers());

  const tryonUrl = `${activeOrigin}/tryon/${product.id}`;
  const dimensions = product.dimensions ? JSON.parse(product.dimensions) : null;

  return (
    <div className="min-h-screen bg-dark-950 text-white flex flex-col">
      <header className="w-full border-b border-dark-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-xs">
            WF
          </div>
          <div>
            <h1 className="font-bold text-base">{product.name}</h1>
            <p className="text-xs text-dark-400">
              {product.brand} • {product.category.toUpperCase()} Virtual Try-On
            </p>
          </div>
        </div>

        <Link href="/dashboard/tools/wearfits" className="text-xs text-indigo-400 hover:underline">
          Open Studio →
        </Link>
      </header>

      <main className="flex-1 container-custom py-8 grid lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-8 h-[520px] lg:h-[620px] rounded-3xl overflow-hidden border border-dark-800 bg-dark-900 shadow-2xl">
          {product.glbUrl ? (
            <ModelViewer
              src={product.glbUrl}
              iosSrc={product.usdzUrl || undefined}
              alt={product.name}
              className="w-full h-full"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.imageUrl}
                alt={product.name}
                className="max-h-80 rounded-2xl shadow-2xl mb-6 object-contain"
              />
              <Link
                href="/dashboard/tools/wearfits"
                className="btn-primary text-xs px-6 py-3 gap-2"
              >
                <Sparkles className="w-4 h-4" />
                Try This Outfit On Your Photo
              </Link>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-5">
          <div className="bg-dark-900 rounded-2xl p-6 border border-dark-800 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-400 text-xs font-semibold">
              <ShoppingBag className="w-3.5 h-3.5" />
              True-to-Scale Virtual Try-On
            </div>
            <h2 className="text-2xl font-bold">{product.name}</h2>
            {dimensions && (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-dark-800">
                  <div className="text-[10px] text-dark-400">Length</div>
                  <div className="text-xs font-bold">{dimensions.lengthCm} cm</div>
                </div>
                <div className="p-2 rounded-xl bg-dark-800">
                  <div className="text-[10px] text-dark-400">Width</div>
                  <div className="text-xs font-bold">{dimensions.widthCm} cm</div>
                </div>
                <div className="p-2 rounded-xl bg-dark-800">
                  <div className="text-[10px] text-dark-400">Height</div>
                  <div className="text-xs font-bold">{dimensions.heightCm} cm</div>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-col items-center">
              <p className="text-xs text-dark-400 mb-3 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-indigo-400" />
                Scan on phone for AR Room / Foot Try-On
              </p>
              <div className="bg-white p-2 rounded-2xl">
                <ARCodePreview
                  url={tryonUrl}
                  title={product.name}
                  brandColor="#4f46e5"
                  size={170}
                  showDownload={true}
                />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
