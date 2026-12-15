'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Maximize2,
  Move,
  RotateCcw,
  Sparkles,
  Glasses,
  Crown,
  Star,
  Smile,
  Radio,
  DoorOpen,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface UniversalARViewerProps {
  id: string;
  type: string;
  title: string;
  brandColor: string;
  settings: Record<string, any>;
}

export default function UniversalARViewer({
  id,
  type,
  title,
  brandColor,
  settings: initialSettings,
}: UniversalARViewerProps) {
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const [settings, setSettings] = useState(initialSettings);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [insidePortal, setInsidePortal] = useState(false);
  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [wallFlatMode, setWallFlatMode] = useState(type === 'ar_photo');
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });

  // Gyroscope 3D parallax (disabled in Wall-Flat mode so artwork sits flush on walls)
  useEffect(() => {
    if (wallFlatMode) {
      setTilt({ x: 0, y: 0 });
      return;
    }
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      const rotY = Math.max(-16, Math.min(16, (e.gamma || 0) * 0.4));
      const rotX = Math.max(-10, Math.min(10, ((e.beta || 45) - 45) * 0.25));
      setTilt({ x: rotX, y: rotY });
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [wallFlatMode]);

  // Poll live data for ar_data
  useEffect(() => {
    if (type !== 'ar_data') return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/ar-codes/${id}`);
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setSettings(JSON.parse(data.settings));
          }
        }
      } catch {
        // ignore transient polling error
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [id, type]);

  const toggleCamera = async () => {
    if (isCameraActive) {
      if (cameraVideoRef.current?.srcObject) {
        const stream = cameraVideoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((t) => t.stop());
        cameraVideoRef.current.srcObject = null;
      }
      setIsCameraActive(false);
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast.error('Camera AR requires HTTPS! Open the https:// link on your phone.');
        return;
      }
      try {
        if (
          typeof DeviceOrientationEvent !== 'undefined' &&
          typeof (DeviceOrientationEvent as any).requestPermission === 'function'
        ) {
          (DeviceOrientationEvent as any).requestPermission().catch(() => {});
        }
        const preferredFacing = type === 'ar_face_filter' ? 'user' : 'environment';
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: preferredFacing } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch(() => {});
        }
        setIsCameraActive(true);
        setIsFullscreen(true);
        document.documentElement.requestFullscreen?.().catch(() => {});
        toast.success('Live AR Camera Active!');
      } catch (err: any) {
        toast.error(`Camera error: ${err?.message || 'Permission denied'}`);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    dragStart.current = { x: e.clientX - position.x, y: e.clientY - position.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const nextX = e.clientX - dragStart.current.x;
    const nextY = e.clientY - dragStart.current.y;
    setPosition({ x: nextX, y: nextY });
    if (!wallFlatMode) {
      setTilt({ x: 0, y: Math.max(-14, Math.min(14, nextX * 0.08)) });
    }
  };

  const handlePointerUp = () => setIsDragging(false);

  const resetTransform = () => {
    setPosition({ x: 0, y: 0 });
    setScale(1.0);
    setTilt({ x: 0, y: 0 });
  };

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (next) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const renderARContent = () => {
    if (type === 'ar_text') {
      const text = settings.text || title;
      const color = settings.color || brandColor;
      const glow = settings.glow ?? true;
      const font = settings.font || 'bold';
      return (
        <div
          className={`px-6 py-4 text-4xl sm:text-6xl font-extrabold uppercase text-center select-none ${
            font === 'serif' ? 'font-serif' : font === 'mono' ? 'font-mono tracking-widest' : 'font-sans'
          }`}
          style={{
            color,
            textShadow: glow
              ? `0 2px 0 #fff, 0 4px 0 #bbb, 0 6px 0 #777, 0 8px 0 #444, 0 12px 24px rgba(0,0,0,0.7), 0 0 32px ${color}`
              : '0 2px 0 #fff, 0 4px 0 #888, 0 6px 0 #444, 0 12px 20px rgba(0,0,0,0.6)',
          }}
        >
          {text}
        </div>
      );
    }

    if (type === 'ar_photo') {
      const photoUrl =
        settings.photoUrl ||
        'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=800&auto=format&fit=crop';
      const isBorderless = settings.frameStyle === 'borderless' || settings.frameWidth === 0;
      const frameWidth = settings.frameWidth ?? 20;
      const frameColor =
        settings.frameStyle === 'gold-ornate'
          ? '#d97706'
          : settings.frameStyle === 'minimal-white'
          ? '#ffffff'
          : settings.frameStyle === 'floating-glass'
          ? 'rgba(255,255,255,0.4)'
          : '#111827';
      return (
        <div
          className={`overflow-hidden ${isBorderless ? '' : 'rounded-lg shadow-2xl'}`}
          style={{
            border: isBorderless
              ? 'none'
              : `${Math.max(6, Math.round(frameWidth / 2))}px solid ${frameColor}`,
            boxShadow: isBorderless ? 'none' : '0 25px 50px rgba(0,0,0,0.75)',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl}
            alt={title}
            className="w-64 sm:w-80 max-h-[60dvh] object-contain"
            style={{
              filter: isBorderless ? 'drop-shadow(0 12px 24px rgba(0,0,0,0.55))' : 'none',
            }}
          />
        </div>
      );
    }

    if (type === 'ar_portal') {
      const panoramaUrl =
        settings.panoramaUrl ||
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop';
      if (insidePortal) {
        return (
          <div className="fixed inset-0 z-[110] bg-black flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={panoramaUrl} alt={title} className="w-full h-full object-cover" />
            <button
              onClick={() => setInsidePortal(false)}
              className="absolute top-6 right-6 px-4 py-2.5 rounded-xl bg-dark-950/80 text-white text-xs font-bold border border-white/20 backdrop-blur-md"
            >
              Exit 360° Portal
            </button>
          </div>
        );
      }
      return (
        <div className="flex flex-col items-center">
          <div
            onClick={() => setInsidePortal(true)}
            className="w-52 h-72 sm:w-64 sm:h-80 rounded-t-full border-4 overflow-hidden shadow-2xl relative cursor-pointer group"
            style={{
              borderColor: brandColor,
              boxShadow: `0 0 40px ${brandColor}66`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={panoramaUrl}
              alt={title}
              className="w-full h-full object-cover scale-125 group-hover:scale-150 transition-transform duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex flex-col items-center justify-end p-4">
              <DoorOpen className="w-5 h-5 text-white mb-1" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Tap to Enter Portal
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (type === 'ar_face_filter') {
      const filterId = settings.filterId || 'sunglasses-neon';
      const Icon =
        filterId === 'golden-crown'
          ? Crown
          : filterId === 'sparkle-glam'
          ? Star
          : filterId === 'masquerade'
          ? Smile
          : Glasses;
      return (
        <div className="flex flex-col items-center pointer-events-none">
          <div
            className="w-36 h-36 rounded-3xl flex items-center justify-center shadow-2xl border-2 border-white/30 backdrop-blur-sm"
            style={{ backgroundColor: `${brandColor}44` }}
          >
            <Icon className="w-20 h-20 text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.8)]" />
          </div>
          <span className="mt-2 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-semibold backdrop-blur-md">
            {title}
          </span>
        </div>
      );
    }

    if (type === 'ar_data') {
      const fields: { key: string; value: string }[] = settings.dataFields || [
        { key: 'Status', value: 'Active' },
        { key: 'Signal', value: 'Live Sync' },
      ];
      return (
        <div className="w-72 sm:w-80 rounded-2xl bg-dark-950/85 backdrop-blur-xl border border-white/20 p-5 shadow-2xl text-left">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5 mb-3">
            <span className="text-xs font-bold text-white flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              {title}
            </span>
            <span className="text-[10px] font-mono text-sky-400">LIVE</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {fields.map((f, i) => (
              <div key={i} className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                <div className="text-[10px] text-dark-300 uppercase">{f.key}</div>
                <div className="text-sm font-bold text-white font-mono mt-0.5">{f.value}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // ar_splat or fallback
    return (
      <div className="flex flex-col items-center text-center p-6">
        <div
          className="w-40 h-40 rounded-full border-4 border-dashed flex items-center justify-center animate-spin"
          style={{ borderColor: brandColor, animationDuration: '12s' }}
        >
          <Sparkles className="w-14 h-14 text-white" />
        </div>
        <div className="mt-4 px-4 py-1.5 rounded-full bg-black/60 text-white text-sm font-bold backdrop-blur-md">
          {title}
        </div>
      </div>
    );
  };

  return (
    <div
      className={
        isFullscreen || isCameraActive
          ? 'fixed inset-0 z-[100] w-screen h-[100dvh] overflow-hidden select-none bg-black flex flex-col items-center justify-end'
          : 'relative w-full h-full min-h-[520px] lg:min-h-[650px] rounded-3xl overflow-hidden select-none bg-dark-950 flex flex-col items-center justify-end'
      }
    >
      {/* Live Camera Video (keep mounted without display:none for iOS Safari) */}
      <video
        ref={cameraVideoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover z-0 transition-opacity duration-200 ${
          isCameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* 3D Studio Backdrop */}
      {!isCameraActive && (
        <div className="absolute inset-0 z-0 bg-gradient-to-b from-dark-950 via-dark-900 to-dark-950 flex items-center justify-center overflow-hidden">
          <div
            className="absolute bottom-0 w-[200%] h-96 opacity-40 pointer-events-none"
            style={{
              backgroundImage: `linear-gradient(to right, ${brandColor}33 1px, transparent 1px), linear-gradient(to bottom, ${brandColor}33 1px, transparent 1px)`,
              backgroundSize: '40px 40px',
              transform: 'perspective(400px) rotateX(65deg) translateY(120px)',
            }}
          />
          <div className="absolute top-5 left-5 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md text-xs font-semibold text-white border border-white/10">
            <Sparkles className="w-3.5 h-3.5 text-accent-400" />
            <span className="capitalize">{type.replace(/_/g, ' ')} AR Mode</span>
          </div>
        </div>
      )}

      {/* Interactive 3D Object Container (avoid preserve-3d over <video> for iOS Safari WebKit) */}
      <div
        className={`relative z-20 w-full h-full flex justify-center cursor-grab active:cursor-grabbing touch-none ${
          type === 'ar_portal' ? 'items-end pb-16' : 'items-center pb-14'
        }`}
        style={{ perspective: '950px', WebkitTransform: 'translateZ(2px)' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <div
          style={{
            transform: `translate3d(${position.x}px, ${position.y}px, 2px) scale(${scale}) rotateY(${tilt.y}deg) rotateX(${tilt.x}deg)`,
            transformOrigin: type === 'ar_portal' ? 'bottom center' : 'center center',
            transition: isDragging ? 'none' : 'transform 0.12s ease-out',
          }}
          className="relative flex flex-col items-center"
        >
          {renderARContent()}
          {type === 'ar_portal' && (
            <div className="w-48 h-6 -mt-2 rounded-full bg-black/70 blur-md pointer-events-none" />
          )}
        </div>
      </div>

      {/* Bottom Floating HUD */}
      <div className="absolute bottom-3 inset-x-3 sm:inset-x-6 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleCamera}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs shadow-xl backdrop-blur-md transition-all ${
              isCameraActive
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-white text-dark-900 hover:bg-dark-100'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>{isCameraActive ? 'Exit AR' : 'View in Room (AR Camera)'}</span>
          </button>

          <button
            onClick={resetTransform}
            title="Reset Position & Scale"
            className="p-2 rounded-xl bg-dark-900/75 backdrop-blur-md text-white hover:bg-dark-800 border border-white/10"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-2 rounded-xl bg-dark-900/75 backdrop-blur-md text-white hover:bg-dark-800 border border-white/10"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => setWallFlatMode(!wallFlatMode)}
            className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold backdrop-blur-md border transition-colors ${
              wallFlatMode
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-dark-900/75 text-dark-300 border-white/10'
            }`}
          >
            {wallFlatMode ? 'Flat (Wall)' : '3D Tilt'}
          </button>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-dark-900/75 backdrop-blur-md border border-white/10 text-white text-xs">
          <span>Size:</span>
          <input
            type="range"
            min="0.5"
            max="1.8"
            step="0.05"
            value={scale}
            onChange={(e) => setScale(parseFloat(e.target.value))}
            className="w-20 sm:w-28 accent-emerald-500 cursor-pointer"
          />
          <span className="font-mono text-[11px] w-8">{Math.round(scale * 100)}%</span>
        </div>
      </div>

      <div className="absolute top-4 right-4 hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-dark-900/70 backdrop-blur-md text-[11px] text-dark-300 pointer-events-none">
        <Move className="w-3 h-3 text-accent-400" />
        <span>Drag to place • Tilt phone for 3D depth</span>
      </div>
    </div>
  );
}
