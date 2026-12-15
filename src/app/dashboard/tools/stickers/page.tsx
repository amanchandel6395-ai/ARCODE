'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Printer, Download, Eye, QrCode, FileText, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import QRCode from 'qrcode';

export default function StickerGeneratorPage() {
  const [sheetLayout, setSheetLayout] = useState<'6' | '12'>('6');
  const [headerTitle, setHeaderTitle] = useState('AUGMENTED REALITY');
  const [subText, setSubText] = useState('Scan with smartphone camera to view 3D');
  const [accentColor, setAccentColor] = useState('#2563eb');
  const appUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'https://ar-code-platform.vercel.app';
  const [codes, setCodes] = useState([
    { title: 'Lounge Chair 3D', url: `${appUrl}/ar/demo-1` },
    { title: 'Sneaker Runner', url: `${appUrl}/ar/demo-1` },
    { title: 'Smart Watch', url: `${appUrl}/ar/demo-1` },
    { title: 'Packaging Video', url: `${appUrl}/ar/demo-1` },
    { title: 'Museum Sculpture', url: `${appUrl}/ar/demo-1` },
    { title: 'Ceramic Vase', url: `${appUrl}/ar/demo-1` },
  ]);

  const handlePrint = () => {
    window.print();
    toast.success('Opening print dialog');
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold mb-2">
            <Printer className="w-3.5 h-3.5" />
            Print Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Print-Ready AR Sticker Sheets
          </h1>
          <p className="text-sm text-dark-500">
            Generate printable A4/Letter size sticker sheets with cutting guides for product tags and packaging.
          </p>
        </div>

        <button onClick={handlePrint} className="btn-primary text-xs px-5 py-2.5 gap-2">
          <Printer className="w-4 h-4" />
          Print Sticker Sheet
        </button>
      </div>

      {/* Sheet Controls */}
      <div className="card p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-1.5">
              Stickers Per Page
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSheetLayout('6')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                  sheetLayout === '6'
                    ? 'border-primary-500 bg-primary-50 text-primary-700'
                    : 'border-dark-100 text-dark-600'
                }`}
              >
                6 Large Stickers
              </button>
              <button
                type="button"
                onClick={() => setSheetLayout('12')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                  sheetLayout === '12'
                    ? 'border-primary-500 bg-primary-50 text-primary-700'
                    : 'border-dark-100 text-dark-600'
                }`}
              >
                12 Compact Stickers
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-1.5">
              Top Header Banner
            </label>
            <input
              type="text"
              value={headerTitle}
              onChange={(e) => setHeaderTitle(e.target.value)}
              className="input-field text-xs py-2 uppercase"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-1.5">
              Theme Accent Color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-9 h-9 rounded-lg cursor-pointer border border-dark-200"
              />
              <span className="text-xs font-mono uppercase text-dark-600">{accentColor}</span>
            </div>
          </div>
        </div>
      </div>

      {/* A4 Printable Sheet Simulation */}
      <div className="card p-8 bg-white border border-dark-200 shadow-xl max-w-3xl mx-auto rounded-3xl">
        <div className="text-center pb-6 border-b border-dark-100 mb-6">
          <h2 className="text-base font-bold text-dark-900 tracking-wide">{headerTitle}</h2>
          <p className="text-xs text-dark-400">{subText}</p>
        </div>

        {/* Sticker Grid */}
        <div
          className={`grid gap-6 ${
            sheetLayout === '6' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3 sm:grid-cols-4'
          }`}
        >
          {codes.map((c, i) => (
            <div
              key={i}
              className="border-2 border-dashed border-dark-300 rounded-2xl p-4 flex flex-col items-center text-center relative group hover:border-primary-500 transition-colors"
            >
              {/* Cut Mark Indicator */}
              <span className="absolute -top-2.5 -right-2.5 text-[9px] bg-dark-100 text-dark-500 px-1.5 py-0.5 rounded font-mono">
                ✂ CUT
              </span>

              <div
                className="w-full py-1 rounded text-[10px] font-black uppercase text-white mb-2"
                style={{ backgroundColor: accentColor }}
              >
                SCAN FOR 3D AR
              </div>

              {/* Simplified QR simulation */}
              <div className="w-24 h-24 bg-dark-50 border border-dark-200 rounded-lg p-1.5 flex items-center justify-center my-1">
                <div className="grid grid-cols-5 grid-rows-5 gap-0.5 w-full h-full">
                  {Array.from({ length: 25 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`rounded-[1px] ${
                        [0, 1, 2, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 23, 24].includes(idx)
                          ? 'bg-dark-900'
                          : 'bg-white'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="text-xs font-bold text-dark-900 mt-2">{c.title}</div>
              <div className="text-[9px] text-dark-400">iOS • Android WebAR</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
