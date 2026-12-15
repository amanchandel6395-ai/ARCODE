'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Share2, Copy, Check, Eye, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';

interface ARCodePreviewProps {
  url: string;
  title?: string;
  brandColor?: string;
  brandLogo?: string;
  size?: number;
  showDownload?: boolean;
}

export default function ARCodePreview({
  url,
  title = 'AR Experience',
  brandColor = '#3b82f6',
  brandLogo,
  size = 280,
  showDownload = true,
}: ARCodePreviewProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      color: {
        dark: brandColor,
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
    })
      .then((res) => setDataUrl(res))
      .catch((err) => console.error('Failed to generate QR code:', err));
  }, [url, brandColor, size]);

  const handleDownload = async (format: 'png' | 'svg') => {
    if (format === 'svg') {
      try {
        const svgStr = await QRCode.toString(url, {
          type: 'svg',
          width: size * 2,
          margin: 2,
          color: { dark: brandColor, light: '#ffffff' },
          errorCorrectionLevel: 'H',
        });
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${title.toLowerCase().replace(/\s+/g, '-')}-ar-code.svg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        toast.success('Downloaded SVG');
      } catch {
        toast.error('Failed to export SVG');
      }
      return;
    }
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${title.toLowerCase().replace(/\s+/g, '-')}-ar-code.png`;
    a.click();
    toast.success('Downloaded PNG');
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    toast.success('AR Link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="card p-6 flex flex-col items-center text-center">
      <div className="relative mb-5 p-4 rounded-2xl bg-white shadow-inner border border-dark-100">
        {dataUrl ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dataUrl}
              alt={title}
              width={size}
              height={size}
              className="rounded-xl"
            />
            {brandLogo && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 bg-white rounded-xl shadow-md p-1.5 flex items-center justify-center border border-dark-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={brandLogo} alt="Logo" className="w-full h-full object-contain" />
              </div>
            )}
          </div>
        ) : (
          <div
            style={{ width: size, height: size }}
            className="flex items-center justify-center text-dark-400 bg-dark-50 rounded-xl animate-pulse"
          >
            Generating AR Code...
          </div>
        )}
      </div>

      <h4 className="font-semibold text-dark-900 text-base mb-1">{title}</h4>
      <p className="text-xs text-dark-500 mb-5 max-w-[240px]">
        Scan using iOS Camera or Android Chrome to launch WebAR experience
      </p>

      {showDownload && (
        <div className="w-full space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleDownload('png')}
              className="btn-secondary py-2 text-xs gap-1.5 w-full justify-center"
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
            <button
              onClick={() => handleDownload('svg')}
              className="btn-secondary py-2 text-xs gap-1.5 w-full justify-center"
            >
              <Download className="w-3.5 h-3.5" />
              SVG
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleCopyLink}
              className="btn-secondary py-2 text-xs gap-1.5 w-full justify-center"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-accent-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary py-2 text-xs gap-1.5 w-full justify-center"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Preview
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
