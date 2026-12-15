'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  Cuboid as Cube3d,
  Video,
  Type,
  Image,
  DoorOpen,
  Database,
  Upload,
  Palette,
  Check,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

const arTypes = [
  {
    id: '3d_model',
    name: '3D Model',
    desc: 'Upload GLB, USDZ or GLTF for real-world 3D object placement.',
    icon: Cube3d,
    color: 'from-blue-500 to-blue-600',
  },
  {
    id: 'ar_text',
    name: '3D Floating Text',
    desc: 'Render glowing 3D text and typography hovering in physical space.',
    icon: Type,
    color: 'from-purple-500 to-purple-600',
  },
  {
    id: 'ar_video',
    name: 'AR Video Player',
    desc: 'Display transparent or bordered video player billboard in space.',
    icon: Video,
    color: 'from-emerald-500 to-emerald-600',
  },
  {
    id: 'ar_photo',
    name: 'Spatial Photo',
    desc: 'Project artwork or high-resolution photography with real frame.',
    icon: Image,
    color: 'from-pink-500 to-pink-600',
  },
  {
    id: 'ar_portal',
    name: '360° AR Portal',
    desc: 'Walk-through virtual portal leading into an immersive panoramic scene.',
    icon: DoorOpen,
    color: 'from-amber-500 to-amber-600',
  },
  {
    id: 'ar_data',
    name: 'Live Dynamic Data',
    desc: 'Stream changing values, sensors or counters via API to this code.',
    icon: Database,
    color: 'from-teal-500 to-teal-600',
  },
];

