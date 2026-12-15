'use client';

import { useState } from 'react';
import {
  Settings,
  User,
  Shield,
  Palette,
  Bell,
  Save,
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function SettingsPage() {
  const [name, setName] = useState('Admin User');
  const [email, setEmail] = useState('admin@arcode.pro');
  const [defaultBrandColor, setDefaultBrandColor] = useState('#3b82f6');
  const [notifications, setNotifications] = useState(true);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success('Settings saved successfully');
  };

  return (
    <div className="max-w-2xl space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-dark-900">Workspace Settings</h1>
        <p className="text-sm text-dark-500">
          Configure default branding, user profile, and alerts.
        </p>
      </div>

      <form onSubmit={handleSave} className="card p-6 space-y-5">
        <h3 className="font-semibold text-sm text-dark-900 flex items-center gap-2">
          <User className="w-4 h-4 text-primary-600" />
          Profile Information
        </h3>

        <div>
          <label className="block text-xs font-medium text-dark-700 mb-1">
            Display Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input-field text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-dark-700 mb-1">
            Account Email
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input-field text-sm"
          />
        </div>

        <hr className="border-dark-100" />

        <h3 className="font-semibold text-sm text-dark-900 flex items-center gap-2">
          <Palette className="w-4 h-4 text-accent-600" />
          Default Studio Branding
        </h3>

        <div>
          <label className="block text-xs font-medium text-dark-700 mb-1">
            Primary AR Brand Color
          </label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={defaultBrandColor}
              onChange={(e) => setDefaultBrandColor(e.target.value)}
              className="w-10 h-10 rounded-lg cursor-pointer border border-dark-200"
            />
            <span className="text-xs font-mono text-dark-600 uppercase">
              {defaultBrandColor}
            </span>
          </div>
        </div>

        <hr className="border-dark-100" />

        <h3 className="font-semibold text-sm text-dark-900 flex items-center gap-2">
          <Bell className="w-4 h-4 text-orange-600" />
          Scan Notifications
        </h3>

        <label className="flex items-center justify-between p-3 rounded-xl bg-dark-50 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-dark-900">Email Digests</div>
            <div className="text-[11px] text-dark-400">Weekly scan summary of all active codes</div>
          </div>
          <input
            type="checkbox"
            checked={notifications}
            onChange={(e) => setNotifications(e.target.checked)}
            className="w-4 h-4 accent-primary-600"
          />
        </label>

        <div className="pt-2">
          <button type="submit" className="btn-primary text-xs px-5 py-2.5 gap-2">
            <Save className="w-4 h-4" />
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
