'use client';

import { useEffect, useState } from 'react';
import {
  Globe,
  Smartphone,
  Download,
  TrendingUp,
  MapPin,
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function AnalyticsDashboardPage() {
  const [totalScans, setTotalScans] = useState(0);
  const [recentEvents, setRecentEvents] = useState<any[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/analytics').then((r) => (r.ok ? r.json() : { totalScans: 0, recent: [] })),
      fetch('/api/ar-codes?limit=50').then((r) => (r.ok ? r.json() : { data: [] })),
    ])
      .then(([analyticsRes, codesRes]) => {
        setTotalScans(analyticsRes.totalScans || 0);
        setRecentEvents(analyticsRes.recent || []);
        setCodes(codesRes.data || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const totalCodeScans = codes.reduce((sum, c) => sum + (c.scanCount || 0), 0);
  const displayTotalScans = Math.max(totalScans, totalCodeScans);

  const handleExportCSV = () => {
    const rows = ['ID,Title,Type,Scans,CreatedAt'];
    codes.forEach((c) => {
      rows.push(`"${c.id}","${c.title}","${c.type}",${c.scanCount},"${c.createdAt}"`);
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute('download', 'ar-code-analytics.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Analytics CSV exported');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-900">Scan Analytics & Performance</h1>
          <p className="text-sm text-dark-500">
            Real-time telemetry and engagement data from every scanned AR QR code.
          </p>
        </div>

        <button onClick={handleExportCSV} className="btn-secondary text-sm px-4 py-2 gap-2">
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* Live Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="card p-5">
          <span className="text-xs font-medium text-dark-500">Total Scans</span>
          <div className="text-3xl font-bold text-dark-900 mt-2 mb-1">
            {loading ? '...' : displayTotalScans.toLocaleString()}
          </div>
          <div className="text-xs text-accent-600 flex items-center gap-1 font-medium">
            <TrendingUp className="w-3.5 h-3.5" />
            Live database count
          </div>
        </div>

        <div className="card p-5">
          <span className="text-xs font-medium text-dark-500">Active AR Codes</span>
          <div className="text-3xl font-bold text-dark-900 mt-2 mb-1">
            {loading ? '...' : codes.length}
          </div>
          <div className="text-xs text-dark-400">Published WebAR experiences</div>
        </div>

        <div className="card p-5">
          <span className="text-xs font-medium text-dark-500">Recent Telemetry Events</span>
          <div className="text-3xl font-bold text-dark-900 mt-2 mb-1">
            {loading ? '...' : recentEvents.length}
          </div>
          <div className="text-xs text-primary-600 font-medium">Real-time scan logs</div>
        </div>
      </div>

      {/* Top Codes & Recent Scans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <div className="flex items-center gap-2 mb-4">
            <Globe className="w-4 h-4 text-primary-600" />
            <h3 className="font-bold text-sm text-dark-900">Top Performing AR Codes</h3>
          </div>

          <div className="divide-y divide-dark-100">
            {codes.slice(0, 6).map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-dark-400" />
                  <span className="font-medium text-dark-800">{c.title}</span>
                </div>
                <span className="font-bold text-dark-900">{c.scanCount} scans</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-4">
            <Smartphone className="w-4 h-4 text-accent-600" />
            <h3 className="font-bold text-sm text-dark-900">Latest Scan Events</h3>
          </div>

          {recentEvents.length === 0 ? (
            <p className="text-xs text-dark-400 py-6 text-center">
              Scan any AR code to record live events here.
            </p>
          ) : (
            <div className="divide-y divide-dark-100 max-h-64 overflow-y-auto">
              {recentEvents.slice(0, 8).map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-dark-700 capitalize">
                    {ev.event} • {ev.device || 'WebAR Client'}
                  </span>
                  <span className="text-dark-400">
                    {new Date(ev.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
