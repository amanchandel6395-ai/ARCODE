'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DoorOpen, Sparkles, Eye, Compass, Mountain, Globe, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

const portalWorlds = [
  {
    id: 'cyberpunk',
    name: 'Neo Cyberpunk City',
    preview: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop',
    color: '#ec4899',
    desc: 'Futuristic neon skyline with flying vehicles and holograms.',
  },
  {
    id: 'cosmos',
    name: 'Deep Space Nebula',
    preview: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=800&auto=format&fit=crop',
    color: '#8b5cf6',
    desc: 'Surreal panoramic nebula with floating asteroid rings.',
  },
  {
    id: 'alps',
    name: 'Snowy Alpine Summit',
    preview: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&auto=format&fit=crop',
    color: '#06b6d4',
    desc: '360° crisp mountain range with gentle snowfall atmosphere.',
  },
  {
    id: 'renaissance',
    name: 'Renaissance Palace Hall',
    preview: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&auto=format&fit=crop',
    color: '#f59e0b',
    desc: 'Grand classical museum hall with frescoed arched ceilings.',
  },
];

export default function ARPortalStudioPage() {
  const [selectedWorld, setSelectedWorld] = useState(portalWorlds[0]);
  const [title, setTitle] = useState('Gateway to Neo City');
  const [doorwayStyle, setDoorwayStyle] = useState('stargate');
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePublish = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: `Walk-through 360° AR Portal into ${selectedWorld.name}.`,
          type: 'ar_portal',
          brandColor: selectedWorld.color,
          ctaText: 'Enter Portal',
          ctaUrl: 'http://localhost:3000',
          settings: {
            worldId: selectedWorld.id,
            doorwayStyle,
            panoramaUrl: selectedWorld.preview,
          },
        }),
      });

      const data = await res.json();
      setCreatedCode(data);
      toast.success('360° AR Portal published!');
    } catch {
      toast.error('Failed to create AR portal code');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold mb-2">
            <DoorOpen className="w-3.5 h-3.5" />
            360° AR Portal Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Immersive AR Gateway & Portal Generator
          </h1>
          <p className="text-sm text-dark-500">
            Anchor a virtual walk-through doorway into any room that leads into a 360° panoramic world.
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
                Portal Experience Name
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
                Destination 360° World
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {portalWorlds.map((w) => (
                  <div
                    key={w.id}
                    onClick={() => setSelectedWorld(w)}
                    className={`card overflow-hidden cursor-pointer transition-all ${
                      selectedWorld.id === w.id
                        ? 'ring-2 ring-amber-500 shadow-md'
                        : 'hover:border-dark-300'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.preview} alt={w.name} className="w-full h-24 object-cover" />
                    <div className="p-3">
                      <div className="font-bold text-xs text-dark-900">{w.name}</div>
                      <div className="text-[10px] text-dark-500 line-clamp-1 mt-0.5">{w.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Doorway Frame Style
              </label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {['stargate', 'arch-classic', 'cyber-hex'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDoorwayStyle(d)}
                    className={`p-2.5 rounded-xl border capitalize ${
                      doorwayStyle === d
                        ? 'border-amber-500 bg-amber-50 text-amber-800 font-bold'
                        : 'border-dark-100 text-dark-600'
                    }`}
                  >
                    {d.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handlePublish}
              disabled={isSubmitting}
              className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-amber-600 to-amber-700"
            >
              <Sparkles className="w-4 h-4" />
              {isSubmitting ? 'Deploying Portal...' : 'Publish 360° AR Portal Code'}
            </button>
          </div>
        </div>

        {/* Portal Gateway Preview */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-amber-600" />
              Portal Gateway Simulation
            </h3>
            <p className="text-[11px] text-dark-400 mb-6">Walk-through threshold preview</p>

            <div
              className="h-64 rounded-2xl bg-gradient-to-br from-dark-900 to-dark-950 flex items-center justify-center p-4 relative overflow-hidden shadow-2xl border border-dark-800"
              style={{ perspective: '800px' }}
            >
              <div
                className="w-36 h-52 rounded-t-full border-4 border-amber-400 overflow-hidden shadow-2xl relative"
                style={{
                  transform: 'rotateX(10deg) rotateY(-10deg)',
                  boxShadow: '0 0 30px rgba(245, 158, 11, 0.4)',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedWorld.preview}
                  alt={selectedWorld.name}
                  className="w-full h-full object-cover scale-125"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent flex items-end p-2 justify-center">
                  <span className="text-[9px] font-bold text-white uppercase tracking-wider">
                    {selectedWorld.name}
                  </span>
                </div>
              </div>
            </div>

            {createdCode && (
              <div className="mt-6 pt-6 border-t border-dark-100">
                <ARCodePreview
                  url={createdCode.arExperienceUrl || `http://localhost:3000/ar/${createdCode.id}`}
                  title={createdCode.title}
                  brandColor={selectedWorld.color}
                  size={190}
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
