'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Video,
  Sparkles,
  Eye,
  Upload,
  RefreshCw,
  ExternalLink,
  Check,
  Layers,
  Eraser,
  Camera,
  Save,
  Plus,
  Box,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';
import ChromaVideoAR, { type AROrientationMode } from '@/components/ar/ChromaVideoAR';
import ModelViewer from '@/components/ar/ModelViewer';
import { uploadAssetFile } from '@/lib/client-upload';

interface SavedARVideoItem {
  id: string;
  type?: string;
  modelId?: string | null;
  model?: { id: string; name: string; fileUrl: string; usdzUrl?: string | null } | null;
  title: string;
  arExperienceUrl: string;
  qrCodeUrl?: string | null;
  settings?: string | null;
}

interface ModelLibraryItem {
  id: string;
  name: string;
  fileUrl: string;
  usdzUrl?: string | null;
  fileSize?: number;
}

export default function ARVideoStudioPage() {
  const [assetMode, setAssetMode] = useState<'video' | 'model'>('video');
  const [videoUrl, setVideoUrl] = useState('/uploads/user-video-portrait.mp4');
  const [title, setTitle] = useState('2.5D Hologram Video AR');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [modelsList, setModelsList] = useState<ModelLibraryItem[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [isUploadingModel, setIsUploadingModel] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const modelFileInputRef = useRef<HTMLInputElement>(null);

  const [chromaKey, setChromaKey] = useState(true);
  const [cleanCornerLogo, setCleanCornerLogo] = useState(true);
  const [depth25D, setDepth25D] = useState(0.78);
  const [tolerance, setTolerance] = useState(0.42);
  const [smoothness, setSmoothness] = useState(0.16);
  const [scale, setScale] = useState(1.0);
  const [heightCm, setHeightCm] = useState(170);
  const [orientationMode, setOrientationMode] = useState<AROrientationMode>('auto');
  const [floorOffset, setFloorOffset] = useState(0);
  const [autoOpenCamera, setAutoOpenCamera] = useState(true);
  const [enablePhotoCapture, setEnablePhotoCapture] = useState(true);
  const [enableVideoRecord, setEnableVideoRecord] = useState(true);
  const [autoPlay, setAutoPlay] = useState(true);
  const [loop, setLoop] = useState(true);

  const [savedCodes, setSavedCodes] = useState<SavedARVideoItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<SavedARVideoItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyCodeToForm = (code: SavedARVideoItem) => {
    setEditingId(code.id);
    setCreatedCode(code);
    setTitle(code.title || '2.5D Hologram Video AR');
    setSelectedFile(null);
    if (code.type === '3d_model' || code.modelId) {
      setAssetMode('model');
      if (code.modelId) setSelectedModelId(code.modelId);
    } else {
      setAssetMode('video');
    }
    try {
      const s = code.settings ? JSON.parse(code.settings) : {};
      if (s.videoUrl) setVideoUrl(s.videoUrl);
      setChromaKey(s.chromaKey ?? true);
      setCleanCornerLogo(s.cleanCornerLogo ?? true);
      setDepth25D(typeof s.depth25D === 'number' ? s.depth25D : 0.78);
      setTolerance(typeof s.tolerance === 'number' ? s.tolerance : 0.42);
      setSmoothness(typeof s.smoothness === 'number' ? s.smoothness : 0.16);
      setScale(typeof s.scale === 'number' ? s.scale : 1.0);
      setHeightCm(typeof s.heightCm === 'number' ? s.heightCm : 170);
      setOrientationMode((s.orientationMode as AROrientationMode) || 'auto');
      setFloorOffset(typeof s.floorOffset === 'number' ? s.floorOffset : 0);
      setAutoOpenCamera(s.autoOpenCamera ?? true);
      setEnablePhotoCapture(s.enablePhotoCapture ?? true);
      setEnableVideoRecord(s.enableVideoRecord ?? true);
      setAutoPlay(s.autoPlay ?? true);
      setLoop(s.loop ?? true);
    } catch {
      // ignore malformed settings json
    }
  };

  useEffect(() => {
    Promise.all([
      fetch('/api/ar-codes?limit=60').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/models').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([codesRes, modelsRes]) => {
        if (Array.isArray(modelsRes?.data)) {
          setModelsList(modelsRes.data);
          if (modelsRes.data[0]?.id) setSelectedModelId(modelsRes.data[0].id);
        }
        if (Array.isArray(codesRes?.data)) {
          const relevant = codesRes.data.filter(
            (x: SavedARVideoItem) => x.type === 'ar_video' || x.type === '3d_model'
          );
          setSavedCodes(relevant);
          const params = new URLSearchParams(window.location.search);
          const editParam = params.get('edit');
          if (editParam) {
            const found = relevant.find((x: SavedARVideoItem) => x.id === editParam);
            if (found) applyCodeToForm(found);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleUploadNewModel = async (file: File) => {
    if (file.size > 250 * 1024 * 1024) {
      toast.error('Maximum supported 3D model size is 250 MB.');
      return;
    }
    setIsUploadingModel(true);
    setUploadPct(0);
    try {
      const uploaded = await uploadAssetFile(file, 'models', setUploadPct);

      const modelName = file.name.replace(/\.[^/.]+$/, '');
      const ext = file.name.split('.').pop()?.toUpperCase() || 'GLB';
      const mRes = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: modelName,
          fileUrl: uploaded.url,
          fileSize: uploaded.fileSize || file.size,
          format: ext,
        }),
      });
      const mJson = await mRes.json();
      if (!mRes.ok || !mJson.id) throw new Error(mJson.error || 'Failed to register 3D model');

      setModelsList((prev) => [mJson, ...prev]);
      setSelectedModelId(mJson.id);
      setAssetMode('model');
      if (!editingId) setTitle(`${modelName} 3D AR`);
      toast.success(`Added 3D Model "${modelName}"!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload 3D model');
    } finally {
      setIsUploadingModel(false);
      setUploadPct(null);
    }
  };

  const handleDeleteEditingCode = async () => {
    if (!editingId) return;
    try {
      const res = await fetch(`/api/ar-codes/${editingId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setSavedCodes((prev) => prev.filter((c) => c.id !== editingId));
      resetForNew();
      toast.success('AR experience deleted');
    } catch {
      toast.error('Failed to delete AR experience');
    }
  };

  const resetForNew = () => {
    setEditingId(null);
    setCreatedCode(null);
    setSelectedFile(null);
    setTitle('2.5D Hologram Video AR');
    setChromaKey(true);
    setCleanCornerLogo(true);
    setDepth25D(0.78);
    setTolerance(0.42);
    setSmoothness(0.16);
    setScale(1.0);
    setAutoOpenCamera(true);
    setEnablePhotoCapture(true);
    setEnableVideoRecord(true);
    setAutoPlay(true);
    setLoop(true);
  };

  const handleSaveOrPublish = async (forceNew = false) => {
    setIsSubmitting(true);
    try {
      const activeModel = modelsList.find((m) => m.id === selectedModelId);
      const settingsPayload = {
        videoUrl,
        modelUrl: activeModel?.fileUrl || undefined,
        keyColor: '#00ff00',
        chromaKey,
        cleanCornerLogo,
        depth25D,
        tolerance,
        smoothness,
        scale,
        heightCm,
        orientationMode,
        floorOffset,
        arPlacement: orientationMode === 'wall-billboard' ? 'wall' : 'floor',
        autoOpenCamera,
        enablePhotoCapture,
        enableVideoRecord,
        autoPlay,
        loop,
      };

      // If in 3D Model mode -> publish or update a 3d_model experience right from this studio!
      if (assetMode === 'model') {
        if (!selectedModelId) {
          throw new Error('Please upload or select a 3D (.glb/.usdz) model first.');
        }
        if (editingId && !forceNew) {
          const res = await fetch(`/api/ar-codes/${editingId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title,
              description: '3D Model WebAR experience with tight floor-touch grounding.',
              brandColor: '#10b981',
              settings: settingsPayload,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to update 3D AR Code');
          setCreatedCode(data);
          setSavedCodes((prev) => prev.map((c) => (c.id === data.id ? data : c)));
          toast.success('3D Model AR settings saved to QR Code!');
          return;
        }
        const res = await fetch('/api/ar-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title || '3D Model AR',
            description: '3D Model WebAR experience with tight floor-touch grounding.',
            type: '3d_model',
            modelId: selectedModelId,
            brandColor: '#10b981',
            settings: settingsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to publish 3D Model AR Code');
        setEditingId(data.id);
        setCreatedCode(data);
        setSavedCodes((prev) => [data, ...prev.filter((c) => c.id !== data.id)]);
        toast.success('New 3D Model AR QR Code published!');
        return;
      }

      // If updating an existing QR code without replacing the video file -> update via PUT keeping SAME permanent QR URL!
      if (editingId && !forceNew && !selectedFile) {
        const res = await fetch(`/api/ar-codes/${editingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description:
              'Background-removed 2D video projected as an interactive 2.5D volumetric hologram in Augmented Reality.',
            brandColor: '#10b981',
            settings: settingsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save QR settings');
        setCreatedCode(data);
        setSavedCodes((prev) => prev.map((c) => (c.id === data.id ? data : c)));
        toast.success('All settings saved permanently to same QR Code!');
        return;
      }

      if (selectedFile) {
        if (selectedFile.size > 250 * 1024 * 1024) {
          throw new Error('Maximum supported video size is 250 MB.');
        }
        setUploadPct(0);
        const uploaded = await uploadAssetFile(selectedFile, 'videos', setUploadPct);
        setUploadPct(null);
        const uploadedVideoUrl = uploaded.url;
        setVideoUrl(uploadedVideoUrl);
        setSelectedFile(null);

        if (editingId && !forceNew) {
          const putRes = await fetch(`/api/ar-codes/${editingId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title,
              settings: { ...settingsPayload, videoUrl: uploadedVideoUrl },
            }),
          });
          const putData = await putRes.json();
          if (!putRes.ok) throw new Error(putData.error || 'Failed to save video settings');
          setCreatedCode(putData);
          setSavedCodes((prev) => prev.map((c) => (c.id === putData.id ? putData : c)));
          toast.success('High-quality video & settings saved to same permanent QR Code!');
          return;
        }

        const createRes = await fetch('/api/ar-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title || selectedFile.name,
            description:
              'Background-removed 2D video projected as an interactive 2.5D volumetric hologram in Augmented Reality.',
            type: 'ar_video',
            brandColor: '#10b981',
            settings: { ...settingsPayload, videoUrl: uploadedVideoUrl },
          }),
        });
        const created = await createRes.json();
        if (!createRes.ok) throw new Error(created.error || 'Failed to publish AR Video QR Code');
        setEditingId(created.id);
        setCreatedCode(created);
        setSavedCodes((prev) => [created, ...prev]);
        toast.success('High-Quality 2.5D Video AR QR Code Published!');
      } else {
        const res = await fetch('/api/ar-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description:
              'Background-removed 2D video projected as an interactive 2.5D volumetric hologram in Augmented Reality.',
            type: 'ar_video',
            brandColor: '#10b981',
            settings: settingsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to publish AR video');
        setEditingId(data.id);
        setCreatedCode(data);
        setSavedCodes((prev) => [data, ...prev]);
        toast.success('2.5D Spatial AR QR Code published!');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to save AR code');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setSelectedFile(f);
            setVideoUrl(URL.createObjectURL(f));
            if (title === '2.5D Hologram Video AR') {
              setTitle(f.name.replace(/\.[^/.]+$/, ''));
            }
          }
        }}
      />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mb-2">
            <Video className="w-3.5 h-3.5" />
            Permanent QR • Direct Auto-Camera • 2.5D Volumetric AR
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            2D Video to 2.5D Hologram AR
          </h1>
          <p className="text-sm text-dark-500">
            Configure all AR camera, 2.5D depth, logo removal &amp; capture settings below and save directly to your permanent QR code.
          </p>
        </div>

        <Link href="/dashboard/create" className="btn-secondary text-xs px-4 py-2">
          ← Back to Studio
        </Link>
      </div>

      {/* Permanent QR Code Selector Bar (Edit & Save without breaking existing QR!) */}
      <div className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50/40 border border-emerald-200/80">
        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-1">
            Load Saved 2.5D QR Code (Edit &amp; Save Settings Without Changing QR)
          </label>
          <select
            value={editingId || ''}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) {
                resetForNew();
                return;
              }
              const found = savedCodes.find((c) => c.id === id);
              if (found) applyCodeToForm(found);
            }}
            className="input-field text-xs py-2 bg-white"
          >
            <option value="">+ Create New 2.5D AR QR Code</option>
            {savedCodes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.id})
              </option>
            ))}
          </select>
        </div>

        {editingId && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={resetForNew}
              className="btn-secondary text-xs px-3 py-2 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              New QR Code
            </button>
            <button
              type="button"
              onClick={handleDeleteEditingCode}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 flex items-center gap-1"
              title="Delete Selected QR Experience"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher: 2.5D Video Hologram vs Wall Billboard vs Direct 3D Model Add */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setAssetMode('video');
            if (orientationMode === 'wall-billboard') {
              setOrientationMode('auto');
              setChromaKey(true);
              setDepth25D(0.78);
            }
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
            assetMode === 'video' && orientationMode !== 'wall-billboard'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-white text-dark-700 border-dark-200 hover:border-emerald-300'
          }`}
        >
          <Video className="w-4 h-4" />
          2.5D Video Hologram
        </button>
        <button
          type="button"
          data-testid="tab-wall-billboard"
          onClick={() => {
            setAssetMode('video');
            setOrientationMode('wall-billboard');
            setChromaKey(false);
            setCleanCornerLogo(false);
            setDepth25D(0);
            if (!editingId && title === '2.5D Hologram Video AR') {
              setTitle('Wall Video Billboard AR');
            }
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
            assetMode === 'video' && orientationMode === 'wall-billboard'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-white text-dark-700 border-dark-200 hover:border-emerald-300'
          }`}
        >
          <Layers className="w-4 h-4" />
          Wall Billboard (Diwar Par)
        </button>
        <button
          type="button"
          onClick={() => setAssetMode('model')}
          data-testid="tab-add-3d-model"
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
            assetMode === 'model'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-white text-dark-700 border-dark-200 hover:border-emerald-300'
          }`}
        >
          <Box className="w-4 h-4" />
          Add / Attach 3D Model (.GLB)
        </button>
      </div>

      <input
        ref={modelFileInputRef}
        type="file"
        accept=".glb,.gltf,.usdz"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadNewModel(f);
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 space-y-5">
          <div className="card p-6 space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Video Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            {assetMode === 'model' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                    Upload New 3D Model (.GLB, .GLTF, .USDZ)
                  </label>
                  <button
                    type="button"
                    onClick={() => modelFileInputRef.current?.click()}
                    disabled={isUploadingModel}
                    data-testid="upload-new-3d-model-btn"
                    className="w-full border-2 border-dashed border-dark-200 hover:border-emerald-400 rounded-2xl p-5 text-center bg-dark-50/50 cursor-pointer transition-colors"
                  >
                    <Upload className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
                    <div className="text-xs font-bold text-dark-800">
                      {isUploadingModel
                        ? `Uploading 3D Model to Cloud... ${uploadPct ?? 0}%`
                        : 'Click to Upload New 3D Model (.GLB / .USDZ — up to 250 MB)'}
                    </div>
                    <div className="text-[11px] text-dark-400 mt-1">
                      Saved directly to your 3D Library &amp; ready to publish as a Floor-Grounded AR QR Code
                    </div>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                    Or Select Existing 3D Model ({modelsList.length})
                  </label>
                  <select
                    value={selectedModelId}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    className="input-field text-xs py-2 bg-white"
                  >
                    {modelsList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
            /* Real Video Upload Dropzone */
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Upload Green-Screen / Studio Video (.MP4, .MOV, .WebM)
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) {
                    setSelectedFile(f);
                    setVideoUrl(URL.createObjectURL(f));
                  }
                }}
                className="border-2 border-dashed border-dark-200 hover:border-emerald-400 rounded-2xl p-5 text-center bg-dark-50/50 cursor-pointer transition-colors"
              >
                {selectedFile ? (
                  <Check className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
                ) : (
                  <Upload className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
                )}
                <p className="text-sm font-semibold text-dark-800">
                  {selectedFile
                    ? `Selected: ${selectedFile.name} (Click to change)`
                    : 'Click or drag & drop your video here'}
                </p>
                <p className="text-[11px] text-dark-400 mt-1">
                  Auto-detects green screen, strips corner logos &amp; stores permanently on Vercel Blob
                </p>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-dark-500 font-medium">Quick Test Clips:</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setVideoUrl('/uploads/user-video-portrait.mp4');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    !selectedFile && videoUrl === '/uploads/user-video-portrait.mp4'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-dark-50 border-dark-200 text-dark-600'
                  }`}
                >
                  Rahul Green-Screen Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setVideoUrl('/uploads/chunav-2027-speaker.mp4');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    !selectedFile && videoUrl === '/uploads/chunav-2027-speaker.mp4'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-dark-50 border-dark-200 text-dark-600'
                  }`}
                >
                  Chunav 2027 Speaker
                </button>
              </div>
            </div>
            )}

            {/* Shape Orientation & Floor Touch Grounding */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-dark-800">Floor Touch &amp; Natural Orientation</span>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Tight Grounding (Y=0)
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {(
                  [
                    { id: 'auto', label: 'Auto Shape' },
                    { id: 'vertical', label: 'Vertical Stand' },
                    { id: 'horizontal-stand', label: 'Horizontal' },
                    { id: 'horizontal-flat', label: 'Flat on Floor' },
                    { id: 'wall-billboard', label: 'Wall Billboard' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOrientationMode(opt.id)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      orientationMode === opt.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-dark-700 border-dark-200 hover:border-emerald-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-dark-700 mb-1">
                  <span>Floor Touch Calibration</span>
                  <span className="text-emerald-700">{floorOffset >= 0 ? '+' : ''}{Math.round(floorOffset * 100)} cm</span>
                </div>
                <input
                  type="range"
                  min="-0.15"
                  max="0.15"
                  step="0.01"
                  value={floorOffset}
                  onChange={(e) => setFloorOffset(parseFloat(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </div>
            </div>

            <div className="space-y-3">
              {/* Sliders: Depth, Green Strength, Edge Smoothness, Default Size */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-dark-900 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-emerald-600" />
                      2.5D Volumetric Depth Extrusion
                    </span>
                    <span className="font-mono text-xs font-bold text-emerald-700">
                      {Math.round(depth25D * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.05}
                    value={depth25D}
                    onChange={(e) => setDepth25D(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex justify-between text-[11px] text-dark-700 mb-1">
                      <span>Green Key:</span>
                      <span className="font-mono">{Math.round(tolerance * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.78}
                      step={0.02}
                      value={tolerance}
                      onChange={(e) => setTolerance(parseFloat(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-dark-700 mb-1">
                      <span>Admin Fixed Height:</span>
                      <span className="font-mono font-bold text-emerald-700">{heightCm} cm</span>
                    </div>
                    <input
                      type="range"
                      min={80}
                      max={240}
                      step={5}
                      value={heightCm}
                      onChange={(e) => setHeightCm(parseInt(e.target.value, 10))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                    <div className="flex gap-1 mt-1">
                      {[160, 170, 185].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHeightCm(h)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            heightCm === h
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-dark-600 border-dark-200'
                          }`}
                        >
                          {h}cm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-dark-900 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-indigo-600" />
                    Auto-Open Live Camera on QR Scan
                  </div>
                  <div className="text-[11px] text-dark-500">QR scan karte hi direct rear camera khulkar live AR dikhega</div>
                </div>
                <input
                  type="checkbox"
                  checked={autoOpenCamera}
                  onChange={(e) => setAutoOpenCamera(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-dark-900">Photo Click &amp; Video Recording Buttons (iPhone/Android)</div>
                  <div className="text-[11px] text-dark-500">Users can click photos &amp; record AR videos directly on phone</div>
                </div>
                <input
                  type="checkbox"
                  checked={enablePhotoCapture && enableVideoRecord}
                  onChange={(e) => {
                    setEnablePhotoCapture(e.target.checked);
                    setEnableVideoRecord(e.target.checked);
                  }}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-dark-900">Auto AI Green-Screen / Backdrop Removal</div>
                  <div className="text-[11px] text-dark-500">Auto-calibrates perimeter color + despill + cast floor shadow</div>
                </div>
                <input
                  type="checkbox"
                  checked={chromaKey}
                  onChange={(e) => setChromaKey(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-dark-900 flex items-center gap-1.5">
                    <Eraser className="w-3.5 h-3.5 text-emerald-600" />
                    Remove Corner Watermark / Logo
                  </div>
                  <div className="text-[11px] text-dark-500">Automatically strips corner badges (Gemini / CapCut / Studio)</div>
                </div>
                <input
                  type="checkbox"
                  checked={cleanCornerLogo}
                  onChange={(e) => setCleanCornerLogo(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-dark-900">Auto-Play &amp; Loop in AR</div>
                  <div className="text-[11px] text-dark-500">Plays continuously on iPhone &amp; Android</div>
                </div>
                <input
                  type="checkbox"
                  checked={autoPlay && loop}
                  onChange={(e) => {
                    setAutoPlay(e.target.checked);
                    setLoop(e.target.checked);
                  }}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={() => handleSaveOrPublish(false)}
                disabled={isSubmitting}
                data-testid="save-publish-ar-video"
                className="btn-primary flex-1 py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-emerald-600 to-emerald-700"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    {uploadPct !== null ? `Uploading High-Quality Asset (${uploadPct}%)...` : 'Saving to Cloud...'}
                  </>
                ) : editingId ? (
                  <>
                    <Save className="w-4 h-4" />
                    Save Settings to QR Code
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Remove BG &amp; Publish 2.5D AR QR Code
                  </>
                )}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={() => handleSaveOrPublish(true)}
                  disabled={isSubmitting}
                  className="btn-secondary px-4 py-3.5 text-xs font-semibold shrink-0"
                >
                  Save as New QR
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Live 2.5D WebGL Preview + Scannable QR */}
        <div className="lg:col-span-6 space-y-6">
          <div className="card p-5 text-center space-y-4">
            <div>
              <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
                <Eye className="w-4 h-4 text-emerald-600" />
                Live 2.5D Volumetric AR Preview
              </h3>
              <p className="text-[11px] text-dark-400">
                Drag 360° to inspect 2.5D depth • Test Photo Click &amp; Video Record right here
              </p>
            </div>

            {assetMode === 'model' ? (
              <div className="h-[460px] rounded-2xl overflow-hidden border border-dark-200 bg-slate-100">
                <ModelViewer
                  src={modelsList.find((m) => m.id === selectedModelId)?.fileUrl || '/uploads/gold-gem.glb'}
                  iosSrc={modelsList.find((m) => m.id === selectedModelId)?.usdzUrl || undefined}
                  alt={title}
                  arPlacement="floor"
                  autoRotate={true}
                  shadowIntensity={1.25}
                  className="w-full h-full"
                />
              </div>
            ) : (
            <ChromaVideoAR
              key={videoUrl}
              videoSrc={videoUrl}
              chromaEnabled={chromaKey}
              initialDepth25D={depth25D}
              initialCleanCornerLogo={cleanCornerLogo}
              initialTolerance={tolerance}
              initialSmoothness={smoothness}
              initialScale={scale}
              initialHeightCm={heightCm}
              initialOrientationMode={orientationMode}
              initialFloorOffset={floorOffset}
              enablePhotoCapture={enablePhotoCapture}
              enableVideoRecord={enableVideoRecord}
              autoOpenCamera={false}
              autoPlay={autoPlay}
              loop={loop}
              embeddedPreview={true}
              brandColor="#10b981"
            />
            )}

            {createdCode && (
              <div className="pt-4 border-t border-dark-100 space-y-3">
                <ARCodePreview
                  url={createdCode.arExperienceUrl}
                  title={createdCode.title}
                  brandColor="#10b981"
                  size={190}
                  showDownload={true}
                />
                <a
                  href={createdCode.arExperienceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary w-full py-2.5 text-xs justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Direct Camera AR on Phone
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
