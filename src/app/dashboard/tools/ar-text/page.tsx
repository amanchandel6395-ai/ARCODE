'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Type, Sparkles, Download, ArrowRight, Palette, Eye, RotateCw, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function ARTextStudioPage() {
  const [text, setText] = useState('WELCOME');
  const [font, setFont] = useState('bold');
  const [depth, setDepth] = useState(20);
  const [color, setColor] = useState('#3b82f6');
  const [material, setMaterial] = useState('metallic');
  const [glow, setGlow] = useState(true);
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fonts = [
    { id: 'bold', name: 'Modern Bold', class: 'font-black tracking-tight' },
    { id: 'serif', name: 'Classic Serif', class: 'font-serif font-bold' },
    { id: 'mono', name: 'Cyber Mono', class: 'font-mono font-bold tracking-widest' },
    { id: 'script', name: 'Stylized Display', class: 'italic font-bold' },
  ];

  const materials = [
    { id: 'metallic', name: 'Metallic Chrome' },
    { id: 'matte', name: 'Smooth Matte' },
    { id: 'neon', name: 'Neon Glow' },
    { id: 'gold', name: 'Polished Gold' },
  ];

  const handlePublish = async () => {
    if (!text.trim()) {
      toast.error('Please enter text for the 3D model');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `AR Text: "${text}"`,
          description: `3D Floating text rendered in ${material} finish with AR placement.`,
          type: 'ar_text',
          brandColor: color,
          ctaText: 'Explore More',
          ctaUrl: 'http://localhost:3000',
          settings: {
            text,
            font,
            depth,
            color,
            material,
            glow,
            autoRotate: true,
          },
        }),
      });

      const data = await res.json();
      setCreatedCode(data);
      toast.success('3D AR Text created successfully!');
    } catch (err: any) {
      toast.error('Failed to create AR code');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-50 text-purple-700 text-xs font-semibold mb-2">
            <Type className="w-3.5 h-3.5" />
            AR Text Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            3D Floating AR Text Generator
          </h1>
          <p className="text-sm text-dark-500">
            Convert any text into an interactive, extruded 3D model hovering in physical space.
          </p>
        </div>

        <Link href="/dashboard/create" className="btn-secondary text-xs px-4 py-2">
          ← Back to Studio
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="card p-6 space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Text to Display in 3D
              </label>
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Enter 3D text..."
                maxLength={30}
                className="input-field text-lg font-bold"
              />
              <span className="text-[11px] text-dark-400 mt-1 block">
                Max 30 characters for optimal AR readability
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Font Style
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {fonts.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFont(f.id)}
                    className={`p-3 rounded-xl border text-left text-xs transition-all ${
                      font === f.id
                        ? 'border-primary-500 bg-primary-50/50 text-primary-700 font-bold'
                        : 'border-dark-100 hover:border-dark-200 text-dark-700'
                    }`}
                  >
                    <div className={f.class}>{f.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  3D Extrusion Depth: {depth}mm
                </label>
                <input
                  type="range"
                  min="5"
                  max="50"
                  value={depth}
                  onChange={(e) => setDepth(Number(e.target.value))}
                  className="w-full accent-primary-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  Color Theme
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-10 h-10 rounded-lg cursor-pointer border border-dark-200"
                  />
                  <span className="text-xs font-mono uppercase text-dark-600">{color}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                Surface Material
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {materials.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMaterial(m.id)}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border text-center transition-all ${
                      material === m.id
                        ? 'border-purple-600 bg-purple-50 text-purple-700 font-bold'
                        : 'border-dark-100 text-dark-600 hover:border-dark-200'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-dark-50 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-dark-900">Atmospheric 3D Glow</div>
                <div className="text-[11px] text-dark-500">Add vibrant light emission in AR space</div>
              </div>
              <input
                type="checkbox"
                checked={glow}
                onChange={(e) => setGlow(e.target.checked)}
                className="w-4 h-4 accent-purple-600"
              />
            </label>

            <button
              onClick={handlePublish}
              disabled={isSubmitting}
              className="btn-primary w-full py-3.5 gap-2 text-sm justify-center"
            >
              <Sparkles className="w-4 h-4" />
              {isSubmitting ? 'Generating 3D Text AR Code...' : 'Publish & Generate AR QR Code'}
            </button>
          </div>
        </div>

        {/* Live Preview Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Eye className="w-4 h-4 text-purple-600" />
              Real-time 3D Typography Simulation
            </h3>
            <p className="text-[11px] text-dark-400 mb-6">Interactive perspective preview</p>

            {/* Simulated 3D Text Display */}
            <div
              className="h-64 rounded-2xl bg-gradient-to-br from-dark-950 via-dark-900 to-dark-950 flex items-center justify-center p-6 relative overflow-hidden shadow-2xl border border-dark-800"
              style={{ perspective: '800px' }}
            >
              <div className="absolute inset-0 bg-mesh opacity-20 pointer-events-none" />

              <div
                className={`text-3xl sm:text-4xl font-extrabold uppercase transition-all duration-300 transform-gpu ${
                  font === 'serif' ? 'font-serif' : font === 'mono' ? 'font-mono tracking-widest' : 'font-sans'
                }`}
                style={{
                  color: color,
                  transform: 'rotateX(15deg) rotateY(-18deg) translateZ(30px)',
                  textShadow: glow
                    ? `0 1px 0 #fff, 0 2px 0 #aaa, 0 3px 0 #777, 0 4px 0 #444, 0 6px 1px rgba(0,0,0,0.1), 0 0 25px ${color}`
                    : `0 1px 0 #fff, 0 2px 0 #888, 0 3px 0 #555, 0 5px 10px rgba(0,0,0,0.4)`,
                  filter: material === 'metallic' ? 'contrast(130%) brightness(120%)' : 'none',
                }}
              >
                {text || 'PREVIEW'}
              </div>

              <div className="absolute bottom-3 left-4 text-[10px] text-dark-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-accent-500 animate-ping" />
                <span>3D Mesh depth: {depth}mm • {material}</span>
              </div>
            </div>

            {/* Generated QR Card */}
            {createdCode && (
              <div className="mt-6 pt-6 border-t border-dark-100">
                <ARCodePreview
                  url={createdCode.arExperienceUrl || `http://localhost:3000/ar/${createdCode.id}`}
                  title={createdCode.title}
                  brandColor={color}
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
