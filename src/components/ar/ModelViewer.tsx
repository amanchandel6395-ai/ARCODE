'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { RotateCw, Sun, Maximize2, Smartphone, AlertCircle, RefreshCw } from 'lucide-react';

const MODEL_VIEWER_CDN = 'https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js';

interface ModelViewerProps {
  src: string;
  iosSrc?: string | null;
  poster?: string;
  alt?: string;
  autoRotate?: boolean;
  cameraControls?: boolean;
  shadowIntensity?: number;
  exposure?: number;
  arModes?: string;
  arPlacement?: 'floor' | 'wall';
  className?: string;
  onARClick?: () => void;
}

export default function ModelViewer({
  src,
  iosSrc,
  poster,
  alt = 'Augmented Reality 3D Model',
  autoRotate = true,
  cameraControls = true,
  shadowIntensity = 1,
  exposure = 1,
  arModes = 'webxr scene-viewer quick-look',
  arPlacement = 'floor',
  className = 'w-full h-full min-h-[400px]',
  onARClick,
}: ModelViewerProps) {
  const viewerRef = useRef<any>(null);
  const [scriptDefined, setScriptDefined] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRotating, setIsRotating] = useState(autoRotate);
  const [currentExposure, setCurrentExposure] = useState(exposure);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(/iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

    let cancelled = false;
    if (typeof window !== 'undefined' && window.customElements) {
      if (window.customElements.get('model-viewer')) {
        setScriptDefined(true);
      } else {
        // Ensure module script loads even across client transitions
        if (!document.querySelector(`script[src="${MODEL_VIEWER_CDN}"]`)) {
          const s = document.createElement('script');
          s.type = 'module';
          s.src = MODEL_VIEWER_CDN;
          s.async = true;
          document.head.appendChild(s);
        }
        window.customElements.whenDefined('model-viewer').then(() => {
          if (!cancelled) setScriptDefined(true);
        });
      }
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setModelLoaded(false);
    setLoadError(null);
    const el = viewerRef.current as HTMLElement | null;
    if (!el) return;

    const handleLoad = () => {
      setModelLoaded(true);
      setLoadError(null);
    };
    const handleError = () => {
      setLoadError('Could not load 3D GLB model. Try downloading or regenerating.');
    };

    el.addEventListener('load', handleLoad);
    el.addEventListener('error', handleError);
    if ((el as any).loaded) {
      setModelLoaded(true);
    }
    return () => {
      el.removeEventListener('load', handleLoad);
      el.removeEventListener('error', handleError);
    };
  }, [src, scriptDefined]);

  const handleToggleRotate = () => {
    if (viewerRef.current) {
      viewerRef.current.autoRotate = !viewerRef.current.autoRotate;
      setIsRotating(viewerRef.current.autoRotate);
    }
  };

  const handleResetCamera = () => {
    if (viewerRef.current) {
      viewerRef.current.resetTurntable?.();
      viewerRef.current.cameraOrbit = '0deg 75deg 105%';
    }
  };

  const handleExposureChange = () => {
    const nextExposure = currentExposure >= 2 ? 0.5 : currentExposure + 0.5;
    setCurrentExposure(nextExposure);
    if (viewerRef.current) {
      viewerRef.current.exposure = nextExposure;
    }
  };

  return (
    <>
      <Script
        type="module"
        src={MODEL_VIEWER_CDN}
        strategy="afterInteractive"
        onLoad={() => setScriptDefined(true)}
      />

      <div className={`relative rounded-2xl overflow-hidden bg-gradient-to-b from-slate-100 to-slate-200 flex items-center justify-center ${className}`}>
        {/* @ts-ignore custom element */}
        <model-viewer
          ref={viewerRef}
          src={src}
          ios-src={iosSrc}
          poster={poster}
          alt={alt}
          auto-rotate={isRotating ? '' : null}
          camera-controls={cameraControls ? '' : null}
          camera-orbit="0deg 78deg 105%"
          shadow-intensity={Math.max(1.55, shadowIntensity)}
          shadow-softness="0.38"
          bounds="tight"
          enable-pan
          tone-mapping="aces"
          environment-image="neutral"
          exposure={currentExposure}
          ar
          ar-modes={arModes}
          ar-scale="auto"
          ar-placement={arPlacement}
          loading="eager"
          reveal="auto"
          className="w-full h-full cursor-grab active:cursor-grabbing"
          style={{ width: '100%', height: '100%' }}
        >
          {/* Custom AR activation button slot */}
          <button
            slot="ar-button"
            onClick={onARClick}
            className="absolute bottom-6 right-6 z-20 flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-700 text-white font-semibold shadow-xl shadow-primary-600/30 hover:scale-105 active:scale-95 transition-all"
          >
            <Smartphone className="w-5 h-5" />
            <span>View in Your Space (AR)</span>
          </button>

          <div className="absolute top-4 right-4 z-20 flex items-center gap-1.5 p-1 rounded-xl bg-white/80 backdrop-blur-md shadow-md border border-white/40">
            <span className="hidden sm:inline px-2 py-1 rounded-lg bg-dark-900/10 text-[10px] font-bold text-dark-700">
              {arPlacement === 'wall' ? 'Wall Mount' : 'Floor Touch'}
            </span>
            <button
              onClick={handleToggleRotate}
              title={isRotating ? 'Pause Rotation' : 'Auto Rotate'}
              className={`p-2 rounded-lg text-dark-700 hover:bg-dark-100 transition-colors ${isRotating ? 'text-primary-600 bg-primary-50' : ''}`}
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              onClick={handleExposureChange}
              title="Toggle Lighting"
              className="p-2 rounded-lg text-dark-700 hover:bg-dark-100 transition-colors"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              onClick={handleResetCamera}
              title="Reset View"
              className="p-2 rounded-lg text-dark-700 hover:bg-dark-100 transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        {/* @ts-ignore custom element */}
        </model-viewer>

        {!modelLoaded && !loadError && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-100/80 text-slate-600 text-xs font-medium">
            <RefreshCw className="w-5 h-5 animate-spin text-primary-600" />
            <span>{scriptDefined ? 'Loading 3D GLB mesh...' : 'Initializing WebAR 3D Engine...'}</span>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-900/90 text-rose-200 p-6 text-center text-xs">
            <AlertCircle className="w-6 h-6 text-rose-400" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Desktop Helper Notice */}
        {!isMobile && modelLoaded && (
          <div className="absolute bottom-4 left-4 z-10 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-dark-900/60 backdrop-blur-sm text-white text-xs">
            <span className="w-2 h-2 rounded-full bg-accent-400 animate-pulse" />
            Drag to rotate • Scroll to zoom
          </div>
        )}
      </div>
    </>
  );
}
