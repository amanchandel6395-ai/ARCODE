'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Layers,
  Upload,
  Check,
  Download,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { uploadAssetFile } from '@/lib/client-upload';

export default function ModelsLibraryPage() {
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadModels = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/models');
      if (res.ok) {
        const json = await res.json();
        setModels(json.data || []);
      }
    } catch {
      toast.error('Failed to load 3D models');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModels();
  }, []);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const uploaded = await uploadAssetFile(file, 'models');

      const createRes = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          fileUrl: uploaded.url,
          fileType: uploaded.fileType,
          fileSize: uploaded.fileSize,
          format: file.name.split('.').pop()?.toUpperCase() || 'GLB',
        }),
      });

      if (!createRes.ok) throw new Error('Failed to save model record');
      const newModel = await createRes.json();
      setModels((prev) => [newModel, ...prev]);
      toast.success(`${file.name} uploaded and ready for AR!`);
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/models?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setModels((prev) => prev.filter((m) => m.id !== id));
      toast.success('Model deleted from library');
    } catch {
      toast.error('Failed to delete model');
    }
  };

  const formatSize = (bytes: number) => {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.usdz,.obj,.fbx,.stl"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
        }}
      />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-900">3D Asset Library</h1>
          <p className="text-sm text-dark-500">
            Upload, store, and manage 3D assets in GLB & USDZ formats for AR.
          </p>
        </div>

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="btn-primary text-sm px-5 py-2.5 gap-2"
        >
          {uploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {uploading ? 'Uploading...' : 'Upload 3D Asset'}
        </button>
      </div>

      {/* Drag & Drop Upload Zone */}
      <div
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleFileUpload(f);
        }}
        className="border-2 border-dashed border-dark-200 hover:border-primary-400 bg-white rounded-2xl p-8 text-center cursor-pointer transition-colors"
      >
        <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto mb-3">
          <Layers className="w-6 h-6" />
        </div>
        <h3 className="font-semibold text-dark-900 text-sm mb-1">
          {uploading ? 'Uploading 3D file...' : 'Drop your 3D files here (.GLB, .USDZ, .GLTF, .OBJ)'}
        </h3>
        <p className="text-xs text-dark-400 max-w-sm mx-auto">
          Click or drag & drop to store your asset directly for iOS Quick Look and Android Scene Viewer.
        </p>
      </div>

      {/* Model Inventory Table */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-dark-100 flex items-center justify-between">
          <h3 className="font-bold text-sm text-dark-900">Stored 3D Models</h3>
          <span className="text-xs text-dark-400">{models.length} assets available</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-dark-400">Loading 3D models...</div>
        ) : models.length === 0 ? (
          <div className="p-8 text-center text-sm text-dark-400">No 3D models uploaded yet.</div>
        ) : (
          <div className="divide-y divide-dark-100">
            {models.map((m) => (
              <div
                key={m.id}
                className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-dark-50/50 transition-colors"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-xs">
                    3D
                  </div>
                  <div>
                    <h4 className="font-semibold text-dark-900 text-sm">{m.name}</h4>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-dark-400">
                      <span className="font-medium text-dark-600">{m.format}</span>
                      <span>•</span>
                      <span>{formatSize(m.fileSize)}</span>
                      <span>•</span>
                      <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-50 text-accent-700 text-xs font-medium">
                    <Check className="w-3 h-3" />
                    AR Ready
                  </span>

                  <div className="flex items-center gap-1">
                    <a
                      href={m.downloadUrl || m.fileUrl}
                      download={m.name}
                      className="p-2 rounded-lg text-dark-400 hover:text-dark-700 hover:bg-dark-100"
                      title="Download Asset"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="p-2 rounded-lg text-dark-400 hover:text-rose-600 hover:bg-dark-100"
                      title="Delete Asset"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
