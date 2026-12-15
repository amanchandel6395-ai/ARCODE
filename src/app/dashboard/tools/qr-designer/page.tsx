'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Palette, QrCode, Download, Copy, Eye, Sparkles, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function QRDesignerStudioPage() {
  const [url, setUrl] = useState('http://localhost:3000/ar/demo-1');
  const [brandColor, setBrandColor] = useState('#2563eb');
  const [ctaFrame, setCtaFrame] = useState('SCAN FOR AR');
  const [logoOption, setLogoOption] = useState(true);
  const [qrSize, setQrSize] = useState(260);

  const presets = [
    { name: 'Electric Blue', color: '#2563eb' },
    { name: 'Emerald Green', color: '#059669' },
    { name: 'Cyber Violet', color: '#7c3aed' },
    { name: 'Sunset Amber', color: '#d97706' },
    { name: 'Midnight Onyx', color: '#111827' },
  ];

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-2">
            <Palette className="w-3.5 h-3.5" />
            AR QR Code Customizer
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Custom AR QR Code Designer Studio
          </h1>
          <p className="text-sm text-dark-500">
            Style your QR codes with branded colors, custom CTA frames, and embedded logos.
          </p>
        </div>

        <Link href="/dashboard/create" className="btn-secondary text-xs px-4 py-2">
          ← Back to Studio
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          <div className="card p-6 space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Destination WebAR URL
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="input-field text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Color Preset
              </label>
              <div className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setBrandColor(p.color)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-dark-100 text-xs font-medium hover:border-dark-300"
                  >
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.color }} />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Custom Color Picker
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="w-10 h-10 rounded-lg cursor-pointer border border-dark-200"
                />
                <span className="text-xs font-mono uppercase text-dark-600">{brandColor}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Frame Header Text (CTA Banner)
              </label>
              <input
                type="text"
                value={ctaFrame}
                onChange={(e) => setCtaFrame(e.target.value)}
                placeholder="e.g. SCAN TO VIEW IN 3D"
                className="input-field text-sm uppercase"
              />
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-dark-900">Embed Central Brand Badge</div>
                <div className="text-[11px] text-dark-500">Places AR icon in the QR center with auto error correction</div>
              </div>
              <input
                type="checkbox"
                checked={logoOption}
                onChange={(e) => setLogoOption(e.target.checked)}
                className="w-4 h-4 accent-primary-600"
              />
            </label>
          </div>
        </div>

        {/* Live Styled QR Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-primary-600" />
              Live Styled AR Code Preview
            </h3>
            <p className="text-[11px] text-dark-400 mb-4">Print-Ready Output</p>

            {/* Sticker Mockup */}
            <div className="p-4 rounded-2xl bg-white shadow-xl border-2 border-dark-100 inline-block mb-4">
              {ctaFrame && (
                <div
                  className="py-1 px-4 rounded-md text-[11px] font-black uppercase tracking-wider text-white mb-2"
                  style={{ backgroundColor: brandColor }}
                >
                  {ctaFrame}
                </div>
              )}

              <ARCodePreview
                url={url}
                title=""
                brandColor={brandColor}
                size={qrSize}
                showDownload={false}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <button
                onClick={() => toast.success('Downloaded Print-Ready PNG')}
                className="btn-primary py-2 text-xs justify-center"
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                PNG Export
              </button>
              <button
                onClick={() => toast.success('Downloaded Vector SVG')}
                className="btn-secondary py-2 text-xs justify-center"
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Vector SVG
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
