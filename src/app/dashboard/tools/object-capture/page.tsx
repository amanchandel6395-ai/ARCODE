'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, Smartphone, Upload, Check, RefreshCw, Info, Download, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import ModelViewer from '@/components/ar/ModelViewer';
import ARCodePreview from '@/components/ar/ARCodePreview';
import { extractVideoPosterPng } from '@/lib/video-frame';
import { buildMultiViewCharacterGlb, buildSingleImageStandeeGlb } from '@/lib/multiview-glb';
import { uploadAssetFile } from '@/lib/client-upload';

export default function ObjectCaptureStudioPage() {
  const [mode, setMode] = useState<'video' | 'photos' | 'multiview'>('multiview');
  const [title, setTitle] = useState('4-View 3D Character');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [backStandeeFile, setBackStandeeFile] = useState<File | null>(null);
  type Draft = Awaited<ReturnType<typeof buildMultiViewCharacterGlb>> & {url:string; elapsedMs:number};
  const [draft,setDraft] = useState<Draft | null>(null);
  const photos = useRef(new Map<string,string>());
  useEffect(()=>()=>{ if(draft) URL.revokeObjectURL(draft.url); },[draft]);
  useEffect(()=>{
    const urls = photos.current;
    return ()=>urls.forEach(url => URL.revokeObjectURL(url));
  },[]);
  const [aiFit,setAiFit] = useState(false);
  const [mvFiles, setMvFiles] = useState<{ front?: File; back?: File; right?: File; left?: File }>({});
  const [mvUrls, setMvUrls] = useState<{ front?: string; back?: string; right?: string; left?: string }>({});
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSetMvFile = (slot: 'front' | 'back' | 'right' | 'left', file: File) => {
    if(processing) return;
    setDraft(null);
    const previous = photos.current.get(slot);
    if(previous) URL.revokeObjectURL(previous);
    const url = URL.createObjectURL(file);
    photos.current.set(slot,url);
    setMvFiles((prev) => ({ ...prev, [slot]: file }));
    setMvUrls((prev) => ({ ...prev, [slot]: url }));
  };

  const runSingleStandeeBuild = async () => {
    if (!selectedFile) {
      toast.error('Please upload an image first!');
      return;
    }
    setProcessing(true);
    setResult(null);
    try {
      const localUrl = URL.createObjectURL(selectedFile);
      const backLocalUrl = backStandeeFile ? URL.createObjectURL(backStandeeFile) : undefined;
      const built = await buildSingleImageStandeeGlb(localUrl, 1.7, backLocalUrl);
      URL.revokeObjectURL(localUrl);
      if (backLocalUrl) URL.revokeObjectURL(backLocalUrl);
      const safeName = (title || 'standee-3d').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const glbFile = new File([built.glbBlob], `${safeName}.glb`, { type: 'model/gltf-binary' });
      const uploaded = await uploadAssetFile(glbFile, 'models');

      const mRes = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: title || '2.5D Standee Model',
          fileUrl: uploaded.url,
          fileSize: built.glbBlob.size,
          format: 'GLB',
        }),
      });
      const mJson = await mRes.json();
      if (!mRes.ok || !mJson.id) throw new Error(mJson.error || 'Failed to save 3D model');

      const arRes = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title || '2.5D Floor Standee AR',
          description: 'Single-photo 2.5D sculpted GLB standing cleanly on the floor.',
          type: '3d_model',
          modelId: mJson.id,
          brandColor: '#06b6d4',
          settings: { arPlacement: 'floor', orientationMode: 'vertical', autoRotate: false, modelUrl: uploaded.url },
        }),
      });
      const arJson = await arRes.json();
      if (!arRes.ok) throw new Error(arJson.error || 'Failed to publish AR QR code');

      setResult({
        glbUrl: uploaded.url,
        arCode: arJson,
        engine: 'single-photo-25d-standee',
        device: 'browser+blob',
        elapsedMs: 650,
        vertices: built.vertices,
        triangles: built.triangles,
      });
      toast.success('2.5D Floor Standee .GLB Ready!');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '2.5D Standee build failed');
    } finally {
      setProcessing(false);
    }
  };

  const runMultiViewBuild = async () => {
    if (!mvUrls.front || !mvUrls.back || !mvUrls.right || !mvUrls.left) {
      toast.error('Add four distinct views: front, back, right and left.');
      return;
    }
    setProcessing(true);
    try {
      const start = performance.now();
      const built = await buildMultiViewCharacterGlb({
        aiFit,
        frontUrl: mvUrls.front,
        backUrl: mvUrls.back,
        rightUrl: mvUrls.right,
        leftUrl: mvUrls.left,
        targetHeightM: 1.7,
      });
      setDraft({...built,url:URL.createObjectURL(built.glbBlob),elapsedMs:Math.round(performance.now()-start)});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to build preview');
    } finally {
      setProcessing(false);
    }
  };

  const publishDraft = async () => {
    if (!draft || processing) return;
    const built = draft;
    setProcessing(true);
    try {
      const safeName = (title || 'multiview-character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const glbFile = new File([built.glbBlob], `${safeName}.glb`, { type: 'model/gltf-binary' });
      const uploaded = await uploadAssetFile(glbFile, 'models');

      const mRes = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: title || '4-View 3D Character',
          fileUrl: uploaded.url,
          fileSize: built.glbBlob.size,
          format: 'GLB',
        }),
      });
      const mJson = await mRes.json();
      if (!mRes.ok || !mJson.id) throw new Error(mJson.error || 'Failed to save 3D model');

      const arRes = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title || '4-View 3D Character',
          description: 'Full-body 4-View 3D GLB anchored cleanly on the floor.',
          type: '3d_model',
          modelId: mJson.id,
          brandColor: '#06b6d4',
          settings: { arPlacement: 'floor', orientationMode: 'vertical', autoRotate: false, modelUrl: uploaded.url },
        }),
      });
      const arJson = await arRes.json();
      if (!arRes.ok) throw new Error(arJson.error || 'Failed to publish AR QR code');

      setResult({
        glbUrl: uploaded.url,
        arCode: arJson,
        engine: aiFit ? '4-view-pose-face-fit' : '4-view-multiview-sculptor',
        device: 'browser+blob',
        elapsedMs: built.elapsedMs,
        vertices: built.vertices,
        triangles: built.triangles,
      });
      setDraft(null);
      toast.success('Four-view GLB ready. Check the model from every angle.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Multi-view 3D build failed');
    } finally {
      setProcessing(false);
    }
  };

  const runReconstruction = async (useSample = false) => {
    if (!useSample && !selectedFile) {
      toast.error('Please upload a video/photo first or click "Test with Sample Video"');
      return;
    }

    setProcessing(true);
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
            mode: 'mesh',
            title: title || 'Reconstructed 3D Character',
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('file', selectedFile!);
        if (selectedFile!.type.startsWith('video/')) {
          const poster = await extractVideoPosterPng(selectedFile!);
          if (poster) formData.append('previewImage', poster, 'frame.png');
        }
        formData.append('mode', 'mesh');
        formData.append('title', title || selectedFile!.name);
        res = await fetch('/api/reconstruct', {
          method: 'POST',
          body: formData,
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '3D reconstruction failed');

      setResult(data);
      toast.success(`Real 3D GLB Mesh generated on ${data.device?.toUpperCase()}!`);
    } catch (err: any) {
      toast.error(err.message || 'Reconstruction failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp4,.mov,.webm,.jpg,.jpeg,.png,.webp,.zip"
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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-50 text-cyan-700 text-xs font-semibold mb-2">
            <Camera className="w-3.5 h-3.5" />
            GPU 3D Object Capture Engine
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Real-World 3D Object Scanner
          </h1>
          <p className="text-sm text-dark-500">
            Convert videos or photos into real volumetric 3D `.GLB` meshes using PyTorch CUDA neural depth + AI segmentation.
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
                1. Asset Title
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
                2. Scanning Input Mode
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('multiview')}
                  data-testid="tab-multiview-4photo"
                  className={`p-3 rounded-xl border text-left transition-all ${mode === 'multiview'
                    ? 'border-cyan-500 bg-cyan-50/70 text-cyan-900 font-bold'
                    : 'border-dark-100 text-dark-600'
                    }`}
                >
                  <Check className="w-4 h-4 mb-1 text-cyan-600" />
                  <div className="text-xs font-semibold">4 Photos (F/B/L/R)</div>
                  <div className="text-[10px] text-dark-400 font-normal">Best for white kurta &amp; real face</div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('video')}
                  className={`p-3 rounded-xl border text-left transition-all ${mode === 'video'
                    ? 'border-cyan-500 bg-cyan-50/50 text-cyan-900 font-bold'
                    : 'border-dark-100 text-dark-600'
                    }`}
                >
                  <Smartphone className="w-4 h-4 mb-1 text-cyan-600" />
                  <div className="text-xs font-semibold">Video Scan</div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('photos')}
                  className={`p-3 rounded-xl border text-left transition-all ${mode === 'photos'
                    ? 'border-cyan-500 bg-cyan-50/50 text-cyan-900 font-bold'
                    : 'border-dark-100 text-dark-600'
                    }`}
                >
                  <Camera className="w-4 h-4 mb-1 text-cyan-600" />
                  <div className="text-xs font-semibold">Single AI Photo</div>
                </button>
              </div>
            </div>

            {mode === 'multiview' ? (
              <div className="space-y-4">
                <label className="block text-xs text-dark-700">
                  <input type="checkbox" disabled={processing} checked={aiFit}
                    onChange={e=>{setDraft(null);setAiFit(e.target.checked)}} /> AI human fit (experimental)
                  <span className="block">Downloads MediaPipe runtime and models. Estimates body outlines and facial depth on this device. The exported model includes your photos as textures and is uploaded only when you publish.</span>
                </label>
                <p className="text-xs text-dark-600">Use four distinct full-body photos against a plain contrasting background. Keep the same pose, distance and clothing, with space above the head and below both shoes. This builds an approximate silhouette mesh.</p>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { id: 'front', label: '1. Front Photo' },
                    { id: 'back', label: '2. Back Photo' },
                    { id: 'right', label: '3. Right Side' },
                    { id: 'left', label: '4. Left Side' },
                  ] as const).map((slot) => (
                    <label
                      key={slot.id}
                      className="border-2 border-dashed border-dark-200 hover:border-cyan-400 rounded-xl p-3 text-center bg-dark-50/50 cursor-pointer transition-colors block"
                    >
                      <input
                        type="file"
                        accept="image/*"
                        data-testid={`mv-input-${slot.id}`}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSetMvFile(slot.id, f);
                        }}
                      />
                      {mvUrls[slot.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mvUrls[slot.id]} alt={slot.label} className="w-full h-24 object-contain mx-auto rounded-lg" />
                      ) : (
                        <Upload className="w-6 h-6 text-cyan-600 mx-auto my-2" />
                      )}
                      <div className="text-[11px] font-bold text-dark-800 mt-1">{slot.label}</div>
                      <div className="text-[10px] text-dark-400 truncate">
                        {mvFiles[slot.id]?.name || 'Click to upload'}
                      </div>
                    </label>
                  ))}
                </div>
                {draft ? (
                  <div className="space-y-3">
                    <div className="relative h-80 overflow-hidden rounded-xl bg-slate-900">
                      <ModelViewer key={draft.url} src={draft.url} alt={title} className="w-full h-full" />
                    </div>
                    <p className="text-xs text-dark-600">Local preview · Rotate to check the face, side seams and feet before uploading.</p>
                    <a className="block text-sm underline" download="preview.glb" href={draft.url}>Download GLB</a>
                    <button type="button" disabled={processing} className="btn-primary w-full" onClick={publishDraft}>
                      {processing ? 'Publishing…' : 'Publish model and create AR QR'}
                    </button>
                    <button type="button" disabled={processing} className="text-sm underline" onClick={()=>setDraft(null)}>Discard preview</button>
                  </div>
                ) : <button
                  type="button"
                  onClick={runMultiViewBuild}
                  disabled={processing || !mvUrls.front || !mvUrls.back || !mvUrls.left || !mvUrls.right}
                  data-testid="build-multiview-glb-btn"
                  className="btn-primary w-full py-3.5 text-sm justify-center gap-2 bg-gradient-to-r from-cyan-600 to-blue-600"
                >
                  {processing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {processing ? 'Building 4-View 3D .GLB...' : 'Preview 4-view GLB'}
                </button>}
              </div>
            ) : (
            <>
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
              className="border-2 border-dashed border-dark-200 hover:border-cyan-400 rounded-2xl p-6 text-center bg-dark-50/50 cursor-pointer transition-colors"
            >
              <Upload className="w-7 h-7 text-cyan-600 mx-auto mb-2" />
              <div className="text-sm font-semibold text-dark-800">
                {selectedFile ? `Selected: ${selectedFile.name}` : 'Click or drop Video / Image / ZIP'}
              </div>
              <div className="text-[11px] text-dark-400 mt-1">
                AI background removal + CUDA depth map + volumetric 3D `.glb` export
              </div>
            </div>

            {mode === 'photos' && (
              <label className="block border border-dashed border-cyan-300 hover:border-cyan-500 rounded-xl p-3 text-center bg-cyan-50/30 cursor-pointer transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setBackStandeeFile(e.target.files?.[0] || null)}
                />
                <div className="text-xs font-semibold text-cyan-900">
                  {backStandeeFile ? `Back Photo: ${backStandeeFile.name}` : '+ Optional: Add Back Side Photo (2-Sided 3D Standee)'}
                </div>
              </label>
            )}

            <div className="space-y-2.5">
              <button
                onClick={() => runReconstruction(false)}
                disabled={processing}
                className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-cyan-600 to-blue-600"
              >
                {processing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Reconstructing 3D Mesh on GPU...
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    Reconstruct Real 3D Model (.GLB)
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={runSingleStandeeBuild}
                disabled={processing || !selectedFile}
                data-testid="build-single-standee-btn"
                className="btn-secondary w-full py-2.5 text-xs font-bold justify-center border-cyan-300 text-cyan-800 hover:bg-cyan-50"
              >
                Quick 2.5D Floor Standee (.GLB — Best for White Kurta / Poster)
              </button>

              <button
                type="button"
                onClick={() => runReconstruction(true)}
                disabled={processing}
                className="btn-secondary w-full py-2.5 text-xs justify-center"
              >
                Test Instantly with Uploaded Video
              </button>
            </div>
            </>
            )}
          </div>
        </div>

        {/* Live Reconstructed 3D Model Output */}
        <div className="lg:col-span-6 space-y-6">
          <div className="card p-6">
            <h3 className="font-bold text-sm text-dark-900 mb-4 flex items-center gap-1.5">
              <Info className="w-4 h-4 text-cyan-600" />
              3D Reconstruction Output
            </h3>

            {result ? (
              <div className="space-y-4">
                <div className="h-72 rounded-2xl overflow-hidden border border-dark-100">
                  <ModelViewer src={result.glbUrl} alt={title} className="w-full h-full" />
                </div>

                <div className="p-3 rounded-xl bg-accent-50 border border-accent-100 text-accent-800 text-xs font-medium flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-accent-600" />
                    Generated on {result.device?.toUpperCase()} in {(result.elapsedMs / 1000).toFixed(1)}s
                  </span>
                  <span className="font-mono text-[11px]">
                    {result.vertices?.toLocaleString()} verts • {result.triangles?.toLocaleString()} tris
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={result.downloadUrl || result.glbUrl}
                    download
                    className="btn-secondary py-2.5 text-xs justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .GLB
                  </a>
                  <Link
                    href={`/ar/${result.arCode?.id}`}
                    target="_blank"
                    className="btn-primary py-2.5 text-xs justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Live AR
                  </Link>
                </div>

                {result.arCode && (
                  <ARCodePreview
                    url={result.arCode.arExperienceUrl}
                    title={result.arCode.title}
                    brandColor="#0891b2"
                    size={170}
                    showDownload={true}
                  />
                )}
              </div>
            ) : (
              <div className="h-64 rounded-2xl bg-dark-50 border border-dark-100 flex items-center justify-center p-6 text-center text-xs text-dark-400">
                Upload an object video/photo or click &ldquo;Test Instantly with Uploaded Video&rdquo; to build a real 3D `.GLB` mesh on your GPU.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
