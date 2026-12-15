'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Database, Sparkles, RefreshCw, Send, Radio, Terminal, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ARCodePreview from '@/components/ar/ARCodePreview';

export default function ARDataStudioPage() {
  const [title, setTitle] = useState('Smart Packaging Live Telemetry');
  const [dataFields, setDataFields] = useState([
    { key: 'Status', value: 'In Cold Storage' },
    { key: 'Temperature', value: '3.8°C' },
    { key: 'Battery', value: '94%' },
    { key: 'Batch Code', value: 'LOT-9824-X' },
  ]);
  const [refreshInterval, setRefreshInterval] = useState('5s');
  const [createdCode, setCreatedCode] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFieldChange = (idx: number, field: 'key' | 'value', val: string) => {
    const updated = [...dataFields];
    updated[idx][field] = val;
    setDataFields(updated);
  };

  const handleAddField = () => {
    setDataFields([...dataFields, { key: 'New Metric', value: '100' }]);
  };

  const handlePublish = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/ar-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: 'Real-time dynamic data broadcasted over AR code.',
          type: 'ar_data',
          brandColor: '#0ea5e9',
          ctaText: 'Refresh Metrics',
          ctaUrl: 'http://localhost:3000',
          settings: {
            dataFields,
            refreshInterval,
          },
        }),
      });

      const data = await res.json();
      setCreatedCode(data);
      toast.success('Live AR Data Code generated!');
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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-50 text-sky-700 text-xs font-semibold mb-2">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            AR Data API Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            Real-Time Live AR Data Broadcast
          </h1>
          <p className="text-sm text-dark-500">
            Broadcast live status, sensor values, and inventory counters directly to scanned AR codes via API.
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
                AR Data Feed Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-dark-700">
                  Data Stream Fields (Key-Value)
                </label>
                <button
                  type="button"
                  onClick={handleAddField}
                  className="text-xs text-primary-600 font-bold hover:underline"
                >
                  + Add Row
                </button>
              </div>

              <div className="space-y-2">
                {dataFields.map((f, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={f.key}
                      onChange={(e) => handleFieldChange(i, 'key', e.target.value)}
                      placeholder="Label"
                      className="input-field text-xs py-2 w-1/3 font-semibold"
                    />
                    <input
                      type="text"
                      value={f.value}
                      onChange={(e) => handleFieldChange(i, 'value', e.target.value)}
                      placeholder="Value"
                      className="input-field text-xs py-2 flex-1 font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={handlePublish}
              disabled={isSubmitting}
              className="btn-primary w-full py-3.5 gap-2 text-sm justify-center bg-gradient-to-r from-sky-600 to-blue-600"
            >
              <Sparkles className="w-4 h-4" />
              {isSubmitting ? 'Deploying Feed...' : 'Publish Live AR Data Code'}
            </button>
          </div>
        </div>

        {/* Live HUD Floating Simulation */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card p-6 text-center">
            <h3 className="font-bold text-sm text-dark-900 mb-1 flex items-center justify-center gap-1.5">
              <Radio className="w-4 h-4 text-sky-600" />
              AR Floating HUD Telemetry
            </h3>
            <p className="text-[11px] text-dark-400 mb-4">Projected over physical asset</p>

            <div className="h-64 rounded-2xl bg-gradient-to-br from-dark-950 to-dark-900 p-5 flex flex-col justify-between shadow-2xl border border-dark-800 text-left">
              <div className="flex items-center justify-between border-b border-dark-800 pb-2">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  Live Sensor Stream
                </span>
                <span className="text-[10px] font-mono text-sky-400">SYNC ACTIVE</span>
              </div>

              <div className="grid grid-cols-2 gap-3 py-2">
                {dataFields.map((f, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-dark-800/80 border border-dark-700/60">
                    <div className="text-[10px] text-dark-400 uppercase tracking-wider">{f.key}</div>
                    <div className="text-xs font-bold text-white font-mono mt-0.5">{f.value}</div>
                  </div>
                ))}
              </div>

              <div className="text-[10px] text-dark-500 font-mono">
                API Endpoint: PATCH /api/v1/ar-codes/data
              </div>
            </div>

            {createdCode && (
              <div className="mt-6 pt-6 border-t border-dark-100">
                <ARCodePreview
                  url={createdCode.arExperienceUrl || `http://localhost:3000/ar/${createdCode.id}`}
                  title={createdCode.title}
                  brandColor="#0ea5e9"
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
