'use client';

import { useState } from 'react';
import {
  Code2,
  Copy,
  Check,
  Key,
  Terminal,
  Webhook,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function ApiDeveloperPage() {
  const [apiKey, setApiKey] = useState('ak_live_79f32148bcf74291882ef94361c47a0b');
  const [copied, setCopied] = useState(false);

  const handleCopyKey = () => {
    navigator.clipboard.writeText(apiKey);
    setCopied(true);
    toast.success('API Key copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-dark-900">Developer API & Webhooks</h1>
        <p className="text-sm text-dark-500">
          Programmatically generate AR codes, push real-time AR Data, and query analytics.
        </p>
      </div>

      {/* API Key Box */}
      <div className="card p-6 space-y-3">
        <div className="flex items-center gap-2 text-dark-900 font-bold text-sm">
          <Key className="w-4 h-4 text-primary-600" />
          Production API Key
        </div>
        <p className="text-xs text-dark-500">
          Include this key in the <code className="bg-dark-100 px-1 py-0.5 rounded text-dark-800">x-api-key</code> HTTP header for all requests.
        </p>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={apiKey}
            className="input-field font-mono text-xs bg-dark-50"
          />
          <button
            onClick={handleCopyKey}
            className="btn-secondary text-xs px-4 py-2.5 gap-1.5"
          >
            {copied ? <Check className="w-4 h-4 text-accent-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Quick Start cURL Examples */}
      <div className="card p-6 space-y-4">
        <h3 className="font-bold text-sm text-dark-900 flex items-center gap-2">
          <Terminal className="w-4 h-4 text-accent-600" />
          1. Create an AR Code Programmatically
        </h3>

        <pre className="p-4 rounded-xl bg-dark-900 text-dark-100 font-mono text-xs overflow-x-auto leading-relaxed">
{`curl -X POST https://api.arcode.pro/v1/ar-codes \\
  -H "x-api-key: ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Ceramic Mug 3D",
    "type": "3d_model",
    "model_url": "https://assets.yourstore.com/mug.glb",
    "brand_color": "#3b82f6",
    "cta_text": "Order Online",
    "cta_url": "https://yourstore.com/buy"
  }'`}
        </pre>
      </div>

      {/* Push Live Data Endpoint */}
      <div className="card p-6 space-y-4">
        <h3 className="font-bold text-sm text-dark-900 flex items-center gap-2">
          <Webhook className="w-4 h-4 text-purple-600" />
          2. Push Dynamic AR Data Stream (AR Data API)
        </h3>

        <pre className="p-4 rounded-xl bg-dark-900 text-dark-100 font-mono text-xs overflow-x-auto leading-relaxed">
{`curl -X PATCH https://api.arcode.pro/v1/ar-codes/CODE_ID/data \\
  -H "x-api-key: ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "status": "In Transit",
    "current_temp": "4.2°C",
    "battery_level": "88%"
  }'`}
        </pre>
      </div>
    </div>
  );
}
