'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Eye, Upload, Scan, Zap, RefreshCw, Download, ExternalLink, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ModelViewer from '@/components/ar/ModelViewer';
import ARCodePreview from '@/components/ar/ARCodePreview';
import { extractVideoPosterPng } from '@/lib/video-frame';

export default function ARSplatStudioPage() {
  const [title, setTitle] = useState('Gaussian Splat 3D Scene');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const runSplat = async (useSample = false) => {
    if (!useSample && !selectedFile) {
      toast.error('Please upload a video first or click "Test with Sample Video"');
      return;
    }

    setIsProcessing(true);
    setResult(null);

    try {
      let res: Response;
      if (useSample) {
        res = await fetch('/api/reconstruct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileUrl: '/uploads/user-video-portrait.mp4',
            previewImageUrl: '/uploads/1796331872336-2.png',
            mode: 'splat',
            title: title || 'Gaussian Splat Scene',
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('file', selectedFile!);
        if (selectedFile!.type.startsWith('video/')) {
          const poster = await extractVideoPosterPng(selectedFile!);
          if (poster) formData.append('previewImage', poster, 'frame.png');
        }
        formData.append('mode', 'splat');
        formData.append('title', title || selectedFile!.name);
        res = await fetch('/api/reconstruct', {
          method: 'POST',
          body: formData,
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Splatting failed');

      setResult(data);
      toast.success(`Generated ${data.points?.toLocaleString()} 3D Gaussian Splats!`);
    } catch (err: any) {
      toast.error(err.message || 'Creation failed');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp4,.mov,.webm,.jpg,.jpeg,.png"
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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold mb-2">
            <Scan className="w-3.5 h-3.5" />
            GPU 3D Gaussian Splatting Engine
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            AR Splat (Gaussian Splatting) Generator
          </h1>
          <p className="text-sm text-dark-500">
            Fuses multi-frame video depth into real `.SPLAT`, `.PLY`, and `.GLB` 3D spatial assets on your GPU.
          </p>
        </div>

        <Link href="/dashboard/create" className="btn-secondary text-xs px-4 py-2">
          ← Back to Studio
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 space-y-6">
          <div className="card p-6 space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Splat Experience Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  setSelectedFile(f);
                  setTitle(f.name.replace(/\.[^/.]+$/, ''));
                }
              }}
              className="border-2 border-dashed border-dark-200 hover:border-teal-500 rounded-2xl p-8 text-center bg-dark-50/50 cursor-pointer"
            >
              <Upload className="w-8 h-8 text-teal-600 mx-auto mb-2" />
              <div className="text-sm font-semibold text-dark-800">
                {selectedFile ? `Selected: ${selectedFile.name}` : 'Drop video (.MP4 / .MOV) or click to browse'}
              </div>
              <div className="text-[11px] text-dark-400 mt-1">
                Extracts multi-frame keyframes & exports real `.splat`, `.ply`, and `.glb` files
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                onClick={() => runSplat(false)}
                disabled={isProcessing}
                className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-teal-600 to-cyan-600"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Building 3D Gaussian Splats...
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    Generate Real .SPLAT / .PLY / .GLB
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => runSplat(true)}
                disabled={isProcessing}
                className="btn-secondary w-full py-2.5 text-xs justify-center"
              >
                Test Instantly with Uploaded Video
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-teal-600" />
              3D Gaussian Splat Output
            </h3>
            <p className="text-[11px] text-dark-400 mb-4">Real-time interactive 3D preview & downloads</p>

            {result ? (
              <div className="space-y-4 text-left">
                <div className="h-72 rounded-2xl overflow-hidden border border-dark-100">
                  <ModelViewer src={result.glbUrl} alt={title} className="w-full h-full" />
                </div>

                <div className="p-3 rounded-xl bg-teal-50 border border-teal-100 text-teal-800 text-xs font-medium flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-teal-600" />
                    {result.points?.toLocaleString()} Splats • {result.device?.toUpperCase()}
                  </span>
                  <span className="font-mono text-[11px]">{(result.elapsedMs / 1000).toFixed(1)}s</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {result.splatUrl && (
                    <a href={result.splatUrl} download className="btn-secondary py-2 text-xs justify-center gap-1">
                      <Download className="w-3.5 h-3.5" /> .SPLAT
                    </a>
                  )}
                  {result.plyUrl && (
                    <a href={result.plyUrl} download className="btn-secondary py-2 text-xs justify-center gap-1">
                      <Download className="w-3.5 h-3.5" /> .PLY
                    </a>
                  )}
                  <a href={result.downloadUrl || result.glbUrl} download className="btn-secondary py-2 text-xs justify-center gap-1">
                    <Download className="w-3.5 h-3.5" /> .GLB
                  </a>
                </div>

                {result.arCode && (
                  <div className="space-y-3">
                    <Link
                      href={`/ar/${result.arCode.id}`}
                      target="_blank"
                      className="btn-primary w-full py-2.5 text-xs justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Launch in Live WebAR
                    </Link>
                    <ARCodePreview
                      url={result.arCode.arExperienceUrl}
                      title={result.arCode.title}
                      brandColor="#0d9488"
                      size={170}
                      showDownload={true}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="h-64 rounded-2xl bg-dark-50 border border-dark-100 flex items-center justify-center p-6 text-xs text-dark-400">
                Upload a video or click &ldquo;Test Instantly with Uploaded Video&rdquo; to generate real `.splat`, `.ply`, and `.glb` 3D files.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
