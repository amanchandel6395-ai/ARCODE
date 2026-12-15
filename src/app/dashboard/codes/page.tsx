'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Filter,
  PlusCircle,
  ExternalLink,
  Trash2,
  Copy,
  Smartphone,
  QrCode,
  X,
  Pencil,
  Save,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function MyARCodesPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [codes, setCodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedQR, setSelectedQR] = useState<any>(null);
  const [editingCode, setEditingCode] = useState<any>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editOrientation, setEditOrientation] = useState('auto');
  const [editAutoCam, setEditAutoCam] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const openQuickEdit = (code: any) => {
    setEditingCode(code);
    setEditTitle(code.title || '');
    setEditStatus(code.status || 'active');
    try {
      const s = code.settings ? JSON.parse(code.settings) : {};
      setEditOrientation(s.orientationMode || s.arPlacement || 'auto');
      setEditAutoCam(s.autoOpenCamera ?? true);
    } catch {
      setEditOrientation('auto');
      setEditAutoCam(true);
    }
  };

  const handleSaveQuickEdit = async () => {
    if (!editingCode) return;
    setIsSavingEdit(true);
    try {
      let existingSettings: Record<string, any> = {};
      try {
        existingSettings = editingCode.settings ? JSON.parse(editingCode.settings) : {};
      } catch {
        existingSettings = {};
      }
      const nextSettings = {
        ...existingSettings,
        orientationMode: editOrientation,
        arPlacement:
          editOrientation === 'wall-billboard'
            ? 'wall'
            : editOrientation === 'horizontal-flat' || editOrientation === 'floor'
              ? 'floor'
              : existingSettings.arPlacement || 'floor',
        autoOpenCamera: editAutoCam,
      };
      const res = await fetch(`/api/ar-codes/${editingCode.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim() || editingCode.title,
          status: editStatus,
          settings: nextSettings,
        }),
      });
      if (!res.ok) throw new Error('Update failed');
      const json = await res.json();
      setCodes((prev) =>
        prev.map((c) => (c.id === editingCode.id ? { ...c, ...json.data } : c))
      );
      toast.success('Experience updated!');
      setEditingCode(null);
    } catch {
      toast.error('Could not save changes');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const loadCodes = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ar-codes?limit=100');
      if (res.ok) {
        const json = await res.json();
        setCodes(json.data || []);
      }
    } catch {
      toast.error('Failed to load AR codes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCodes();
  }, []);

  const filteredCodes = codes.filter((c) => {
    const matchesSearch = c.title.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === 'all' || c.type === typeFilter;
    return matchesSearch && matchesType;
  });

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/ar-codes/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setCodes((prev) => prev.filter((c) => c.id !== id));
      toast.success('AR Code deleted');
    } catch {
      toast.error('Could not delete AR Code');
    }
  };

  const getLiveUrl = (id: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${origin}/ar/${id}`;
  };

  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(getLiveUrl(id));
    toast.success('Experience link copied!');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-900">My AR QR Codes</h1>
          <p className="text-sm text-dark-500">
            Search, manage, preview QR codes, and export all published AR experiences.
          </p>
        </div>

        <Link href="/dashboard/create" className="btn-primary text-sm px-5 py-2.5 gap-2">
          <PlusCircle className="w-4 h-4" />
          Create AR Code
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search AR codes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-field pl-10 py-2 text-sm"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-dark-400" />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-field py-2 text-sm bg-white"
          >
            <option value="all">All Content Types</option>
            <option value="3d_model">3D Models</option>
            <option value="ar_video">AR Video</option>
            <option value="ar_character_portal">Bolta Poster / Portal</option>
            <option value="ar_text">AR Text</option>
            <option value="ar_photo">AR Photo</option>
            <option value="ar_portal">AR Portal</option>
            <option value="ar_face_filter">AR Face Filter</option>
            <option value="ar_data">Live Data</option>
            <option value="ar_splat">AR Splat</option>
          </select>
        </div>
      </div>

      {/* AR Codes Grid */}
      {loading ? (
        <div className="card p-12 text-center text-sm text-dark-400">Loading AR codes...</div>
      ) : filteredCodes.length === 0 ? (
        <div className="card p-12 text-center text-sm text-dark-400">
          No matching AR codes found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCodes.map((code) => (
            <div key={code.id} className="card p-5 flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span
                    className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider text-white"
                    style={{ backgroundColor: code.brandColor || '#3b82f6' }}
                  >
                    {code.type.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs text-dark-400">
                    {new Date(code.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <h3 className="font-bold text-dark-900 text-base mb-1">{code.title}</h3>
                <p className="text-xs text-dark-500 mb-4 line-clamp-2">{code.description}</p>
              </div>

              <div className="pt-4 border-t border-dark-100 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs text-dark-600 font-semibold">
                  <Smartphone className="w-3.5 h-3.5 text-primary-500" />
                  <span>{code.scanCount} scans</span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openQuickEdit(code)}
                    className="p-2 rounded-lg text-dark-400 hover:text-primary-600 hover:bg-dark-50 transition-colors"
                    title="Quick Edit Settings"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {(code.type === 'ar_video' || code.type === '3d_model') && (
                    <Link
                      href={`/dashboard/tools/ar-video?edit=${code.id}`}
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 transition-colors"
                      title="Open in Studio"
                    >
                      Studio
                    </Link>
                  )}
                  <button
                    onClick={() => setSelectedQR(code)}
                    className="p-2 rounded-lg text-dark-400 hover:text-primary-600 hover:bg-dark-50 transition-colors"
                    title="Show & Download QR Code"
                  >
                    <QrCode className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleCopy(code.id)}
                    className="p-2 rounded-lg text-dark-400 hover:text-dark-700 hover:bg-dark-50 transition-colors"
                    title="Copy AR Link"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <Link
                    href={`/ar/${code.id}`}
                    target="_blank"
                    className="p-2 rounded-lg text-dark-400 hover:text-primary-600 hover:bg-dark-50 transition-colors"
                    title="Open WebAR Experience"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                  <button
                    onClick={() => handleDelete(code.id)}
                    className="p-2 rounded-lg text-dark-400 hover:text-rose-600 hover:bg-dark-50 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Edit Experience Modal */}
      {editingCode && (
        <div className="fixed inset-0 z-50 bg-dark-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-dark-100 pb-3">
              <h3 className="font-bold text-dark-900">Edit AR Experience</h3>
              <button
                onClick={() => setEditingCode(null)}
                className="p-1 rounded-lg text-dark-400 hover:text-dark-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-dark-700 block mb-1">Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="input-field text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-dark-700 block mb-1">Orientation / Floor</label>
                  <select
                    value={editOrientation}
                    onChange={(e) => setEditOrientation(e.target.value)}
                    className="input-field text-sm bg-white"
                  >
                    <option value="auto">Auto Match</option>
                    <option value="vertical">Vertical Stand</option>
                    <option value="horizontal-stand">Horizontal Stand</option>
                    <option value="horizontal-flat">Flat on Floor</option>
                    <option value="wall-billboard">Wall Billboard</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-dark-700 block mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="input-field text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center justify-between text-xs font-medium text-dark-700 pt-1">
                <span>Auto-Open Rear Camera on QR Scan</span>
                <input
                  type="checkbox"
                  checked={editAutoCam}
                  onChange={(e) => setEditAutoCam(e.target.checked)}
                  className="accent-primary-600"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-dark-100">
              <button
                type="button"
                onClick={() => setEditingCode(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-600 hover:bg-dark-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={handleSaveQuickEdit}
                className="btn-primary text-xs px-4 py-2 gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Download Modal */}
      {selectedQR && (
        <div className="fixed inset-0 z-50 bg-dark-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-w-sm w-full">
            <button
              onClick={() => setSelectedQR(null)}
              className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-white shadow-lg flex items-center justify-center text-dark-700 hover:bg-dark-100"
            >
              <X className="w-4 h-4" />
            </button>
            <ARCodePreview
              url={getLiveUrl(selectedQR.id)}
              title={selectedQR.title}
              brandColor={selectedQR.brandColor || '#3b82f6'}
              size={220}
              showDownload={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
