'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  QrCode,
  Scan,
  Layers,
  ArrowUpRight,
  PlusCircle,
  ExternalLink,
  Smartphone,
  TrendingUp,
  Sparkles,
  Play,
  FolderOpen,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function DashboardOverviewPage() {
  const [codes, setCodes] = useState<any[]>([]);
  const [modelsCount, setModelsCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/ar-codes').then((r) => (r.ok ? r.json() : { data: [] })),
      fetch('/api/models').then((r) => (r.ok ? r.json() : { data: [] })),
    ])
      .then(([codesRes, modelsRes]) => {
        setCodes(codesRes.data || []);
        setModelsCount((modelsRes.data || []).length);
      })
      .finally(() => setLoading(false));
  }, []);

  const totalScans = codes.reduce((sum, c) => sum + (c.scanCount || 0), 0);
  const recentCodes = codes.slice(0, 5);
  const featuredCode = codes[0];

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Studio Dashboard
          </h1>
          <p className="text-sm text-dark-500">
            Manage your Augmented Reality QR codes, 3D assets, and scan metrics.
          </p>
        </div>

        <Link
          href="/dashboard/create"
          className="btn-primary text-sm px-5 py-2.5 gap-2"
        >
          <PlusCircle className="w-4 h-4" />
          Create New AR Code
        </Link>
      </div>

      {/* AR Character Portal — Bolta Poster 3D Feature Card */}
      <div className="card p-6 bg-gradient-to-r from-indigo-950 via-slate-900 to-purple-950 text-white border border-indigo-500/30 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bolta Poster 3D</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">AR Character Portal</h2>
            <p className="text-sm text-slate-300">
              Bring physical posters to life with immersive 3D characters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/tools/character-portal?tab=create"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              Create Experience
            </Link>
            <Link
              href="/portal/bolta-poster-demo"
              target="_blank"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-4 h-4" />
              Live Demo
            </Link>
            <Link
              href="/dashboard/tools/character-portal?tab=list"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/15 transition-colors"
            >
              <FolderOpen className="w-4 h-4" />
              My Experiences
            </Link>
            <Link
              href="/portal/bolta-poster-demo?mode=scan"
              target="_blank"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/15 transition-colors"
            >
              <Scan className="w-4 h-4" />
              Scan Poster
            </Link>
          </div>
        </div>
      </div>

      {/* Live Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[
          {
            label: 'Total AR Codes',
            val: loading ? '...' : codes.length,
            icon: QrCode,
            color: 'text-primary-600',
            bg: 'bg-primary-50',
            sub: 'Live in database',
          },
          {
            label: 'Total AR Scans',
            val: loading ? '...' : totalScans.toLocaleString(),
            icon: Scan,
            color: 'text-accent-600',
            bg: 'bg-accent-50',
            sub: 'Tracked across all codes',
          },
          {
            label: '3D Models Uploaded',
            val: loading ? '...' : modelsCount,
            icon: Layers,
            color: 'text-purple-600',
            bg: 'bg-purple-50',
            sub: 'GLB & USDZ ready',
          },
          {
            label: 'WebAR Compatibility',
            val: '100%',
            icon: Smartphone,
            color: 'text-orange-600',
            bg: 'bg-orange-50',
            sub: 'iOS, Android & VisionOS',
          },
        ].map((item, idx) => (
          <div key={idx} className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-dark-500">{item.label}</span>
              <div className={`w-9 h-9 rounded-xl ${item.bg} flex items-center justify-center`}>
                <item.icon className={`w-4 h-4 ${item.color}`} />
              </div>
            </div>
            <div className="text-2xl font-bold text-dark-900 mb-1">{item.val}</div>
            <div className="text-xs text-dark-400 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-accent-500" />
              <span>{item.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Recent Live AR Codes */}
        <div className="lg:col-span-2 card p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-bold text-dark-900">Recent AR Codes</h3>
              <p className="text-xs text-dark-500">Live experiences ready for smartphone scanning</p>
            </div>
            <Link
              href="/dashboard/codes"
              className="text-xs font-semibold text-primary-600 hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-dark-400">Loading AR codes...</div>
          ) : recentCodes.length === 0 ? (
            <div className="py-12 text-center text-sm text-dark-400">
              No AR codes yet. Click &ldquo;Create New AR Code&rdquo; to get started!
            </div>
          ) : (
            <div className="divide-y divide-dark-100">
              {recentCodes.map((code) => (
                <div
                  key={code.id}
                  className="py-4 flex items-center justify-between gap-4 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-xs shadow-sm"
                      style={{ backgroundColor: code.brandColor || '#3b82f6' }}
                    >
                      AR
                    </div>
                    <div>
                      <h4 className="font-semibold text-dark-900 text-sm">{code.title}</h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[11px] uppercase tracking-wider text-dark-400 font-medium">
                          {code.type.replace(/_/g, ' ')}
                        </span>
                        <span className="text-dark-300">•</span>
                        <span className="text-[11px] text-dark-400">
                          {new Date(code.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right hidden sm:block mr-2">
                      <div className="text-sm font-bold text-dark-900">{code.scanCount}</div>
                      <div className="text-[10px] text-dark-400">Total Scans</div>
                    </div>
                    <Link
                      href={
                        code.type === 'ar_video' || code.type === '3d_model'
                          ? `/dashboard/tools/ar-video?edit=${code.id}`
                          : code.type === 'ar_character_portal'
                            ? '/dashboard/tools/character-portal'
                            : `/dashboard/codes`
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-700 text-xs font-semibold transition-colors"
                      title="Edit Experience"
                    >
                      Edit
                    </Link>
                    <Link
                      href={`/ar/${code.id}`}
                      target="_blank"
                      className="p-2 rounded-lg bg-dark-50 hover:bg-dark-100 text-dark-600 transition-colors"
                      title="Launch WebAR View"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/ar-codes/${code.id}`, { method: 'DELETE' });
                          if (!res.ok) throw new Error();
                          setCodes((prev) => prev.filter((item) => item.id !== code.id));
                          toast.success('Experience deleted');
                        } catch {
                          toast.error('Failed to delete experience');
                        }
                      }}
                      className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
                      title="Delete Experience"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Featured Live QR Preview */}
        <div>
          <ARCodePreview
            url={
              featuredCode
                ? `${typeof window !== 'undefined' ? window.location.origin : 'https://ar-code-platform.vercel.app'}/ar/${featuredCode.id}`
                : 'https://ar-code-platform.vercel.app/ar/user-ar-video'
            }
            title={featuredCode?.title || 'Featured AR Experience'}
            brandColor={featuredCode?.brandColor || '#3b82f6'}
            size={190}
            showDownload={true}
          />
        </div>
      </div>
    </div>
  );
}
