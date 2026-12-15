'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Smile, Camera, Sparkles, Eye, Glasses, Crown, Star, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

const filters = [
  { id: 'sunglasses-neon', name: 'Cyber Neon Aviators', icon: Glasses, color: '#06b6d4' },
  { id: 'golden-crown', name: 'Royal Gold Crown', icon: Crown, color: '#f59e0b' },
  { id: 'sparkle-glam', name: 'Beauty Glam Sparkles', icon: Star, color: '#ec4899' },
  { id: 'masquerade', name: 'Venetian Masquerade', icon: Smile, color: '#8b5cf6' },
];

export default function ARFaceFilterStudioPage() {
  const [selectedFilter, setSelectedFilter] = useState(filters[0]);
  const [title, setTitle] = useState('Cyber Neon Glasses AR');
  const [cameraActive, setCameraActive] = useState(false);
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setCameraActive(true);
      }
    } catch {
      toast.error('Camera access denied or not available. Showing simulation mode.');
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handlePublish = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: `Interactive face-tracking filter: ${selectedFilter.name}`,
          type: 'ar_face_filter',
          brandColor: selectedFilter.color,
          ctaText: 'Try On Filter',
          ctaUrl: 'http://localhost:3000',
          settings: {
            filterId: selectedFilter.id,
            cameraMode: 'user',
          },
        }),
      });

      const data = await res.json();
      setCreatedCode(data);
      toast.success('Face Filter AR Code published!');
    } catch {
      toast.error('Failed to create code');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-pink-50 text-pink-700 text-xs font-semibold mb-2">
            <Smile className="w-3.5 h-3.5" />
            AR Face Filter Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Augmented Reality Face Filter Creator
          </h1>
          <p className="text-sm text-dark-500">
            Create branded face-tracking AR filters, virtual try-ons, and makeup effects for mobile browsers.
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
                Filter Name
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
                Select 3D Face Accessory / Effect
              </label>
              <div className="grid grid-cols-2 gap-3">
                {filters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setSelectedFilter(f);
                      setTitle(`${f.name} AR`);
                    }}
                    className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-all ${
                      selectedFilter.id === f.id
                        ? 'border-pink-500 bg-pink-50/50 shadow-sm'
                        : 'border-dark-100 hover:border-dark-200'
                    }`}
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white"
                      style={{ backgroundColor: f.color }}
                    >
                      <f.icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-dark-900">{f.name}</div>
                      <div className="text-[10px] text-dark-400">Face Anchored</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={handlePublish}
                disabled={isSubmitting}
                className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-pink-600 to-rose-600"
              >
                <Sparkles className="w-4 h-4" />
                {isSubmitting ? 'Publishing Face Filter...' : 'Publish AR Face Filter Code'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Filter Test Viewport */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Camera className="w-4 h-4 text-pink-600" />
              Live Face Filter Preview
            </h3>
            <p className="text-[11px] text-dark-400 mb-4">Webcam testing simulation</p>

            <div className="h-64 rounded-2xl bg-dark-950 flex items-center justify-center relative overflow-hidden shadow-2xl border border-dark-800">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />

              {!cameraActive && (
                <div className="text-center p-4">
                  <div
                    className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center text-white shadow-lg animate-float"
                    style={{ backgroundColor: selectedFilter.color }}
                  >
                    <selectedFilter.icon className="w-7 h-7" />
                  </div>
                  <div className="text-xs font-bold text-white mb-1">{selectedFilter.name}</div>
                  <div className="text-[11px] text-dark-400 max-w-xs">
                    Front-camera active tracking will anchor 3D mesh over user face landmarks.
                  </div>
                </div>
              )}

              {/* Floating Filter Overlay */}
              <div className="absolute top-4 right-4 bg-dark-900/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] text-pink-400 font-semibold border border-pink-500/30">
                Tracking Ready
              </div>
            </div>

            <div className="mt-3">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="btn-secondary py-2 px-4 text-xs gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Test with Webcam
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="btn-secondary py-2 px-4 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                >
                  Stop Camera
                </button>
              )}
            </div>

            {createdCode && (
              <div className="mt-6 pt-6 border-t border-dark-100">
                <ARCodePreview
                  url={createdCode.arExperienceUrl || `http://localhost:3000/ar/${createdCode.id}`}
                  title={createdCode.title}
                  brandColor={selectedFilter.color}
                  size={180}
                  showDownload={true}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
