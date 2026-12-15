'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Sparkles, Wand2, Upload, Eye, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';
import ModelViewer from '@/components/ar/ModelViewer';

export default function ARGenAIStudioPage() {
  const [title, setTitle] = useState('AI Reconstructed 3D Object');
  const [prompt, setPrompt] = useState('Sculpted museum artifact in studio lighting');
  const [style, setStyle] = useState('realistic');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generated, setGenerated] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePhotoTo3D = async () => {
    if (!selectedFile) {
      toast.error('Please upload a reference photo for real Photo-to-3D AI generation');
      return;
    }

    setIsGenerating(true);
    setGenerated(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('mode', 'mesh');
      fd.append('title', title.trim() || selectedFile.name.replace(/\.[^/.]+$/, ''));

      const res = await fetch('/api/reconstruct', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI 3D generation failed');

      setGenerated(data);
      toast.success(`Real 3D GLB generated via ${data.engine || data.device}!`);
    } catch (err: any) {
      toast.error(err?.message || 'AI 3D generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSampleSample3D = async () => {
    setIsGenerating(true);
    setGenerated(null);
    try {
      const res = await fetch('/api/reconstruct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previewImageUrl: '/uploads/1796331872336-2.png',
          mode: 'mesh',
          title: `${title || 'AI 3D Asset'} (${style})`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI 3D generation failed');
      setGenerated(data);
      toast.success(`3D Model + AR QR Code created (${data.engine || data.device})!`);
    } catch (err: any) {
      toast.error(err?.message || 'Generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setSelectedFile(f);
            setTitle(f.name.replace(/\.[^/.]+$/, ''));
          }
        }}
      />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-50 text-purple-700 text-xs font-semibold mb-2">
            <Wand2 className="w-3.5 h-3.5" />
            AR GenAI Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            AI-Powered Photo-to-3D Model Generator
          </h1>
          <p className="text-sm text-dark-500">
            Convert reference photos into real AR-ready .GLB 3D models using Cloud 3D AI (InstantMesh / TRELLIS) + local CUDA fallback.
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
                Asset Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Reference Photo (Real AI Reconstruction)
              </label>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-purple-200 hover:border-purple-400 bg-purple-50/40 flex flex-col items-center gap-2 text-xs text-purple-800 font-semibold transition-colors"
              >
                <Upload className="w-5 h-5" />
                <span>{selectedFile ? `Selected: ${selectedFile.name}` : 'Click to upload JPG/PNG/WebP reference photo'}</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Prompt Notes & Fidelity Metadata
              </label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={2}
                className="input-field text-sm"
              />
              <div className="grid grid-cols-3 gap-2 mt-3">
                {['realistic', 'stylized-pbr', 'low-poly'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStyle(s)}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border capitalize ${
                      style === s
                        ? 'border-purple-600 bg-purple-50 text-purple-700 font-bold'
                        : 'border-dark-100 text-dark-600'
                    }`}
                  >
                    {s.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={handlePhotoTo3D}
                disabled={isGenerating}
                className="btn-primary py-3 gap-2 text-xs justify-center bg-gradient-to-r from-purple-600 to-primary-600"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Reconstructing 3D GLB...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Generate from Uploaded Photo
                  </>
                )}
              </button>
              <button
                onClick={handleSampleSample3D}
                disabled={isGenerating}
                className="py-3 px-4 rounded-xl border border-dark-200 hover:bg-dark-50 text-xs font-semibold text-dark-700 flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-purple-600" />
                Run with Sample Reference
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-purple-600" />
              Generated 3D Asset & AR QR
            </h3>
            <p className="text-[11px] text-dark-400 mb-4">Interactive GLB preview + scannable AR Code</p>

            {generated?.glbUrl ? (
              <div className="space-y-4">
                <div className="h-56 rounded-2xl overflow-hidden bg-dark-900 border border-dark-800">
                  <ModelViewer src={generated.glbUrl} alt={title} className="w-full h-full" />
                </div>
                <div className="text-xs text-dark-500">
                  Engine: <b>{generated.engine || generated.device}</b> • {(generated.glbSize / 1024).toFixed(0)} KB
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={generated.downloadUrl || generated.glbUrl}
                    download
                    className="btn-secondary py-2 text-xs justify-center gap-1"
                  >
                    Download .GLB
                  </a>
                  {generated.arCode?.id && (
                    <Link
                      href={`/ar/${generated.arCode.id}`}
                      target="_blank"
                      className="btn-primary py-2 text-xs justify-center gap-1"
                    >
                      Open Live AR
                    </Link>
                  )}
                </div>
                {generated.arCode && (
                  <ARCodePreview
                    url={generated.arCode.arExperienceUrl || `${window.location.origin}/ar/${generated.arCode.id}`}
                    title={generated.arCode.title}
                    brandColor="#8b5cf6"
                    size={170}
                    showDownload={true}
                  />
                )}
              </div>
            ) : (
              <div className="h-64 rounded-2xl bg-dark-50 border border-dark-100 flex flex-col items-center justify-center p-6 text-dark-400 text-xs">
                Upload a photo or click &ldquo;Run with Sample Reference&rdquo; to build a real 3D GLB model.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
