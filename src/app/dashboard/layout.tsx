'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  QrCode,
  LayoutDashboard,
  PlusCircle,
  BarChart3,
  Code2,
  Settings,
  LogOut,
  Sparkles,
  Menu,
  X,
  Layers,
  Type,
  Image as ImageIcon,
  Video,
  DoorOpen,
  Wand2,
  Camera,
  Palette,
  Smile,
  Radio,
  Scan,
  Printer,
  Shirt,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const sidebarLinks = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/codes', label: 'My AR Codes', icon: QrCode },
  { href: '/dashboard/create', label: 'Create AR Code', icon: PlusCircle, highlight: true },
  { href: '/dashboard/models', label: '3D Models', icon: Layers },
];

const arStudios = [
  { href: '/dashboard/tools/ar-genai', label: 'AI 3D Generator', icon: Wand2, color: 'text-purple-600' },
  { href: '/dashboard/tools/object-capture', label: 'Object 3D Scanner', icon: Camera, color: 'text-cyan-600' },
  { href: '/dashboard/tools/ar-text', label: '3D Floating Text', icon: Type, color: 'text-blue-600' },
  { href: '/dashboard/tools/ar-photo', label: 'Spatial 3D Photo', icon: ImageIcon, color: 'text-rose-600' },
  { href: '/dashboard/tools/ar-video', label: 'AR Video Billboard', icon: Video, color: 'text-emerald-600' },
  { href: '/dashboard/tools/ar-portal', label: '360° AR Portal', icon: DoorOpen, color: 'text-amber-600' },
  { href: '/dashboard/tools/ar-face-filter', label: 'AR Face Filter', icon: Smile, color: 'text-pink-600' },
  { href: '/dashboard/tools/ar-data', label: 'Live AR Data (IoT)', icon: Radio, color: 'text-sky-600' },
  { href: '/dashboard/tools/ar-splat', label: 'Gaussian Splatting', icon: Scan, color: 'text-teal-600' },
  { href: '/dashboard/tools/qr-designer', label: 'QR Code Designer', icon: Palette, color: 'text-indigo-600' },
  { href: '/dashboard/tools/stickers', label: 'Print Sticker Sheet', icon: Printer, color: 'text-orange-600' },
  { href: '/dashboard/tools/wearfits', label: 'Virtual Try-On (WEARFITS)', icon: Shirt, color: 'text-violet-600' },
  { href: '/dashboard/tools/character-portal', label: 'AR Character Portal', icon: Sparkles, color: 'text-indigo-600' },
];

const bottomLinks = [
  { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/dashboard/api', label: 'API & Dev', icon: Code2 },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-dark-50 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden bg-white border-b border-dark-100 px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center text-white">
            <QrCode className="w-4 h-4" />
          </div>
          <span className="font-bold text-dark-900">Zuit Ar Studio</span>
        </Link>
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-2 rounded-lg text-dark-600 hover:bg-dark-50"
        >
          {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar Navigation */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-dark-100 flex flex-col transition-transform duration-300 lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-0 max-lg:-translate-x-full'
        )}
      >
        {/* Brand */}
        <div className="p-6 border-b border-dark-100 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center text-white shadow-md shadow-primary-500/25">
              <QrCode className="w-5 h-5" />
            </div>
            <span className="font-bold text-dark-900 text-lg">
              Zuit <span className="text-primary-600">Ar Studio</span>
            </span>
          </Link>
        </div>

        {/* Links */}
        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          <div className="text-[10px] font-bold uppercase tracking-wider text-dark-400 px-3 mb-1">
            Core Studio
          </div>
          {sidebarLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200',
                  active
                    ? 'bg-primary-50 text-primary-700 font-semibold'
                    : 'text-dark-600 hover:text-dark-900 hover:bg-dark-50',
                  item.highlight && !active && 'text-primary-600 bg-primary-50/50'
                )}
              >
                <item.icon
                  className={cn(
                    'w-4 h-4',
                    active ? 'text-primary-600' : 'text-dark-400'
                  )}
                />
                <span>{item.label}</span>
                {item.highlight && (
                  <Sparkles className="w-3.5 h-3.5 text-accent-500 ml-auto" />
                )}
              </Link>
            );
          })}

          <div className="text-[10px] font-bold uppercase tracking-wider text-dark-400 px-3 pt-3 mb-1">
            AR Creation Studios
          </div>
          {arStudios.map((tool) => {
            const active = pathname === tool.href;
            return (
              <Link
                key={tool.href}
                href={tool.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200',
                  active
                    ? 'bg-dark-100 text-dark-950 font-bold'
                    : 'text-dark-600 hover:text-dark-900 hover:bg-dark-50'
                )}
              >
                <tool.icon className={cn('w-4 h-4', tool.color)} />
                <span>{tool.label}</span>
              </Link>
            );
          })}

          <div className="text-[10px] font-bold uppercase tracking-wider text-dark-400 px-3 pt-3 mb-1">
            Manage & API
          </div>
          {bottomLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200',
                  active
                    ? 'bg-primary-50 text-primary-700 font-semibold'
                    : 'text-dark-600 hover:text-dark-900 hover:bg-dark-50'
                )}
              >
                <item.icon
                  className={cn(
                    'w-4 h-4',
                    active ? 'text-primary-600' : 'text-dark-400'
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Plan Widget */}
        <div className="p-3 border-t border-dark-100">
          <div className="rounded-xl bg-gradient-to-br from-dark-900 to-dark-800 p-3.5 text-white">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-accent-400 uppercase tracking-wider">
                Pro Trial
              </span>
              <span className="text-[10px] text-dark-300">10 / 100 Scans</span>
            </div>
            <div className="w-full h-1 bg-dark-700 rounded-full overflow-hidden mb-2.5">
              <div className="h-full bg-accent-500 rounded-full w-[10%]" />
            </div>
            <Link
              href="/#pricing"
              className="block text-center py-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium transition-colors"
            >
              Upgrade Plan
            </Link>
          </div>
        </div>

        {/* User profile */}
        <div className="p-3 border-t border-dark-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-xs">
              AD
            </div>
            <div>
              <div className="text-xs font-semibold text-dark-900">Admin User</div>
              <div className="text-[10px] text-dark-400">admin@arcode.pro</div>
            </div>
          </div>
          <Link href="/auth/login" className="text-dark-400 hover:text-dark-600 p-1">
            <LogOut className="w-4 h-4" />
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
