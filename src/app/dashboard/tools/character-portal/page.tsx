'use client';

import { useEffect, useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles,
  PlusCircle,
  Play,
  FolderOpen,
  Scan,
  Upload,
  Download,
  Copy,
  Trash2,
  Eye,
  CheckCircle2,
  BarChart3,
  Cpu,
  QrCode,
  Volume2,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PortalARExperience from '@/components/portal/PortalARExperience';
import {
  DEFAULT_PORTAL_CONFIG,
  TRACKING_PROVIDERS_INFO,
  type PortalConfig,
  type PortalExperienceDTO,
  type TrackingProviderId,
} from '@/lib/portal-types';
import { compileMindTargetFromImageUrl } from '@/lib/portal/tracking-engine';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Failed to read file'));
    r.readAsDataURL(file);
  });
}

function CharacterPortalStudioContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'list' ? 'list' : 'create';

  const [tab, setTab] = useState<'create' | 'list' | 'analytics'>(initialTab);
  const [experiences, setExperiences] = useState<PortalExperienceDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [compilingPct, setCompilingPct] = useState<number | null>(null);
  const [reconstructingAi, setReconstructingAi] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);

  // 12-Step Form State
  const [title, setTitle] = useState('Bolta Poster — My 3D Character');
  const [description, setDescription] = useState('Scan the printed poster to watch the character walk out and speak.');
  const [posterImageUrl, setPosterImageUrl] = useState('/api/portal-experiences/demo-poster');
  const [posterWidthCm, setPosterWidthCm] = useState(42);
  const [posterHeightCm, setPosterHeightCm] = useState(59.4);
  const [trackingTargetUrl, setTrackingTargetUrl] = useState<string | null>(null);
  const [trackingProvider, setTrackingProvider] = useState<TrackingProviderId>('hybrid_webxr_mindar');
  const [characterMode, setCharacterMode] = useState<'3d_avatar' | 'photo_rig' | 'video_avatar' | 'ai_avatar'>('3d_avatar');
  const [characterModelUrl, setCharacterModelUrl] = useState('builtin://humanoid-presenter');
  const [characterVideoUrl, setCharacterVideoUrl] = useState('');
  const [videoChromaKey, setVideoChromaKey] = useState(true);
  const [characterHeightM, setCharacterHeightM] = useState(1.72);
  const [characterScale, setCharacterScale] = useState(1.0);
  const [portalEffect, setPortalEffect] = useState('invisible');
  const [emergenceAnimation, setEmergenceAnimation] = useState('walk_out_greet');
  const [audioUrl, setAudioUrl] = useState('');
  const [ttsText, setTtsText] = useState('Namaste! Welcome to Zuit Ar Studio Bolta Poster 3D.');
  const [ttsLang, setTtsLang] = useState('hi-IN');
  const [audioVolume, setAudioVolume] = useState(1.0);
  const [cfg, setCfg] = useState<PortalConfig>({ ...DEFAULT_PORTAL_CONFIG });
  const [posterLabel, setPosterLabel] = useState('Default Printable Target');
  const [characterLabel, setCharacterLabel] = useState('Built-in Rigged Humanoid');
  const [audioLabel, setAudioLabel] = useState('Browser TTS Voice');
  const [publishedRecord, setPublishedRecord] = useState<PortalExperienceDTO | null>(null);

  const loadExperiences = async () => {
    setLoadingList(true);
    try {
      const res = await fetch('/api/portal-experiences');
      if (res.ok) {
        const json = await res.json();
        setExperiences(json.data || []);
      }
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadExperiences();
  }, []);

  const handleUploadAsset = async (
    file: File,
    onDone: (url: string) => void
  ) => {
    try {
      const { uploadAssetFile } = await import('@/lib/client-upload');
      const uploaded = await uploadAssetFile(file, 'portal-assets');
      onDone(uploaded.url);
    } catch {
      const dataUrl = await fileToDataUrl(file);
      onDone(dataUrl);
    }
  };

  const handleCompileTarget = async () => {
    try {
      setCompilingPct(1);
      const res = await compileMindTargetFromImageUrl(posterImageUrl, (p) => setCompilingPct(p));
      setTrackingTargetUrl(res.mindTargetDataUrl);
      setCompilingPct(null);
      toast.success(`Compiled .mind tracking target (${Math.round(res.byteLength / 1024)} KB)`);
    } catch (err: any) {
      setCompilingPct(null);
      toast.error(err?.message || 'MindAR target compilation failed');
    }
  };

  const handleAiAvatarUpload = async (file: File) => {
    setReconstructingAi(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'mesh');
      fd.append('title', `${title} AI Avatar`);
      const res = await fetch('/api/reconstruct', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI Avatar 3D reconstruction failed');
      setCharacterModelUrl(data.glbUrl);
      toast.success(`AI 3D Avatar generated via ${data.engine || data.device}!`);
    } catch (err: any) {
      toast.error(err?.message || 'AI generation failed');
    } finally {
      setReconstructingAi(false);
    }
  };

  const saveOrPublish = async (targetStatus: 'draft' | 'published') => {
    setSaving(true);
    try {
      const payload = {
        title,
        description,
        status: targetStatus,
        posterImageUrl,
        posterWidthCm,
        posterHeightCm,
        trackingTargetUrl,
        trackingProvider,
        characterMode,
        characterModelUrl,
        characterVideoUrl: characterVideoUrl || null,
        videoChromaKey,
        characterHeightM,
        characterScale,
        audioUrl: audioUrl || null,
        ttsText,
        ttsLang,
        audioVolume,
        portalEffect,
        emergenceAnimation,
        portalConfig: cfg,
      };

      const res = await fetch(
        editingId ? `/api/portal-experiences/${editingId}` : '/api/portal-experiences',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Save failed');

      setPublishedRecord(json.data);
      setEditingId(json.data.id);
      toast.success(
        targetStatus === 'published'
          ? 'Experience published! Permanent QR Code is ready.'
          : 'Saved draft without changing QR code.'
      );
      loadExperiences();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save experience');
    } finally {
      setSaving(false);
    }
  };

  const loadForEdit = (exp: PortalExperienceDTO) => {
    setEditingId(exp.id);
    setTitle(exp.title);
    setDescription(exp.description || '');
    setPosterImageUrl(exp.posterImageUrl);
    setPosterWidthCm(exp.posterWidthCm);
    setPosterHeightCm(exp.posterHeightCm);
    setTrackingTargetUrl(exp.trackingTargetUrl);
    setTrackingProvider((exp.trackingProvider as TrackingProviderId) || 'hybrid_webxr_mindar');
    setCharacterMode((exp.characterMode as '3d_avatar' | 'photo_rig' | 'video_avatar' | 'ai_avatar') || '3d_avatar');
    setCharacterModelUrl(exp.characterModelUrl || 'builtin://humanoid-presenter');
    setCharacterVideoUrl(exp.characterVideoUrl || '');
    setVideoChromaKey(exp.videoChromaKey);
    setCharacterHeightM(exp.characterHeightM);
    setCharacterScale(exp.characterScale);
    setPortalEffect(exp.portalEffect);
    setEmergenceAnimation(exp.emergenceAnimation);
    setAudioUrl(exp.audioUrl || '');
    setTtsText(exp.ttsText || '');
    setTtsLang(exp.ttsLang || 'hi-IN');
    setAudioVolume(exp.audioVolume);
    try {
      if (exp.portalConfig) setCfg({ ...DEFAULT_PORTAL_CONFIG, ...JSON.parse(exp.portalConfig) });
    } catch {}
    setPublishedRecord(exp);
    setTab('create');
    toast.success(`Editing "${exp.title}" (QR code stays permanent)`);
  };

  const previewDto: PortalExperienceDTO = useMemo(
    () => ({
      id: editingId || 'preview',
      slug: publishedRecord?.slug || 'preview',
      title,
      description,
      status: 'draft',
      posterImageUrl,
      posterWidthCm,
      posterHeightCm,
      trackingTargetUrl,
      trackingProvider,
      characterMode,
      characterModelUrl,
      characterVideoUrl: characterVideoUrl || null,
      videoChromaKey,
      characterHeightM,
      characterScale,
      audioUrl: audioUrl || null,
      ttsText,
      ttsLang,
      audioVolume,
      visemeTimeline: null,
      portalEffect,
      emergenceAnimation,
      portalConfig: JSON.stringify(cfg),
      arCodeId: null,
      publicUrl: publishedRecord?.publicUrl || null,
      qrCodePngUrl: publishedRecord?.qrCodePngUrl || null,
      qrCodeSvg: publishedRecord?.qrCodeSvg || null,
      scanCount: 0,
      launchCount: 0,
      detectionCount: 0,
      completionCount: 0,
      speechCompletionCount: 0,
      avgDurationSec: 0,
      createdAt: '',
      updatedAt: '',
    }),
    [
      editingId,
      publishedRecord?.slug,
      publishedRecord?.publicUrl,
      publishedRecord?.qrCodePngUrl,
      publishedRecord?.qrCodeSvg,
      title,
      description,
      posterImageUrl,
      posterWidthCm,
      posterHeightCm,
      trackingTargetUrl,
      trackingProvider,
      characterMode,
      characterModelUrl,
      characterVideoUrl,
      videoChromaKey,
      characterHeightM,
      characterScale,
      audioUrl,
      ttsText,
      ttsLang,
      audioVolume,
      portalEffect,
      emergenceAnimation,
      cfg,
    ]
  );

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AR Character Portal — Bolta Poster 3D</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Bolta Poster 3D Studio
          </h1>
          <p className="text-sm text-dark-500">
            Bring physical wall posters to life with depth-masked 3D character emergence, lip-sync & hybrid tracking.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/portal/bolta-poster-demo"
            target="_blank"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            Live Demo
          </Link>
          <Link
            href="/portal/bolta-poster-demo?mode=scan"
            target="_blank"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Scan className="w-3.5 h-3.5" />
            Scan Poster
          </Link>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 border-b border-dark-200 pb-3">
        {[
          { id: 'create', label: editingId ? 'Edit Experience (12 Steps)' : 'Create Experience (12 Steps)', icon: PlusCircle },
          { id: 'list', label: `My Experiences (${experiences.length})`, icon: FolderOpen },
          { id: 'analytics', label: 'Campaign Analytics', icon: BarChart3 },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as 'create' | 'list' | 'analytics')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              tab === item.id
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-dark-600 border border-dark-200 hover:bg-dark-50'
            }`}
          >
            <item.icon className="w-3.5 h-3.5" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {/* Steps 1-3: Name & Physical Poster */}
            <div className="card p-5 space-y-4">
              <h3 className="font-bold text-sm text-dark-900">Steps 1–4: Poster & MindAR Target</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">1. Experience Name</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">Tracking Provider</label>
                  <select
                    value={trackingProvider}
                    onChange={(e) => setTrackingProvider(e.target.value as TrackingProviderId)}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm bg-white"
                  >
                    {Object.entries(TRACKING_PROVIDERS_INFO).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.name} ({v.cost})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">2. Poster Image</label>
                  <label className="px-3 py-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 text-xs font-semibold text-indigo-700 cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Poster
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setPosterLabel(f.name);
                          handleUploadAsset(f, (url) => setPosterImageUrl(url));
                        }
                      }}
                    />
                  </label>
                  <div className="text-[11px] text-dark-500 mt-1 truncate">Target: {posterLabel}</div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">3. Width (cm)</label>
                  <input
                    type="number"
                    value={posterWidthCm}
                    onChange={(e) => setPosterWidthCm(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    value={posterHeightCm}
                    onChange={(e) => setPosterHeightCm(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-dark-100">
                <button
                  onClick={handleCompileTarget}
                  disabled={compilingPct !== null}
                  className="px-4 py-2 rounded-xl bg-dark-900 hover:bg-dark-800 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  {compilingPct !== null
                    ? `Compiling .mind Target (${compilingPct}%)...`
                    : trackingTargetUrl
                    ? 'Recompile .mind Target'
                    : '4. Compile MindAR .mind Target'}
                </button>
                {trackingTargetUrl && (
                  <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> .mind Target Ready
                  </span>
                )}
              </div>
            </div>

            {/* Steps 5-7: Character Mode, Assets & Portal Effect */}
            <div className="card p-5 space-y-4">
              <h3 className="font-bold text-sm text-dark-900">Steps 5–7: Character Input Mode & Portal Effect</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  { id: '3d_avatar', title: 'Mode A: 3D Avatar', sub: 'GLB / GLTF Rigged + Morphs' },
                  { id: 'photo_rig', title: 'Mode B1: Photo Walker', sub: 'Green Photo -> Walking 3D' },
                  { id: 'video_avatar', title: 'Mode B2: Video Avatar', sub: '2.5D Green-Screen Video' },
                  { id: 'ai_avatar', title: 'Mode C: AI Avatar', sub: 'Photo-to-3D GLB Mesh' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setCharacterMode(m.id as '3d_avatar' | 'photo_rig' | 'video_avatar' | 'ai_avatar')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      characterMode === m.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                        : 'border-dark-200 hover:bg-dark-50'
                    }`}
                  >
                    <div className="text-xs font-bold">{m.title}</div>
                    <div className="text-[11px] text-dark-500 mt-0.5">{m.sub}</div>
                  </button>
                ))}
              </div>

              {characterMode === 'photo_rig' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="px-3 py-2 rounded-xl border border-cyan-300 bg-cyan-50 text-cyan-900 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      6. Upload Full-Body Photo (Green Screen / PNG)
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setCharacterLabel(f.name);
                            handleUploadAsset(f, (url) => setCharacterModelUrl(url));
                          }
                        }}
                      />
                    </label>
                    <span className="text-[11px] text-dark-500">Selected: {characterLabel}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      6b. Stage-1 Green-Screen Climb Video (Optional AI Climb-Out MP4)
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            handleUploadAsset(f, (url) => setCfg((prev) => ({ ...prev, climbVideoUrl: url })));
                          }
                        }}
                      />
                    </label>
                    <span className="text-[11px] text-amber-800/80">
                      For photorealistic railing-grip climb like AI reference videos, upload a green-screen climb MP4 (or use matching outfit photo in 6a).
                    </span>
                    {cfg.climbVideoUrl && (
                      <button
                        type="button"
                        onClick={() => setCfg((prev) => ({ ...prev, climbVideoUrl: undefined }))}
                        className="text-[11px] text-rose-600 hover:underline"
                      >
                        Clear Climb Video ({cfg.climbVideoUrl.split('/').pop()})
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-900 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      6c. Stage-2 AR Talking Video (Optional Green-Screen MP4 After Walk-Out)
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            handleUploadAsset(f, (url) => setCharacterVideoUrl(url));
                          }
                        }}
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={videoChromaKey}
                        onChange={(e) => setVideoChromaKey(e.target.checked)}
                      />
                      Chroma-Key Green Screen
                    </label>
                    {characterVideoUrl && (
                      <button
                        type="button"
                        onClick={() => setCharacterVideoUrl('')}
                        className="text-[11px] text-rose-600 hover:underline"
                      >
                        Clear Video ({characterVideoUrl.split('/').pop()})
                      </button>
                    )}
                  </div>
                </div>
              )}

              {characterMode === '3d_avatar' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="px-3 py-2 rounded-xl border border-dark-200 bg-dark-50 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      6. Upload Your .GLB / .GLTF
                      <input
                        type="file"
                        accept=".glb,.gltf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setCharacterLabel(f.name);
                            handleUploadAsset(f, (url) => setCharacterModelUrl(url));
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCharacterModelUrl('builtin://humanoid-presenter');
                        setCharacterLabel('Built-in Rigged Humanoid');
                      }}
                      className="text-xs text-indigo-600 font-semibold hover:underline"
                    >
                      Built-in Humanoid
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCharacterModelUrl(
                          'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/RobotExpressive/RobotExpressive.glb'
                        );
                        setCharacterLabel('Three.js Animated Robot (Morphed GLB)');
                      }}
                      className="text-xs text-emerald-700 font-semibold hover:underline"
                    >
                      Animated Rigged GLB Sample
                    </button>
                  </div>
                  <input
                    type="text"
                    value={characterModelUrl.startsWith('data:') ? `[Uploaded File: ${characterLabel}]` : characterModelUrl}
                    onChange={(e) => {
                      if (!e.target.value.startsWith('[Uploaded File:')) {
                        setCharacterModelUrl(e.target.value);
                        setCharacterLabel('Custom URL');
                      }
                    }}
                    placeholder="Or paste direct .GLB / .GLTF URL (https://...)"
                    className="w-full px-3 py-1.5 rounded-lg border border-dark-200 text-xs font-mono"
                  />
                </div>
              )}

              {characterMode === 'video_avatar' && (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="px-3 py-2 rounded-xl border border-dark-200 bg-dark-50 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    6. Upload Full Green-Screen Climb + Talk AR Video (MP4/WebM)
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setCharacterLabel(f.name);
                          handleUploadAsset(f, (url) => setCharacterVideoUrl(url));
                        }
                      }}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={videoChromaKey}
                      onChange={(e) => setVideoChromaKey(e.target.checked)}
                    />
                    Remove Green Screen (2.5D Chroma-Key)
                  </label>
                  {videoChromaKey && (
                    <label className="flex items-center gap-1.5 text-xs">
                      <span>Key Color:</span>
                      <input
                        type="color"
                        value={cfg.chromaColor}
                        onChange={(e) => setCfg({ ...cfg, chromaColor: e.target.value })}
                        className="w-6 h-6 rounded border border-dark-200 cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              )}

              {characterMode === 'ai_avatar' && (
                <div className="space-y-2">
                  <label className="px-3 py-2 rounded-xl border border-purple-300 bg-purple-50 text-purple-800 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    {reconstructingAi ? 'Generating Real 3D Avatar...' : '6. Upload Authorised Photo -> Real 3D GLB'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={reconstructingAi}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleAiAvatarUpload(f);
                      }}
                    />
                  </label>
                  <p className="text-[11px] text-dark-500">
                    Uses InstantMesh / TRELLIS / TripoSG Cloud 3D AI (and local CUDA fallback). Only upload photos you have rights & consent to use.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-dark-100">
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">7. Portal Effect (Default: Invisible)</label>
                  <select
                    value={portalEffect}
                    onChange={(e) => setPortalEffect(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm bg-white"
                  >
                    <option value="golden_billboard">Golden Lightning Emergence (Billboard AR)</option>
                    <option value="invisible">Realistic Invisible Portal</option>
                    <option value="glowing">Glowing Portal Ring</option>
                    <option value="tearing">Poster Tearing Effect</option>
                    <option value="digital">Digital Transformation Grid</option>
                    <option value="particles">Particle Emergence Vortex</option>
                    <option value="cinematic">Cinematic Spotlight</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">Emergence Animation</label>
                  <select
                    value={emergenceAnimation}
                    onChange={(e) => setEmergenceAnimation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm bg-white"
                  >
                    <option value="walk_out_greet">Step Out + Greet + Speak</option>
                    <option value="walk_out_stand">Walk Forward + Stand Tall</option>
                    <option value="emerge_wave">Emerge + Wave + Speak</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Steps 8-9: Voice Lip-Sync & Placement Controls */}
            <div className="card p-5 space-y-4">
              <h3 className="font-bold text-sm text-dark-900">Steps 8–9: Lip-Sync Audio & Scale / Placement Controls</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">8. Upload MP3/WAV Speech Audio</label>
                  <label className="px-3 py-2 rounded-xl border border-dark-200 bg-dark-50 text-xs font-semibold cursor-pointer flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5" />
                    {audioUrl ? 'Audio Attached (Replace)' : 'Upload MP3 / WAV'}
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setAudioLabel(f.name);
                          handleUploadAsset(f, (url) => setAudioUrl(url));
                        }
                      }}
                    />
                  </label>
                  {audioUrl && <div className="text-[11px] text-emerald-700 mt-1 truncate">Audio: {audioLabel}</div>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark-600 mb-1">TTS Language (Fallback / Script)</label>
                  <select
                    value={ttsLang}
                    onChange={(e) => setTtsLang(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm bg-white"
                  >
                    <option value="hi-IN">Hindi (hi-IN)</option>
                    <option value="en-IN">English India (en-IN)</option>
                    <option value="en-US">English US (en-US)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-dark-600 mb-1">Speech Script (TTS Lip-Sync)</label>
                <textarea
                  rows={2}
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-dark-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                  { label: `Height: ${characterHeightM}m`, val: characterHeightM, min: 0.8, max: 2.4, step: 0.05, set: setCharacterHeightM },
                  { label: `Walk Dist: ${cfg.walkingDistanceM}m`, val: cfg.walkingDistanceM, min: 0.3, max: 3.0, step: 0.05, set: (v: number) => setCfg({ ...cfg, walkingDistanceM: v }) },
                  { label: `Walk Dir: ${cfg.walkingDirectionDeg}°`, val: cfg.walkingDirectionDeg, min: -45, max: 45, step: 1, set: (v: number) => setCfg({ ...cfg, walkingDirectionDeg: v }) },
                  { label: `Entry: ${cfg.entryDurationSec}s`, val: cfg.entryDurationSec, min: 1.5, max: 8, step: 0.2, set: (v: number) => setCfg({ ...cfg, entryDurationSec: v }) },
                  { label: `Floor Y: ${cfg.manualFloorY}m`, val: cfg.manualFloorY, min: -1.6, max: 0.2, step: 0.05, set: (v: number) => setCfg({ ...cfg, manualFloorY: v }) },
                  { label: `Lighting: ${cfg.lightingIntensity}`, val: cfg.lightingIntensity, min: 0.4, max: 2.5, step: 0.05, set: (v: number) => setCfg({ ...cfg, lightingIntensity: v }) },
                  { label: `Shadow: ${cfg.shadowIntensity}`, val: cfg.shadowIntensity, min: 0, max: 1, step: 0.05, set: (v: number) => setCfg({ ...cfg, shadowIntensity: v }) },
                  { label: `Anim Speed: ${cfg.animationSpeed}x`, val: cfg.animationSpeed, min: 0.5, max: 2.0, step: 0.1, set: (v: number) => setCfg({ ...cfg, animationSpeed: v }) },
                ].map((s, i) => (
                  <div key={i}>
                    <div className="font-semibold text-dark-600 mb-1">{s.label}</div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={s.val}
                      onChange={(e) => s.set(parseFloat(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Steps 10-12: Preview, Publish & QR Code */}
          <div className="space-y-5">
            <div className="card p-5 space-y-3">
              <h3 className="font-bold text-sm text-dark-900">Steps 10–12: Test, Publish & QR</h3>
              <button
                onClick={() => setShowLivePreview((v) => !v)}
                className="w-full py-2.5 rounded-xl bg-dark-900 hover:bg-dark-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Eye className="w-4 h-4" />
                {showLivePreview ? 'Hide Live 3D Preview' : '10. Preview & Test Portal'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={saving}
                  onClick={() => saveOrPublish('draft')}
                  className="py-2.5 rounded-xl border border-dark-200 hover:bg-dark-50 text-xs font-semibold"
                >
                  Save Draft
                </button>
                <button
                  disabled={saving}
                  onClick={() => saveOrPublish('published')}
                  className="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Saving...' : '11. Publish Live'}
                </button>
              </div>
            </div>

            {publishedRecord && (
              <div className="card p-5 space-y-3 text-center">
                <div className="text-xs font-bold text-dark-900 flex items-center justify-center gap-1.5">
                  <QrCode className="w-4 h-4 text-indigo-600" />
                  12. Permanent Dynamic QR Code
                </div>
                {publishedRecord.qrCodePngUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={publishedRecord.qrCodePngUrl}
                    alt="Portal QR"
                    className="w-44 h-44 mx-auto rounded-xl border border-dark-100 p-2 bg-white"
                  />
                )}
                <div className="flex gap-2 justify-center">
                  {publishedRecord.qrCodePngUrl && (
                    <a
                      href={publishedRecord.qrCodePngUrl}
                      download={`${publishedRecord.slug}-qr.png`}
                      className="px-3 py-1.5 rounded-lg bg-dark-100 hover:bg-dark-200 text-xs font-semibold flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> PNG
                    </a>
                  )}
                  {publishedRecord.qrCodeSvg && (
                    <button
                      onClick={() => {
                        const blob = new Blob([publishedRecord.qrCodeSvg!], { type: 'image/svg+xml' });
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = `${publishedRecord.slug}-qr.svg`;
                        a.click();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-dark-100 hover:bg-dark-200 text-xs font-semibold flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> SVG
                    </button>
                  )}
                </div>
                <Link
                  href={`/portal/${publishedRecord.slug}`}
                  target="_blank"
                  className="block text-xs text-indigo-600 font-semibold hover:underline break-all"
                >
                  /portal/{publishedRecord.slug}
                </Link>
              </div>
            )}

            <div className="card p-4 text-xs space-y-2 bg-slate-50">
              <div className="font-bold text-dark-800">Printable Test Poster</div>
              <a
                href="/api/portal-experiences/demo-poster"
                download="bolta-poster-target.svg"
                className="inline-flex items-center gap-1.5 text-indigo-600 font-semibold hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Download Printable Target Poster (SVG)
              </a>
            </div>
          </div>

          {showLivePreview && (
            <div className="lg:col-span-3">
              <PortalARExperience experience={previewDto} initialMode="preview" />
            </div>
          )}
        </div>
      )}

      {tab === 'list' && (
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-dark-900">Published & Draft Portal Experiences</h3>
            <button onClick={loadExperiences} className="text-xs text-indigo-600 flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          {loadingList ? (
            <div className="py-10 text-center text-sm text-dark-400">Loading experiences...</div>
          ) : (
            <div className="divide-y divide-dark-100">
              {experiences.map((exp) => (
                <div key={exp.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-dark-900">{exp.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          exp.status === 'published'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {exp.status}
                      </span>
                    </div>
                    <div className="text-xs text-dark-500 mt-0.5">
                      {exp.characterMode} • {exp.portalEffect} portal • {exp.scanCount} scans • {exp.detectionCount} detections
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => loadForEdit(exp)}
                      className="px-3 py-1.5 rounded-lg bg-dark-100 hover:bg-dark-200 text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <Link
                      href={`/portal/${exp.slug}`}
                      target="_blank"
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold"
                    >
                      Open
                    </Link>
                    <button
                      onClick={async () => {
                        await fetch(`/api/portal-experiences/${exp.id}`, { method: 'POST' });
                        toast.success('Duplicated experience');
                        loadExperiences();
                      }}
                      className="p-1.5 rounded-lg hover:bg-dark-100 text-dark-600"
                      title="Duplicate"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    {exp.slug !== 'bolta-poster-demo' && (
                      <button
                        onClick={async () => {
                          await fetch(`/api/portal-experiences/${exp.id}`, { method: 'DELETE' });
                          toast.success('Deleted');
                          loadExperiences();
                        }}
                        className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {experiences.map((exp) => (
            <div key={exp.id} className="card p-5 space-y-2">
              <div className="font-bold text-sm text-dark-900">{exp.title}</div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-2">
                <div className="p-2 rounded-lg bg-slate-50">QR Scans: <b>{exp.scanCount}</b></div>
                <div className="p-2 rounded-lg bg-slate-50">Launches: <b>{exp.launchCount}</b></div>
                <div className="p-2 rounded-lg bg-slate-50">Detections: <b>{exp.detectionCount}</b></div>
                <div className="p-2 rounded-lg bg-slate-50">Emergences: <b>{exp.completionCount}</b></div>
                <div className="p-2 rounded-lg bg-slate-50">Speeches: <b>{exp.speechCompletionCount}</b></div>
                <div className="p-2 rounded-lg bg-slate-50">Avg Stay: <b>{exp.avgDurationSec}s</b></div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CharacterPortalStudioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-dark-500">Loading AR Character Portal Studio...</div>}>
      <CharacterPortalStudioContent />
    </Suspense>
  );
}