export default function CreateARCodePage() {
  const [step, setStep] = useState(1);
  const [selectedType, setSelectedType] = useState('3d_model');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brandColor, setBrandColor] = useState('#3b82f6');
  const [ctaText, setCtaText] = useState('Explore More');
  const [ctaUrl, setCtaUrl] = useState('https://example.com');
  const [autoRotate, setAutoRotate] = useState(true);
  const [uploadedFile, setUploadedFile] = useState<{ url: string; name: string; modelId?: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error('Upload failed');
      const data = await res.json();

      let modelId: string | undefined;
      if (selectedType === '3d_model') {
        const mRes = await fetch('/api/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: file.name,
            fileUrl: data.url,
            fileType: data.fileType,
            fileSize: data.fileSize,
          }),
        });
        if (mRes.ok) {
          const m = await mRes.json();
          modelId = m.id;
        }
      }

      setUploadedFile({ url: data.url, name: file.name, modelId });
      toast.success(`${file.name} uploaded!`);
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      toast.error('Please enter a title for your AR Code');
      return;
    }

    setIsSubmitting(true);
    try {
      const settings: Record<string, any> = {
        autoRotate,
        shadowIntensity: 1.2,
        exposure: 1.1,
      };
      if (uploadedFile && selectedType === 'ar_video') settings.videoUrl = uploadedFile.url;
      if (uploadedFile && selectedType === 'ar_photo') settings.photoUrl = uploadedFile.url;

      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          type: selectedType,
          modelId: uploadedFile?.modelId,
          brandColor,
          ctaText,
          ctaUrl,
          settings,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Creation failed');
      }

      const data = await res.json();
      setCreatedCode(data);
      setStep(4);
      toast.success('AR Code published!');
    } catch (err: any) {
      toast.error(err.message || 'Creation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-fade-in pb-12">
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.usdz,.mp4,.webm,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
        }}
      />

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
          Create AR QR Code
        </h1>
        <p className="text-sm text-dark-500">
          Scaffold and publish an augmented reality experience in 4 simple steps.
        </p>
      </div>

      {/* Steps Progress */}
      <div className="flex items-center justify-between border-b border-dark-100 pb-4">
        {[
          { num: 1, label: 'Experience Type' },
          { num: 2, label: 'Content Details' },
          { num: 3, label: 'Brand & 3D Settings' },
          { num: 4, label: 'Download AR Code' },
        ].map((s) => (
          <div key={s.num} className="flex items-center gap-2">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                step >= s.num ? 'bg-primary-600 text-white' : 'bg-dark-100 text-dark-400'
              }`}
            >
              {step > s.num ? <Check className="w-3.5 h-3.5" /> : s.num}
            </div>
            <span
              className={`text-xs font-medium hidden sm:inline ${
                step === s.num ? 'text-dark-900 font-semibold' : 'text-dark-400'
              }`}
            >
              {s.label}
            </span>
          </div>
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-6 animate-slide-up">
          <h2 className="text-lg font-bold text-dark-900">Choose Your AR Content Format</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {arTypes.map((type) => {
              const active = selectedType === type.id;
              return (
                <div
                  key={type.id}
                  onClick={() => setSelectedType(type.id)}
                  className={`card p-5 cursor-pointer transition-all ${
                    active ? 'ring-2 ring-primary-500 border-primary-500 shadow-md' : 'hover:border-dark-300'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl bg-gradient-to-br ${type.color} flex items-center justify-center text-white mb-3 shadow-md`}
                  >
                    <type.icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-semibold text-dark-900 text-base mb-1">{type.name}</h3>
                  <p className="text-xs text-dark-500 leading-relaxed">{type.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-4">
            <button onClick={() => setStep(2)} className="btn-primary text-sm px-6 py-3 gap-2">
              Next: Content Details
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6 animate-slide-up">
          <h2 className="text-lg font-bold text-dark-900">Configure Experience Information</h2>

          <div className="card p-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-dark-700 mb-1.5">AR Code Title *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Ergonomic Office Chair 3D"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-dark-700 mb-1.5">Description (Optional)</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Describe your augmented reality model for users scanning the code..."
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-dark-700 mb-1.5">
                Upload Asset (GLB, USDZ, MP4, JPG, PNG)
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFileUpload(f);
                }}
                className="border-2 border-dashed border-dark-200 hover:border-primary-400 rounded-2xl p-8 text-center bg-dark-50/50 cursor-pointer transition-colors"
              >
                {uploading ? (
                  <RefreshCw className="w-8 h-8 text-primary-500 mx-auto mb-2 animate-spin" />
                ) : uploadedFile ? (
                  <Check className="w-8 h-8 text-accent-600 mx-auto mb-2" />
                ) : (
                  <Upload className="w-8 h-8 text-dark-400 mx-auto mb-2" />
                )}
                <p className="text-sm font-medium text-dark-700">
                  {uploading
                    ? 'Uploading file...'
                    : uploadedFile
                    ? `Uploaded: ${uploadedFile.name}`
                    : 'Drag & drop 3D/Video/Image file or click to browse'}
                </p>
                <p className="text-xs text-dark-400 mt-1">
                  Supports .GLB, .USDZ, .GLTF, .MP4, .PNG, .JPG up to 50MB.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4">
            <button onClick={() => setStep(1)} className="btn-secondary text-sm px-6 py-3">
              Back
            </button>
            <button
              onClick={() => {
                if (!title.trim()) {
                  toast.error('Title is required');
                  return;
                }
                setStep(3);
              }}
              className="btn-primary text-sm px-6 py-3 gap-2"
            >
              Next: Branding & Viewer
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-6 animate-slide-up">
          <h2 className="text-lg font-bold text-dark-900">Brand Identity & AR Viewer Settings</h2>

          <div className="grid sm:grid-cols-2 gap-6">
            <div className="card p-6 space-y-4">
              <h3 className="font-semibold text-dark-900 text-sm flex items-center gap-2">
                <Palette className="w-4 h-4 text-primary-600" />
                Brand Customization
              </h3>

              <div>
                <label className="block text-xs font-medium text-dark-700 mb-1">Brand Theme Color</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="w-10 h-10 rounded-lg cursor-pointer border border-dark-200"
                  />
                  <span className="text-xs font-mono text-dark-600 uppercase">{brandColor}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-dark-700 mb-1">Action Button (CTA Text)</label>
                <input
                  type="text"
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  placeholder="e.g. View Store, Buy Now"
                  className="input-field text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-dark-700 mb-1">Action Link URL</label>
                <input
                  type="url"
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  placeholder="https://..."
                  className="input-field text-sm"
                />
              </div>
            </div>

            <div className="card p-6 space-y-4">
              <h3 className="font-semibold text-dark-900 text-sm">3D Display Options</h3>

              <label className="flex items-center justify-between p-3 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-dark-900">Auto-Rotate 3D Preview</div>
                  <div className="text-[11px] text-dark-400">Turntable rotation on load</div>
                </div>
                <input
                  type="checkbox"
                  checked={autoRotate}
                  onChange={(e) => setAutoRotate(e.target.checked)}
                  className="w-4 h-4 accent-primary-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-dark-50 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-dark-900">High Realism Shadows</div>
                  <div className="text-[11px] text-dark-400">Ground plane contact shadows</div>
                </div>
                <input type="checkbox" defaultChecked className="w-4 h-4 accent-primary-600" />
              </label>
            </div>
          </div>

          <div className="flex justify-between pt-4">
            <button onClick={() => setStep(2)} className="btn-secondary text-sm px-6 py-3">
              Back
            </button>
            <button
              onClick={handleCreate}
              disabled={isSubmitting}
              className="btn-primary text-sm px-7 py-3 gap-2"
            >
              {isSubmitting ? 'Generating AR Code...' : 'Publish & Generate AR Code'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {step === 4 && createdCode && (
        <div className="space-y-6 animate-slide-up text-center max-w-md mx-auto">
          <div className="w-12 h-12 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center mx-auto">
            <Check className="w-6 h-6" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-dark-900">Your AR Code is Live!</h2>
            <p className="text-xs text-dark-500 mt-1">
              Print this code on products, posters, or scan with your phone right now.
            </p>
          </div>

          <ARCodePreview
            url={createdCode.arExperienceUrl || `${typeof window !== 'undefined' ? window.location.origin : ''}/ar/${createdCode.id}`}
            title={createdCode.title}
            brandColor={createdCode.brandColor}
            size={220}
            showDownload={true}
          />

          <div className="flex justify-center gap-3 pt-4">
            <Link href="/dashboard/codes" className="btn-secondary text-xs px-5 py-2.5">
              View in My AR Codes
            </Link>
            <button
              onClick={() => {
                setStep(1);
                setTitle('');
                setDescription('');
                setUploadedFile(null);
                setCreatedCode(null);
              }}
              className="btn-primary text-xs px-5 py-2.5"
            >
              Create Another Code
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
