'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Image as ImageIcon, Sparkles, Upload, Eye, RefreshCw, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function ARPhotoStudioPage() {
  const [photoUrl, setPhotoUrl] = useState(
    'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=800&auto=format&fit=crop'
  );
  const [frameStyle, setFrameStyle] = useState('gallery-black');
  const [frameWidth, setFrameWidth] = useState(24);
  const [depth, setDepth] = useState(15);
  const [title, setTitle] = useState('Masterpiece Artwork AR');
  const [uploading, setUploading] = useState(false);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const frames = [
    { id: 'borderless', name: 'Without Border (Clean)', color: 'transparent' },
    { id: 'gallery-black', name: 'Museum Black', color: '#111827' },
    { id: 'floating-glass', name: 'Floating Glass', color: '#e2e8f0' },
    { id: 'gold-ornate', name: 'Baroque Gold', color: '#d97706' },
    { id: 'minimal-white', name: 'Nordic White', color: '#ffffff' },
  ];

  const handlePhotoUpload = async (file: File) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error('Photo upload failed');
      const data = await res.json();
      setPhotoUrl(data.url);
      setUploadedName(file.name);
      if (title === 'Masterpiece Artwork AR') {
        setTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
      toast.success(`${file.name} uploaded!`);
    } catch (err: any) {
      toast.error(err.message || 'Could not upload photo');
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: `Framed spatial photograph experience with ${frameStyle} border.`,
          type: 'ar_photo',
          brandColor:
            frameStyle === 'borderless'
              ? '#3b82f6'
              : frames.find((f) => f.id === frameStyle)?.color || '#e11d48',
          settings: {
            photoUrl,
            frameStyle,
            frameWidth: frameStyle === 'borderless' ? 0 : frameWidth,
            depth,
            autoRotate: true,
          },
        }),
      });

      if (!res.ok) throw new Error('Failed to publish');
      const data = await res.json();
      setCreatedCode(data);
      toast.success('Spatial AR Photo published! Scan QR on iPhone/Android.');
    } catch (err: any) {
      toast.error(err.message || 'Failed to create AR code');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePhotoUpload(f);
        }}
      />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold mb-2">
            <ImageIcon className="w-3.5 h-3.5" />
            AR Photo & Art Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Spatial 3D Framed Photo Generator
          </h1>
          <p className="text-sm text-dark-500">
            Upload your own photo or artwork and display it framed in physical 3D space on iPhone & Android.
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
                Artwork / Photo Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            {/* Real Photo Upload Dropzone */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Upload Your Own Photo (JPG, PNG, WebP)
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handlePhotoUpload(f);
                }}
                className="border-2 border-dashed border-dark-200 hover:border-rose-400 rounded-2xl p-6 text-center bg-dark-50/50 cursor-pointer transition-colors"
              >
                {uploading ? (
                  <RefreshCw className="w-7 h-7 text-rose-500 mx-auto mb-2 animate-spin" />
                ) : (
                  <Upload className="w-7 h-7 text-rose-500 mx-auto mb-2" />
                )}
                <p className="text-sm font-semibold text-dark-800">
                  {uploading
                    ? 'Uploading your photo...'
                    : uploadedName
                      ? `Uploaded: ${uploadedName} (Click to change)`
                      : 'Click or drag & drop your photo here'}
                </p>
                <p className="text-[11px] text-dark-400 mt-1">
                  Works directly on iPhone & Android camera
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Or Paste Image URL
              </label>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="input-field text-sm font-mono"
              />
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[11px] text-dark-400">Sample art:</span>
                <button
                  type="button"
                  onClick={() => setPhotoUrl('https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=800&auto=format&fit=crop')}
                  className="text-[11px] text-primary-600 hover:underline"
                >
                  Classic Art
                </button>
                <span className="text-dark-300">•</span>
                <button
                  type="button"
                  onClick={() => setPhotoUrl('https://images.unsplash.com/photo-1541701494587-cb58502866ab?w=800&auto=format&fit=crop')}
                  className="text-[11px] text-primary-600 hover:underline"
                >
                  Abstract Color
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                3D Frame Material & Style
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {frames.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFrameStyle(f.id)}
                    className={`p-3 rounded-xl border text-left text-xs transition-all ${frameStyle === f.id
                      ? 'border-rose-500 bg-rose-50/50 text-rose-800 font-bold'
                      : 'border-dark-100 hover:border-dark-200 text-dark-700'
                      }`}
                  >
                    <div>{f.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  Frame Border: {frameWidth}px
                </label>
                <input
                  type="range"
                  min="8"
                  max="40"
                  value={frameWidth}
                  onChange={(e) => setFrameWidth(Number(e.target.value))}
                  className="w-full accent-rose-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  Spatial Thickness: {depth}mm
                </label>
                <input
                  type="range"
                  min="5"
                  max="35"
                  value={depth}
                  onChange={(e) => setDepth(Number(e.target.value))}
                  className="w-full accent-rose-600 cursor-pointer"
                />
              </div>
            </div>

            <button
              onClick={handlePublish}
              disabled={isSubmitting || uploading}
              className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-rose-600 to-rose-700"
            >
              <Sparkles className="w-4 h-4" />
              {isSubmitting ? 'Generating AR Photo Code...' : 'Publish Spatial AR Photo Code'}
            </button>
          </div>
        </div>

        {/* 3D Framed Canvas Preview + Live Scannable QR Code */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-rose-600" />
              Spatial Frame Simulation
            </h3>
            <p className="text-[11px] text-dark-400 mb-6">3D Depth & Wall Hang Angle</p>

            <div
              className="h-72 rounded-2xl bg-gradient-to-br from-dark-900 to-dark-950 flex items-center justify-center p-6 relative overflow-hidden shadow-2xl border border-dark-800"
              style={{ perspective: '900px' }}
            >
              <div
                className={`transition-all duration-300 shadow-2xl overflow-hidden flex items-center justify-center ${frameStyle === 'borderless' ? 'rounded-none' : 'rounded-lg'
                  }`}
                style={{
                  transform: 'none',
                  boxShadow: frameStyle === 'borderless' ? 'none' : '0 20px 40px rgba(0,0,0,0.6)',
                  border:
                    frameStyle === 'borderless'
                      ? 'none'
                      : `${frameWidth / 3}px solid ${frames.find((f) => f.id === frameStyle)?.color}`,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoUrl}
                  alt="Spatial Art"
                  className="w-48 h-48 object-cover"
                />
              </div>
            </div>

            {createdCode && (
              <div className="mt-6 pt-6 border-t border-dark-100 space-y-3">
                <ARCodePreview
                  url={createdCode.arExperienceUrl}
                  title={createdCode.title}
                  brandColor="#e11d48"
                  size={200}
                  showDownload={true}
                />
                <a
                  href={createdCode.arExperienceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary w-full py-2.5 text-xs justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Artwork AR on Phone
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
