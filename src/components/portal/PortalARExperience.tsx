'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Download,
  Box,
  MessageSquare,
  Move,
  Lock,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Minimize2,
  Video,
  Aperture,
  Circle,
  Square,
} from 'lucide-react';
import {
  captureARPhoto,
  startARVideoRecording,
  type ARSavedMedia,
  type ARVideoRecorderHandle,
} from '@/lib/ar-capture';
import {
  type CharacterAnimState,
  type PortalEffectMode,
  type PortalExperienceDTO,
  type VisemeCue,
  parsePortalConfig,
} from '@/lib/portal-types';
import { detectARCapabilities, type CapabilityReport } from '@/lib/portal/capabilities';
import { buildBuiltinPresenterCharacter, type CharacterController } from '@/lib/portal/character-rig';
import { buildPhotoCharacterRig } from '@/lib/portal/photo-character-rig';
import { loadGltfCharacter } from '@/lib/portal/gltf-character';
import { createPortalStage, type PortalStage } from '@/lib/portal/portal-renderer';
import { createSpatialVideoCharacter, type SpatialVideoCharacter } from '@/lib/portal/video-billboard';
import { LipSyncEngine } from '@/lib/portal/lip-sync';
import {
  compileMindTargetFromImageUrl,
  createMindARSession,
  type CustomMindARSession,
  type FreeMovePose,
} from '@/lib/portal/tracking-engine';

interface Props {
  experience: PortalExperienceDTO;
  initialMode?: 'auto' | 'preview' | 'scan';
  fullscreenDefault?: boolean;
}

export default function PortalARExperience({
  experience,
  initialMode = 'auto',
  fullscreenDefault = false,
}: Props) {
  const hostWrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const config = useMemo(() => parsePortalConfig(experience.portalConfig), [experience.portalConfig]);
  const posterW = Math.max(0.2, (experience.posterWidthCm || 60) / 100);
  const posterH = Math.max(0.2, (experience.posterHeightCm || 90) / 100);
  const hasHybridVideo =
    experience.characterMode !== 'video_avatar' && Boolean(experience.characterVideoUrl);
  const hasStageOneClimb =
    experience.characterMode !== 'video_avatar' && Boolean(config.climbVideoUrl);

  const [capabilities, setCapabilities] = useState<CapabilityReport | null>(null);
  const capabilitiesRef = useRef<CapabilityReport | null>(null);
  const mutedRef = useRef(false);

  const [activeMode, setActiveMode] = useState<'loading' | 'mindar' | 'webxr' | 'preview'>('loading');
  const [fullscreen, setFullscreen] = useState(fullscreenDefault);
  const [animState, setAnimState] = useState<CharacterAnimState>('LOADING');
  const [videoStageActive, setVideoStageActive] = useState(false);
  const [loadPct, setLoadPct] = useState(10);
  const [muted, setMuted] = useState(false);
  const [needsSoundTap, setNeedsSoundTap] = useState(false);
  const [paused, setPaused] = useState(false);
  const [floorY, setFloorY] = useState(config.manualFloorY);
  const [showCalibration, setShowCalibration] = useState(false);
  const [xrWaitingTap, setXrWaitingTap] = useState(false);
  const [freeMove, setFreeMove] = useState(false);
  const [freePose, setFreePose] = useState<FreeMovePose>({ x: 0, y: -0.42, z: 0, scale: 1.0, rotY: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [savedMedia, setSavedMedia] = useState<ARSavedMedia | null>(null);
  const recorderRef = useRef<ARVideoRecorderHandle | null>(null);

  const lipSyncRef = useRef<LipSyncEngine | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const spatialVideoRef = useRef<SpatialVideoCharacter | null>(null);
  const videoBlendRef = useRef(0);
  const videoStageActiveRef = useRef(false);
  const mindSessionRef = useRef<CustomMindARSession | null>(null);
  const portalStageRef = useRef<PortalStage | null>(null);
  const portalRootRef = useRef<THREE.Group | null>(null);
  const stateRef = useRef<CharacterAnimState>('LOADING');
  const pausedRef = useRef(false);
  const floorYRef = useRef(config.manualFloorY);
  const freeMoveRef = useRef(false);
  const freePoseRef = useRef<FreeMovePose>({ x: 0, y: -0.42, z: 0, scale: 1.0, rotY: 0 });
  const gyroBaseRef = useRef<{ alpha: number; beta: number } | null>(null);
  const gyroOffsetRef = useRef<{ dx: number; dy: number; rotY: number }>({ dx: 0, dy: 0, rotY: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchBaseRef = useRef<{ dist: number; angle: number; scale: number; rotY: number } | null>(null);
  const timelineClockRef = useRef(0);
  const speechStartedRef = useRef(false);
  const startTimeRef = useRef(Date.now());
  const startWebXRSessFnRef = useRef<(() => Promise<void>) | null>(null);

  const logAnalytics = useCallback(
    (event: string, extra?: Record<string, unknown>) => {
      if (!experience.id || experience.id === 'preview') return;
      fetch(`/api/portal-experiences/${experience.id}/analytics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event,
          capabilityLevel: capabilitiesRef.current?.level,
          device: capabilitiesRef.current?.deviceSummary,
          ...extra,
        }),
      }).catch(() => {});
    },
    [experience.id]
  );

  const setMachineState = useCallback((next: CharacterAnimState) => {
    stateRef.current = next;
    setAnimState(next);
  }, []);

  const syncVideoAudio = useCallback((shouldUnmute: boolean) => {
    const v = videoElRef.current;
    if (!v) return;
    v.muted = !shouldUnmute;
    v.volume = Math.max(0, Math.min(1, experience.audioVolume ?? 1.0));
    if (shouldUnmute) {
      v.play().then(() => setNeedsSoundTap(false)).catch(() => setNeedsSoundTap(true));
    }
  }, [experience.audioVolume]);

  const triggerSpeech = useCallback(() => {
    const lip = lipSyncRef.current;
    if (experience.characterMode === 'video_avatar') {
      syncVideoAudio(!mutedRef.current);
      speechStartedRef.current = true;
      return;
    }
    const videoCarriesSpeech = config.videoHasSpeech !== false;
    if (hasHybridVideo) {
      if (videoElRef.current) {
        videoElRef.current.currentTime = 0;
      }
      if (videoCarriesSpeech) {
        syncVideoAudio(!mutedRef.current);
        speechStartedRef.current = true;
        return;
      }
      if (videoElRef.current) {
        videoElRef.current.muted = true;
        videoElRef.current.play().catch(() => {});
      }
    }
    if (!lip) return;
    speechStartedRef.current = true;
    if (experience.audioUrl) {
      lip.startAudioFile(experience.audioUrl);
    } else if (experience.ttsText) {
      lip.startTTS(experience.ttsText, experience.ttsLang || 'hi-IN');
    }
  }, [experience.audioUrl, experience.ttsText, experience.ttsLang, experience.characterMode, hasHybridVideo, config.videoHasSpeech, syncVideoAudio]);

  const restartSequence = useCallback(() => {
    lipSyncRef.current?.stop();
    speechStartedRef.current = false;
    timelineClockRef.current = 0;
    videoBlendRef.current = 0;
    videoStageActiveRef.current = false;
    setVideoStageActive(false);
    pausedRef.current = false;
    setPaused(false);
    portalStageRef.current?.setDoorwayVisible(true);
    const v = videoElRef.current;
    if (v) {
      v.pause();
      v.currentTime = 0;
      if (experience.characterMode === 'video_avatar') {
        v.play().catch(() => {});
      }
    }
    if (freeMoveRef.current) {
      freeMoveRef.current = false;
      setFreeMove(false);
      gyroBaseRef.current = null;
      if (mindSessionRef.current && portalRootRef.current) {
        mindSessionRef.current.reattachToPoster(portalRootRef.current);
      }
    }
    setMachineState('POSTER_DETECTED');
  }, [setMachineState, experience.characterMode]);

  const enableFreeMove = useCallback((showDoorway = false) => {
    if (!freeMoveRef.current) {
      let nextPose = freePoseRef.current;
      if (mindSessionRef.current && portalStageRef.current && mindSessionRef.current.isTargetVisible()) {
        nextPose = mindSessionRef.current.captureAnchoredPose(
          portalStageRef.current.characterAnchor,
          freePoseRef.current
        );
        freePoseRef.current = nextPose;
        setFreePose(nextPose);
      }
      freeMoveRef.current = true;
      gyroBaseRef.current = null;
      gyroOffsetRef.current = { dx: 0, dy: 0, rotY: 0 };
      setFreeMove(true);
      if (mindSessionRef.current && portalRootRef.current) {
        mindSessionRef.current.detachToFreeMove(portalRootRef.current, nextPose);
      }
    }
    portalStageRef.current?.setDoorwayVisible(showDoorway);
  }, []);

  const launchInKhaliSpace = useCallback(() => {
    lipSyncRef.current?.stop();
    speechStartedRef.current = false;
    timelineClockRef.current = 0;
    videoBlendRef.current = 0;
    videoStageActiveRef.current = false;
    setVideoStageActive(false);
    pausedRef.current = false;
    setPaused(false);
    const defaultPose: FreeMovePose = { x: 0, y: -0.42, z: 0, scale: 1.0, rotY: 0 };
    freePoseRef.current = defaultPose;
    setFreePose(defaultPose);
    freeMoveRef.current = true;
    gyroBaseRef.current = null;
    gyroOffsetRef.current = { dx: 0, dy: 0, rotY: 0 };
    setFreeMove(true);
    portalStageRef.current?.setDoorwayVisible(true);
    if (mindSessionRef.current && portalRootRef.current) {
      mindSessionRef.current.detachToFreeMove(portalRootRef.current, defaultPose);
    }
    // Unlock audio immediately inside user tap gesture
    const v = videoElRef.current;
    if (v) {
      const useNativeVideoAudio =
        experience.characterMode === 'video_avatar' || config.videoHasSpeech !== false;
      v.muted = !useNativeVideoAudio || mutedRef.current;
      v.play()
        .then(() => {
          if (hasHybridVideo) v.pause();
          if (useNativeVideoAudio) setNeedsSoundTap(false);
        })
        .catch(() => {});
    }
    setMachineState('POSTER_DETECTED');
  }, [hasHybridVideo, experience.characterMode, config.videoHasSpeech, setMachineState]);

  const speakNow = useCallback(() => {
    if (activeMode === 'mindar' && !freeMoveRef.current && !mindSessionRef.current?.isTargetVisible()) {
      enableFreeMove(false);
    }
    lipSyncRef.current?.stop();
    speechStartedRef.current = false;
    const entryDur = Math.max(1.5, config.entryDurationSec || 3.2);
    timelineClockRef.current = 2.0 + entryDur;
    setMuted(false);
    mutedRef.current = false;
    setMachineState('SPEAKING');
    triggerSpeech();
    const v = videoElRef.current;
    const useNativeVideoAudio =
      experience.characterMode === 'video_avatar' || config.videoHasSpeech !== false;
    if (v && useNativeVideoAudio) {
      v.muted = false;
      v.play().then(() => setNeedsSoundTap(false)).catch(() => setNeedsSoundTap(true));
    }
  }, [activeMode, config.entryDurationSec, config.videoHasSpeech, experience.characterMode, enableFreeMove, setMachineState, triggerSpeech]);

  const snapBackToPoster = useCallback(() => {
    freeMoveRef.current = false;
    gyroBaseRef.current = null;
    gyroOffsetRef.current = { dx: 0, dy: 0, rotY: 0 };
    setFreeMove(false);
    portalStageRef.current?.setDoorwayVisible(true);
    if (mindSessionRef.current && portalRootRef.current) {
      mindSessionRef.current.reattachToPoster(portalRootRef.current);
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(() => {
    setFullscreen((prev) => {
      const next = !prev;
      const el = hostWrapperRef.current;
      if (next && el?.requestFullscreen && !document.fullscreenElement) {
        el.requestFullscreen().catch(() => {});
      } else if (!next && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      lipSyncRef.current?.pause();
      videoElRef.current?.pause();
    } else {
      lipSyncRef.current?.resume();
      videoElRef.current?.play().catch(() => {});
    }
  }, [paused]);

  useEffect(() => {
    mutedRef.current = muted;
    lipSyncRef.current?.setMuted(muted);
    const useNativeVideoAudio =
      experience.characterMode === 'video_avatar' || config.videoHasSpeech !== false;
    if (useNativeVideoAudio) {
      syncVideoAudio(!muted);
    }
  }, [muted, syncVideoAudio, experience.characterMode, config.videoHasSpeech]);

  useEffect(() => {
    floorYRef.current = floorY;
  }, [floorY]);

  useEffect(() => {
    freePoseRef.current = freePose;
    if (freeMoveRef.current && mindSessionRef.current) {
      mindSessionRef.current.updateFreeMovePose({
        ...freePose,
        x: freePose.x + gyroOffsetRef.current.dx,
        y: freePose.y + gyroOffsetRef.current.dy,
      });
    }
  }, [freePose]);

  useEffect(() => {
    if (!freeMove || activeMode !== 'mindar') return;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null) return;
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { alpha: e.alpha, beta: e.beta };
        return;
      }
      let dAlpha = e.alpha - gyroBaseRef.current.alpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const dBeta = Math.max(-28, Math.min(28, e.beta - gyroBaseRef.current.beta));
      const clampedAlpha = Math.max(-35, Math.min(35, dAlpha));

      const targetDx = Math.sin((clampedAlpha * Math.PI) / 180) * 0.65;
      const targetDy = -Math.sin((dBeta * Math.PI) / 180) * 0.45;
      gyroOffsetRef.current.dx += (targetDx - gyroOffsetRef.current.dx) * 0.22;
      gyroOffsetRef.current.dy += (targetDy - gyroOffsetRef.current.dy) * 0.22;

      mindSessionRef.current?.updateFreeMovePose({
        ...freePoseRef.current,
        x: freePoseRef.current.x + gyroOffsetRef.current.dx,
        y: freePoseRef.current.y + gyroOffsetRef.current.dy,
      });
    };
    window.addEventListener('deviceorientation', onOrient, true);
    return () => window.removeEventListener('deviceorientation', onOrient, true);
  }, [freeMove, activeMode]);

  useEffect(() => {
    let cancelled = false;
    detectARCapabilities().then((rep) => {
      if (cancelled) return;
      capabilitiesRef.current = rep;
      setCapabilities(rep);
      if (initialMode === 'preview') {
        setActiveMode('preview');
      } else if ((initialMode === 'scan' || rep.isAndroid || rep.isIOS) && rep.supportsCamera) {
        setActiveMode('mindar');
      } else if (rep.level === 'level_1_spatial') {
        setActiveMode('webxr');
      } else if (rep.level === 'level_2_image' && rep.supportsCamera) {
        setActiveMode('mindar');
      } else {
        setActiveMode('preview');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialMode]);

  useEffect(() => {
    if (activeMode === 'loading' || !containerRef.current) return;

    const container = containerRef.current;
    let disposed = false;
    let rafId = 0;
    let mindSession: CustomMindARSession | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let xrSession: XRSession | null = null;
    let character: CharacterController | null = null;
    let spatialVideo: SpatialVideoCharacter | null = null;
    let videoEl: HTMLVideoElement | null = null;
    let activeCameraRef: THREE.Camera | null = null;

    let visemes: VisemeCue[] | null = null;
    if (experience.visemeTimeline) {
      try {
        visemes = JSON.parse(experience.visemeTimeline);
      } catch {
        visemes = null;
      }
    }

    const lipSync = new LipSyncEngine({
      visemes,
      volume: experience.audioVolume ?? 1.0,
      onComplete: () => {
        setMachineState('COMPLETED');
        logAnalytics('speech_complete');
      },
    });
    lipSyncRef.current = lipSync;

    const effectiveEffect: PortalEffectMode =
      experience.portalEffect === 'invisible' && hasHybridVideo
        ? 'golden_billboard'
        : ((experience.portalEffect as PortalEffectMode) || 'golden_billboard');

    const portalStage = createPortalStage(posterW, posterH, effectiveEffect, config);
    portalStageRef.current = portalStage;
    portalRootRef.current = portalStage.portalGroup;
    const doorwayVisuals = portalStage.portalGroup.getObjectByName('PortalDoorwayVisuals');
    videoBlendRef.current = 0;
    videoStageActiveRef.current = false;
    setVideoStageActive(false);

    let climbVideoChar: SpatialVideoCharacter | null = null;
    const loadCharacter = async () => {
      setLoadPct(35);
      const stageOneClimbUrl = config.climbVideoUrl;
      if (experience.characterMode === 'video_avatar' && experience.characterVideoUrl) {
        spatialVideo = createSpatialVideoCharacter({
          videoUrl: experience.characterVideoUrl,
          heightMeters: experience.characterHeightM || 1.72,
          chromaKey: experience.videoChromaKey,
          chromaColor: config.chromaColor || '#00ff00',
          loop: true,
          preserveFrameAlignment: Boolean(config.preserveFrameAlignment),
        });
        spatialVideoRef.current = spatialVideo;
        videoEl = spatialVideo.video;
        videoElRef.current = videoEl;
        const vidRoot = spatialVideo.root;
        const dummyMixer = new THREE.AnimationMixer(vidRoot);
        character = {
          root: vidRoot,
          mixer: dummyMixer,
          actions: {},
          materials: [spatialVideo.material],
          update: () => {
            spatialVideo?.ensureCalibrated();
            if (activeCameraRef) {
              spatialVideo?.faceCameraY(activeCameraRef, freeMoveRef.current ? freePoseRef.current.rotY : 0);
            }
          },
          playClip: () => {},
          setOpacity: (op) => spatialVideo?.setOpacity(op),
          dispose: () => {
            spatialVideo?.dispose();
          },
        };
        setLoadPct(90);
        return;
      }

      if (stageOneClimbUrl) {
        climbVideoChar = createSpatialVideoCharacter({
          videoUrl: stageOneClimbUrl,
          heightMeters: experience.characterHeightM || 1.72,
          chromaKey: experience.videoChromaKey,
          chromaColor: config.chromaColor || '#00ff00',
          loop: false,
        });
        const climbRoot = climbVideoChar.root;
        const dummyMixer = new THREE.AnimationMixer(climbRoot);
        character = {
          root: climbRoot,
          mixer: dummyMixer,
          actions: {},
          materials: [climbVideoChar.material],
          update: (_dt, st) => {
            climbVideoChar?.ensureCalibrated();
            if (
              (st === 'PORTAL_ACTIVATION' || st === 'EMERGENCE' || st === 'WALK_OUT') &&
              climbVideoChar &&
              climbVideoChar.video.paused &&
              !pausedRef.current
            ) {
              climbVideoChar.video.play().catch(() => {});
            }
          },
          playClip: () => {},
          setOpacity: (op) => climbVideoChar?.setOpacity(op),
          dispose: () => {
            climbVideoChar?.dispose();
          },
        };
      } else if (experience.characterMode === 'photo_rig' && experience.characterModelUrl) {
        character = await buildPhotoCharacterRig(
          experience.characterModelUrl,
          experience.characterHeightM || 1.72
        );
      } else if (
        experience.characterModelUrl &&
        !experience.characterModelUrl.startsWith('builtin://')
      ) {
        try {
          character = await loadGltfCharacter(
            experience.characterModelUrl,
            experience.characterHeightM || 1.72,
            (p) => setLoadPct(35 + Math.round(p * 0.55))
          );
        } catch {
          character = buildBuiltinPresenterCharacter(experience.characterHeightM || 1.72);
        }
      } else {
        character = buildBuiltinPresenterCharacter(experience.characterHeightM || 1.72);
      }

      // Attach preloaded Stage 2 Spatial Green-Screen AR Video so after walking out,
      // the emerged character seamlessly transitions into live chroma-keyed AR video!
      if (hasHybridVideo && experience.characterVideoUrl) {
        spatialVideo = createSpatialVideoCharacter({
          videoUrl: experience.characterVideoUrl,
          heightMeters: experience.characterHeightM || 1.72,
          chromaKey: experience.videoChromaKey,
          chromaColor: config.chromaColor || '#00ff00',
          loop: config.videoHasSpeech !== false,
        });
        spatialVideo.root.scale.multiplyScalar(experience.characterScale || 1.0);
        spatialVideo.setOpacity(0);
        spatialVideo.video.preload = 'auto';
        spatialVideo.video.load();
        spatialVideoRef.current = spatialVideo;
        videoEl = spatialVideo.video;
        videoElRef.current = videoEl;
        portalStage.characterAnchor.add(spatialVideo.root);
      }

      setLoadPct(90);
    };

    let previewPosterMat: THREE.ShaderMaterial | null = null;
    let khaliPosterMesh: THREE.Mesh | null = null;
    let khaliPosterMat: THREE.ShaderMaterial | null = null;
    let khaliPosterGeo: THREE.PlaneGeometry | null = null;
    let khaliPosterTex: THREE.Texture | null = null;
    let khaliBezelMesh: THREE.Mesh | null = null;
    let khaliBezelMat: THREE.ShaderMaterial | null = null;
    let khaliBezelGeo: THREE.PlaneGeometry | null = null;
    let khaliStandGroup: THREE.Group | null = null;
    let khaliLegGeo: THREE.BoxGeometry | null = null;
    let khaliLegMat: THREE.MeshStandardMaterial | null = null;
    let khaliFootGeo: THREE.CylinderGeometry | null = null;
    let khaliFootMat: THREE.MeshStandardMaterial | null = null;
    let reticleGeo: THREE.BufferGeometry | null = null;
    let reticleMat: THREE.MeshBasicMaterial | null = null;

    const getKhaliBillboardMetrics = () => {
      const cH = experience.characterHeightM || 1.72;
      const scale =
        posterW > posterH
          ? Math.max(1.0, Math.min(1.72 / Math.max(0.2, posterW), (cH * 0.72) / Math.max(0.2, posterH)))
          : Math.max(1.0, (cH * 0.72) / Math.max(0.2, posterH));
      const width = posterW * scale;
      const height = posterH * scale;
      const liftY = Math.max(0.56, height * 0.5 + 0.26);
      return { scale, width, height, liftY };
    };

    const advanceTimeline = (
      dt: number,
      worldAnchorGroup: THREE.Group | null
    ) => {
      if (!character) return;
      if (!pausedRef.current) {
        timelineClockRef.current += dt * (config.animationSpeed || 1.0);
      }

      const t = timelineClockRef.current;
      const isBillboardGlow = effectiveEffect === 'golden_billboard';
      const portalOpenEnd = isBillboardGlow ? 1.35 : 0.85;
      const entryDur = Math.max(1.4, Math.min(2.8, config.entryDurationSec || 2.6));
      const walkDistRaw = config.walkingDistanceM || 1.05;
      const dirRad = ((config.walkingDirectionDeg || 0) * Math.PI) / 180;
      const charH = experience.characterHeightM || 1.72;
      const isMindarPosterAnchored = activeMode === 'mindar' && !freeMoveRef.current;
      const khaliMetrics = getKhaliBillboardMetrics();
      const khaliBillScale = khaliMetrics.scale;
      const khaliBillH = khaliMetrics.height;
      const portalDoorH = portalStage.portalDoorSize.height;

      // Frame character cleanly inside the poster doorway initially, then scale naturally for poster vs room AR
      const insideScale = Math.min(1.0, (portalDoorH * 0.86) / Math.max(0.5, charH));
      const khaliInsideScale = Math.min(0.95, (portalDoorH * khaliBillScale * 0.86) / Math.max(0.5, charH));
      const mindarWalkHeightTarget =
        posterW > posterH
          ? Math.max(posterH * 0.90, Math.min(posterW * 0.54, posterH * 1.04))
          : posterH * 0.92;
      const emergedScale = isMindarPosterAnchored
        ? Math.min(0.95, mindarWalkHeightTarget / Math.max(0.5, charH))
        : 1.0;
      // Keep MindAR emergence tightly centered in front of the poster (+Z normal) so oblique camera angles never drift off-poster
      const effectiveWalkDist = isMindarPosterAnchored
        ? Math.min(0.21, Math.max(0.14, Math.min(posterW, posterH) * 0.48))
        : walkDistRaw;
      const effectiveFloorY = isMindarPosterAnchored
        ? Math.max(floorYRef.current, -posterH * 0.42)
        : floorYRef.current;

      if (stateRef.current === 'POSTER_DETECTED' && t > 0.22) {
        if (videoEl && experience.characterMode === 'video_avatar' && videoEl.readyState < 2) {
          videoEl.play().catch(() => {});
          return;
        }
        setMachineState('PORTAL_ACTIVATION');
        if (videoEl && experience.characterMode === 'video_avatar') {
          if (videoEl.currentTime > 0.35 || videoEl.paused) {
            videoEl.currentTime = 0;
          }
          syncVideoAudio(!mutedRef.current);
          if (videoEl.paused) {
            videoEl.muted = true;
            videoEl.play().catch(() => {});
          }
        }
      } else if (stateRef.current === 'PORTAL_ACTIVATION' && t > portalOpenEnd) {
        setMachineState('EMERGENCE');
      } else if (stateRef.current === 'EMERGENCE' && t > portalOpenEnd + entryDur * 0.45) {
        setMachineState('WALK_OUT');
      } else if (stateRef.current === 'WALK_OUT' && t > portalOpenEnd + entryDur) {
        setMachineState('WORLD_ANCHORED');
        logAnalytics('emergence_complete');
        if (worldAnchorGroup && portalStage.characterAnchor.parent !== worldAnchorGroup) {
          portalStage.characterAnchor.updateMatrixWorld(true);
          worldAnchorGroup.attach(portalStage.characterAnchor);
        }
      } else if (stateRef.current === 'WORLD_ANCHORED' && t > portalOpenEnd + entryDur + 0.4) {
        setMachineState('SPEAKING');
        if (!speechStartedRef.current) triggerSpeech();
      }

      const isPreserveFrameVideo =
        experience.characterMode === 'video_avatar' && Boolean(config.preserveFrameAlignment);

      const portalInsideY = -portalDoorH * 0.45;
      let zPos = isMindarPosterAnchored ? -0.05 : isBillboardGlow ? -0.34 : -0.38;
      let yPos = portalInsideY;
      let dynScale = insideScale;
      let clippingEnabled = !isPreserveFrameVideo && !hasStageOneClimb && !freeMoveRef.current;
      let activation = 0;
      let walkProgress = 0;

      if (stateRef.current === 'PORTAL_ACTIVATION') {
        activation = Math.min(1, (t - 0.22) / Math.max(0.3, portalOpenEnd - 0.22));
        const zStart = isMindarPosterAnchored ? -0.05 : isBillboardGlow ? -0.34 : -0.38;
        const zTarget = isMindarPosterAnchored ? -0.01 : isBillboardGlow ? -0.06 : -0.14;
        zPos = THREE.MathUtils.lerp(zStart, zTarget, activation);
        yPos = portalInsideY;
        dynScale = insideScale;
        clippingEnabled = !isPreserveFrameVideo && !hasStageOneClimb && zPos < (isMindarPosterAnchored ? 0.01 : 0.06);
      } else if (stateRef.current === 'EMERGENCE') {
        activation = 1;
        const p = Math.min(1, (t - portalOpenEnd) / (entryDur * 0.45));
        const zStart = isMindarPosterAnchored ? -0.01 : isBillboardGlow ? -0.06 : -0.14;
        const zMid = isMindarPosterAnchored ? effectiveWalkDist * 0.72 : Math.min(0.20, effectiveWalkDist * 0.65);
        zPos = THREE.MathUtils.lerp(zStart, zMid, p);
        const dropT = Math.max(0, (p - 0.18) / 0.82);
        // Parabolic vault/jump arc straight along the poster's +Z outward direction
        const jumpHeight = isMindarPosterAnchored ? Math.min(0.14, posterH * 0.36) : Math.min(0.16, posterH * 0.22);
        const jumpArc = Math.sin(p * Math.PI) * jumpHeight;
        yPos = THREE.MathUtils.lerp(portalInsideY, effectiveFloorY, dropT * 0.65) + jumpArc;
        dynScale = THREE.MathUtils.lerp(insideScale, THREE.MathUtils.lerp(insideScale, emergedScale, 0.7), p);
        clippingEnabled = !isPreserveFrameVideo && !hasStageOneClimb && zPos < (isMindarPosterAnchored ? 0.02 : 0.08);
      } else if (stateRef.current === 'WALK_OUT') {
        walkProgress = Math.min(1, (t - (portalOpenEnd + entryDur * 0.45)) / (entryDur * 0.55));
        activation = isBillboardGlow
          ? walkProgress < 0.35
            ? 1
            : Math.max(0, 1 - (walkProgress - 0.35) / 0.5)
          : 1;
        const zStart = isMindarPosterAnchored ? effectiveWalkDist * 0.72 : Math.min(0.20, effectiveWalkDist * 0.65);
        zPos = THREE.MathUtils.lerp(zStart, effectiveWalkDist, walkProgress);
        const yStart = THREE.MathUtils.lerp(portalInsideY, effectiveFloorY, 0.65);
        // Gentle landing settle after the jump
        const landHop = isMindarPosterAnchored ? Math.sin(Math.min(1, walkProgress * 1.4) * Math.PI) * (posterH * 0.06) * (1 - walkProgress) : 0;
        yPos = THREE.MathUtils.lerp(yStart, effectiveFloorY, walkProgress) + landHop;
        const sStart = THREE.MathUtils.lerp(insideScale, emergedScale, 0.7);
        dynScale = THREE.MathUtils.lerp(sStart, emergedScale, walkProgress);
        clippingEnabled = !isPreserveFrameVideo && !hasStageOneClimb && !freeMoveRef.current && zPos < (isMindarPosterAnchored ? 0.02 : 0.08);
      } else if (
        stateRef.current === 'WORLD_ANCHORED' ||
        stateRef.current === 'SPEAKING' ||
        stateRef.current === 'IDLE' ||
        stateRef.current === 'COMPLETED'
      ) {
        activation = isBillboardGlow ? 0 : 1;
        walkProgress = 1;
        zPos = freeMoveRef.current ? 0 : effectiveWalkDist;
        yPos = freeMoveRef.current ? 0 : effectiveFloorY;
        dynScale = emergedScale;
        clippingEnabled = false;
      }

      let shadowFloorY = freeMoveRef.current ? 0 : effectiveFloorY;
      let shadowCharZ = freeMoveRef.current ? 0 : Math.cos(dirRad) * Math.max(0.1, zPos);

      if (isPreserveFrameVideo) {
        const vidTime = videoEl?.currentTime ?? t;
        // Keep HUD state synced with actual video timestamp even on slow mobile frames
        if (vidTime >= 6.8 && stateRef.current !== 'SPEAKING' && stateRef.current !== 'COMPLETED') {
          setMachineState('SPEAKING');
          if (!speechStartedRef.current) triggerSpeech();
        } else if (vidTime >= 3.2 && vidTime < 6.8 && (stateRef.current === 'PORTAL_ACTIVATION' || stateRef.current === 'EMERGENCE')) {
          setMachineState('WALK_OUT');
        } else if (vidTime >= 1.3 && vidTime < 3.2 && stateRef.current === 'PORTAL_ACTIVATION') {
          setMachineState('EMERGENCE');
        }
        const showSceneBoard = freeMoveRef.current && vidTime < 5.6;
        const boardFade = vidTime < 4.2 ? 1.0 : Math.max(0, 1 - (vidTime - 4.2) / 1.4);
        if (khaliPosterMesh && khaliPosterMat) {
          khaliPosterMesh.visible = showSceneBoard;
          if (khaliBezelMesh) khaliBezelMesh.visible = showSceneBoard;
          khaliPosterMat.transparent = boardFade < 0.99;
          khaliPosterMat.opacity = boardFade;
          if (khaliBezelMat) {
            khaliBezelMat.transparent = boardFade < 0.99;
            khaliBezelMat.opacity = boardFade;
          }
        }
        portalStage.setDoorwayVisible(false);
        clippingEnabled = false;
        if (freeMoveRef.current) {
          portalStage.portalGroup.position.set(0, 0, 0);
          portalStage.characterAnchor.position.set(0, 0, 0);
          portalStage.characterAnchor.rotation.y = 0;
          portalStage.characterAnchor.scale.setScalar(1.0);
          shadowFloorY = 0;
          shadowCharZ = 0;
        } else {
          const billRatio = config.khaliBackdropRect?.h || 0.7889;
          const mindScaleBase = (posterH * 0.74) / (Math.max(0.5, charH) * billRatio);
          const mindScaleEnd = mindScaleBase * 1.18;
          const walkFrac = Math.max(0, Math.min(1, (vidTime - 2.6) / 3.8));
          // Prevent close-up segment (>= 7.3s) from over-zooming into phone lens
          const isCloseup = vidTime >= 7.3;
          const mindScale = isCloseup
            ? mindScaleBase * 0.72
            : THREE.MathUtils.lerp(mindScaleBase, mindScaleEnd, walkFrac);
          const mz = isCloseup ? 0.06 : THREE.MathUtils.lerp(0.03, 0.14, walkFrac);
          const billCenterRatio = 1.0 - ((config.khaliBackdropRect?.y || 0) + billRatio * 0.5);
          const my = isCloseup ? -posterH * 0.48 : -charH * billCenterRatio * mindScale;
          portalStage.portalGroup.position.set(config.portalPosX, config.portalPosY, config.portalOffsetZ);
          portalStage.characterAnchor.scale.setScalar(mindScale);
          if (portalStage.characterAnchor.parent === portalStage.portalGroup) {
            portalStage.characterAnchor.position.set(0, my, mz);
            portalStage.characterAnchor.rotation.y = 0;
          }
          shadowFloorY = my;
          shadowCharZ = mz;
        }
      } else if (freeMoveRef.current) {
        const isPortalPhase =
          stateRef.current === 'POSTER_DETECTED' ||
          stateRef.current === 'PORTAL_ACTIVATION' ||
          stateRef.current === 'EMERGENCE' ||
          stateRef.current === 'WALK_OUT';
        const khaliAnchorLiftY = khaliMetrics.liftY;
        const khaliAnchorBackZ = -0.85;
        const showBillboardFx =
          stateRef.current === 'POSTER_DETECTED' ||
          stateRef.current === 'PORTAL_ACTIVATION' ||
          stateRef.current === 'EMERGENCE' ||
          (stateRef.current === 'WALK_OUT' && walkProgress < 0.72);
        portalStage.setDoorwayVisible(showBillboardFx);
        if (doorwayVisuals) doorwayVisuals.scale.setScalar(khaliBillScale);

        if (khaliPosterMesh && khaliPosterMat) {
          khaliPosterMesh.visible = isPortalPhase;
          if (khaliBezelMesh) khaliBezelMesh.visible = isPortalPhase;
          if (khaliStandGroup) khaliStandGroup.visible = isPortalPhase;
          const fadeOut =
            stateRef.current === 'WALK_OUT' && walkProgress > 0.65
              ? Math.max(0, 1 - (walkProgress - 0.65) / 0.35)
              : 1.0;
          khaliPosterMat.uniforms.uOpacity.value = fadeOut;
          khaliPosterMat.uniforms.uOpen.value = isBillboardGlow ? activation : 0;
          khaliPosterMat.uniforms.uTime.value = t;
          if (khaliBezelMat) {
            khaliBezelMat.uniforms.uOpacity.value = fadeOut;
            khaliBezelMat.uniforms.uOpen.value = isBillboardGlow ? activation : 0;
            khaliBezelMat.uniforms.uTime.value = t;
          }
          if (khaliLegMat) {
            khaliLegMat.transparent = fadeOut < 0.99;
            khaliLegMat.opacity = fadeOut;
          }
          if (khaliFootMat) {
            khaliFootMat.transparent = fadeOut < 0.99;
            khaliFootMat.opacity = fadeOut;
          }
        }

        if (isPortalPhase) {
          portalStage.portalGroup.position.set(0, khaliAnchorLiftY, khaliAnchorBackZ);
          const khaliDoorInsideY = -portalDoorH * khaliBillScale * 0.44;
          if (
            stateRef.current === 'POSTER_DETECTED' ||
            stateRef.current === 'PORTAL_ACTIVATION'
          ) {
            const p = stateRef.current === 'POSTER_DETECTED' ? 0 : activation;
            const cz = THREE.MathUtils.lerp(-0.42, -0.05, p);
            const cy = khaliDoorInsideY;
            portalStage.characterAnchor.position.set(0, cy, cz);
            portalStage.characterAnchor.rotation.y = 0;
            portalStage.characterAnchor.scale.setScalar(khaliInsideScale);
            clippingEnabled = !hasStageOneClimb && cz < 0.04;
            shadowFloorY = cy;
            shadowCharZ = Math.max(0.08, cz);
          } else if (stateRef.current === 'EMERGENCE') {
            const p = Math.min(1, (t - portalOpenEnd) / (entryDur * 0.45));
            const cz = THREE.MathUtils.lerp(-0.05, 0.28, p);
            const dropT = Math.max(0, (p - 0.25) / 0.75);
            const cy = THREE.MathUtils.lerp(khaliDoorInsideY, -khaliAnchorLiftY * 0.88, dropT);
            portalStage.characterAnchor.position.set(0, cy, cz);
            portalStage.characterAnchor.rotation.y = 0;
            portalStage.characterAnchor.scale.setScalar(THREE.MathUtils.lerp(khaliInsideScale, 0.86, p));
            clippingEnabled = !hasStageOneClimb && cz < 0.08;
            shadowFloorY = cy;
            shadowCharZ = cz;
          } else {
            const cz = THREE.MathUtils.lerp(0.28, -khaliAnchorBackZ, walkProgress);
            const cy = THREE.MathUtils.lerp(-khaliAnchorLiftY * 0.88, -khaliAnchorLiftY, walkProgress);
            portalStage.characterAnchor.position.set(0, cy, cz);
            portalStage.characterAnchor.rotation.y = 0;
            portalStage.characterAnchor.scale.setScalar(THREE.MathUtils.lerp(0.86, 1.0, walkProgress));
            clippingEnabled = false;
            shadowFloorY = cy;
            shadowCharZ = cz;
          }
        } else {
          portalStage.portalGroup.position.set(0, 0, 0);
          portalStage.characterAnchor.position.set(0, 0, 0);
          portalStage.characterAnchor.rotation.y = 0;
          portalStage.characterAnchor.scale.setScalar(1.0);
          clippingEnabled = false;
          shadowFloorY = 0;
          shadowCharZ = 0;
        }
      } else {
        if (khaliPosterMesh) {
          khaliPosterMesh.visible = false;
        }
        if (khaliBezelMesh) {
          khaliBezelMesh.visible = false;
        }
        if (khaliStandGroup) {
          khaliStandGroup.visible = false;
        }
        portalStage.setDoorwayVisible(true);
        if (doorwayVisuals) doorwayVisuals.scale.setScalar(1.0);
        portalStage.portalGroup.position.set(config.portalPosX, config.portalPosY, config.portalOffsetZ);
        portalStage.characterAnchor.scale.setScalar(dynScale);
        if (portalStage.characterAnchor.parent === portalStage.portalGroup) {
          portalStage.characterAnchor.position.set(
            Math.sin(dirRad) * Math.max(0, zPos),
            yPos,
            Math.cos(dirRad) * zPos
          );
          portalStage.characterAnchor.rotation.y = dirRad;
        }
      }

      const clipMats = spatialVideo
        ? [...character.materials, spatialVideo.material]
        : character.materials;
      portalStage.applyClippingToMaterials(clipMats, clippingEnabled);
      portalStage.updateEffects(t, activation);
      if (previewPosterMat) {
        previewPosterMat.uniforms.uOpen.value = isBillboardGlow ? 0 : activation;
      }
      portalStage.setContactShadowVisible(
        zPos > 0.02 || freeMoveRef.current,
        shadowFloorY,
        shadowCharZ
      );

      // Reveal Stage 1 smoothly inside portal opening (avoids poking outside angled doorway rim at t=0)
      const stage1Reveal =
        !freeMoveRef.current &&
        !hasStageOneClimb &&
        experience.characterMode === 'photo_rig'
          ? t < 0.24
            ? 0
            : Math.min(1, (t - 0.24) / (isMindarPosterAnchored ? 0.85 : 0.45))
          : 1;

      if (mindSessionRef.current) {
        mindSessionRef.current.setHoldLastPose(
          !freeMoveRef.current &&
            (stateRef.current === 'EMERGENCE' ||
              stateRef.current === 'WALK_OUT' ||
              stateRef.current === 'WORLD_ANCHORED' ||
              stateRef.current === 'SPEAKING' ||
              stateRef.current === 'COMPLETED')
        );
      }

      // Stage 1 Photo Walker -> Stage 2 Spatial Chroma-Keyed AR Video Cross-Dissolve
      if (hasHybridVideo && spatialVideo) {
        const shouldUseVideo =
          stateRef.current === 'SPEAKING' || stateRef.current === 'COMPLETED';
        if (shouldUseVideo && !pausedRef.current) {
          if (
            spatialVideo.video.paused &&
            (config.videoHasSpeech !== false || !spatialVideo.video.ended)
          ) {
            spatialVideo.video.play().catch(() => {
              spatialVideo!.video.muted = true;
              spatialVideo!.video.play().catch(() => {});
              if (config.videoHasSpeech !== false) {
                setNeedsSoundTap(true);
              }
            });
          }
          if (spatialVideo.video.readyState >= 2) {
            spatialVideo.ensureCalibrated();
            videoBlendRef.current = Math.min(1, videoBlendRef.current + dt / 0.45);
          }
        } else if (!shouldUseVideo) {
          videoBlendRef.current = 0;
        }

        const blend = videoBlendRef.current;
        character.setOpacity?.((1 - blend) * stage1Reveal);
        spatialVideo.setOpacity(blend);
        if (blend > 0.01 && activeCameraRef) {
          // Only turn toward camera in Khali Space / Free-Move; in MindAR keep strictly aligned to the poster's direction!
          if (freeMoveRef.current) {
            spatialVideo.faceCameraY(activeCameraRef, freePoseRef.current.rotY);
          } else {
            spatialVideo.root.rotation.set(0, 0, 0);
          }
        }
        if (blend >= 0.3 && !videoStageActiveRef.current) {
          videoStageActiveRef.current = true;
          setVideoStageActive(true);
        }
      } else {
        character.setOpacity?.(stage1Reveal);
      }

      const lip = lipSync.sample();
      character.setEffectIntensity?.(activation);
      character.update(pausedRef.current ? 0 : dt, stateRef.current, lip);
    };

    const start = async () => {
      try {
        await loadCharacter();
        if (disposed || !character) return;

        character.root.scale.multiplyScalar(experience.characterScale || 1.0);
        portalStage.characterAnchor.add(character.root);
        logAnalytics('launch');

        if (activeMode === 'mindar') {
          let targetSrc = experience.trackingTargetUrl;
          if (!targetSrc) {
            const compiled = await compileMindTargetFromImageUrl(
              experience.posterImageUrl,
              (pct) => setLoadPct(Math.max(90, pct))
            );
            targetSrc = compiled.mindTargetDataUrl;
          }
          if (disposed) return;

          mindSession = await createMindARSession({
            container,
            imageTargetSrc: targetSrc,
            dpr: capabilitiesRef.current?.recommendedDpr || 1.5,
            antialias: !(capabilitiesRef.current?.isLowEndDevice),
            posterWidthM: posterW,
            referenceHeightM: experience.characterHeightM || 1.72,
            onTargetFound: () => {
              if (stateRef.current === 'SCANNING' || stateRef.current === 'LOADING') {
                timelineClockRef.current = 0;
                setMachineState('POSTER_DETECTED');
                logAnalytics('poster_detected');
              }
            },
            onTargetLost: () => {
              // Keep character anchored in the poster's true 3D orientation (held steady via setHoldLastPose)
              // instead of snapping sideways to screen-space Free-Move unless user explicitly taps Move/Khali Space.
              if (!freeMoveRef.current && stateRef.current !== 'SPEAKING' && stateRef.current !== 'WORLD_ANCHORED' && stateRef.current !== 'COMPLETED') {
                logAnalytics('tracking_failure', { errorReason: 'poster_lost_before_world_anchor' });
              }
            },
            onRenderFrame: (dt) => {
              if (stateRef.current !== 'SCANNING' && stateRef.current !== 'LOADING') {
                advanceTimeline(dt, null);
              }
            },
          });
          mindSessionRef.current = mindSession;
          activeCameraRef = mindSession.camera;

          mindSession.scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, config.lightingIntensity));
          const dirLight = new THREE.DirectionalLight(0xffffff, config.lightingIntensity);
          dirLight.position.set(1.5, 3, 2);
          mindSession.scene.add(dirLight);
          mindSession.anchorGroup.add(portalStage.portalGroup);

          if (effectiveEffect === 'golden_billboard' || initialMode !== 'preview') {
            const backdropSrc = config.khaliBackdropUrl || experience.posterImageUrl;
            new THREE.TextureLoader().load(backdropSrc, (tex) => {
              if (disposed) {
                tex.dispose();
                return;
              }
              const cH = experience.characterHeightM || 1.72;
              const khaliMetrics = getKhaliBillboardMetrics();
              let kW = khaliMetrics.width;
              let kH = khaliMetrics.height;
              let bx = 0;
              let by = 0;
              if (config.preserveFrameAlignment && config.khaliBackdropRect) {
                const planeH = cH;
                const planeW = planeH * (16 / 9);
                const r = config.khaliBackdropRect;
                kW = r.w * planeW;
                kH = r.h * planeH;
                bx = (r.x + r.w * 0.5 - 0.5) * planeW;
                by = (1.0 - (r.y + r.h * 0.5)) * planeH;
              }
              tex.colorSpace = THREE.SRGBColorSpace;
              khaliPosterTex = tex;
              const khaliDoorW = portalStage.portalDoorSize.width * khaliMetrics.scale;
              const khaliDoorH = portalStage.portalDoorSize.height * khaliMetrics.scale;
              const createKhaliPortalCutoutShader = (mapTex: THREE.Texture | null, planeW: number, planeH: number, isBezel: boolean) =>
                new THREE.ShaderMaterial({
                  transparent: true,
                  depthWrite: true,
                  side: THREE.DoubleSide,
                  uniforms: {
                    uMap: { value: mapTex },
                    uHasMap: { value: mapTex ? 1 : 0 },
                    uOpen: { value: 0 },
                    uOpacity: { value: 1 },
                    uTime: { value: 0 },
                    uPlaneSize: { value: new THREE.Vector2(planeW, planeH) },
                    uDoorSize: { value: new THREE.Vector2(khaliDoorW, khaliDoorH) },
                    uIsBezel: { value: isBezel ? 1 : 0 },
                  },
                  vertexShader: `
                    varying vec2 vUv;
                    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
                  `,
                  fragmentShader: `
                    uniform sampler2D uMap;
                    uniform int uHasMap;
                    uniform float uOpen;
                    uniform float uOpacity;
                    uniform float uTime;
                    uniform vec2 uPlaneSize;
                    uniform vec2 uDoorSize;
                    uniform int uIsBezel;
                    varying vec2 vUv;
                    void main() {
                      vec2 worldPos = (vUv - 0.5) * uPlaneSize;
                      vec2 dp = worldPos / max(uDoorSize * 0.5, vec2(0.05));
                      float archDist = dp.y < 0.0 ? max(abs(dp.x), -dp.y) : length(dp);
                      float openR = mix(0.0, 1.0, smoothstep(0.04, 0.58, uOpen));
                      float jag = 0.028 * sin(dp.y * 18.0 + uTime * 8.5) + 0.016 * cos(dp.x * 22.0 - uTime * 6.5);
                      float cutDist = archDist + jag * openR;
                      if (openR > 0.03 && cutDist < openR) {
                        discard;
                      }
                      vec3 base = uHasMap == 1 ? texture2D(uMap, vUv).rgb : vec3(0.058, 0.09, 0.165);
                      if (uIsBezel == 0 && openR > 0.03) {
                        float rim = exp(-max(0.0, cutDist - openR) * 20.0) * smoothstep(0.03, 0.18, uOpen);
                        base = mix(base, vec3(1.0, 0.85, 0.36), clamp(rim * 0.92, 0.0, 1.0));
                      }
                      if (uOpacity < 0.02) discard;
                      gl_FragColor = vec4(base, uOpacity);
                    }
                  `,
                });

              khaliPosterGeo = new THREE.PlaneGeometry(kW, kH);
              khaliPosterMat = createKhaliPortalCutoutShader(tex, kW, kH, false);
              khaliPosterMesh = new THREE.Mesh(khaliPosterGeo, khaliPosterMat);
              khaliPosterMesh.position.set(bx, by, -0.016);
              khaliPosterMesh.renderOrder = 3;
              khaliPosterMesh.visible = freeMoveRef.current;
              portalStage.portalGroup.add(khaliPosterMesh);

              khaliBezelGeo = new THREE.PlaneGeometry(kW + 0.06, kH + 0.06);
              khaliBezelMat = createKhaliPortalCutoutShader(null, kW + 0.06, kH + 0.06, true);
              khaliBezelMesh = new THREE.Mesh(khaliBezelGeo, khaliBezelMat);
              khaliBezelMesh.position.set(bx, by, -0.020);
              khaliBezelMesh.renderOrder = 3;
              khaliBezelMesh.visible = freeMoveRef.current;
              portalStage.portalGroup.add(khaliBezelMesh);

              if (!config.preserveFrameAlignment) {
                const groundY = -khaliMetrics.liftY;
                const bezelBottomY = by - (kH + 0.06) * 0.5;
                const legH = Math.max(0.14, bezelBottomY + 0.02 - (groundY + 0.02));
                const legCenterY = groundY + 0.02 + legH * 0.5;
                khaliStandGroup = new THREE.Group();
                khaliLegGeo = new THREE.BoxGeometry(0.068, legH, 0.055);
                khaliLegMat = new THREE.MeshStandardMaterial({
                  color: 0x475569,
                  metalness: 0.15,
                  roughness: 0.65,
                });
                khaliFootGeo = new THREE.CylinderGeometry(0.068, 0.084, 0.07, 16);
                khaliFootMat = new THREE.MeshStandardMaterial({
                  color: 0x94a3b8,
                  metalness: 0.1,
                  roughness: 0.85,
                });
                const legXs = kW >= 1.35 ? [-kW * 0.3, 0, kW * 0.3] : [-kW * 0.25, kW * 0.25];
                for (const lx of legXs) {
                  const leg = new THREE.Mesh(khaliLegGeo, khaliLegMat);
                  leg.position.set(bx + lx, legCenterY, -0.016);
                  leg.renderOrder = 3;
                  khaliStandGroup.add(leg);

                  const foot = new THREE.Mesh(khaliFootGeo, khaliFootMat);
                  foot.position.set(bx + lx, groundY + 0.035, -0.016);
                  foot.renderOrder = 3;
                  khaliStandGroup.add(foot);
                }
                khaliStandGroup.visible = freeMoveRef.current;
                portalStage.portalGroup.add(khaliStandGroup);
              }
            });
          }

          if (freeMoveRef.current) {
            mindSession.detachToFreeMove(portalStage.portalGroup, freePoseRef.current);
          } else {
            setMachineState('SCANNING');
          }

          setLoadPct(100);
          await mindSession.start();
          return;
        }

        const width = container.clientWidth || 720;
        const height = container.clientHeight || 540;
        renderer = new THREE.WebGLRenderer({
          antialias: !(capabilitiesRef.current?.isLowEndDevice),
          alpha: true,
          stencil: true,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        });
        renderer.setSize(width, height);
        renderer.setPixelRatio(capabilitiesRef.current?.recommendedDpr || 1.5);
        renderer.localClippingEnabled = true;
        renderer.xr.enabled = activeMode === 'webxr';
        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(48, width / height, 0.05, 30);
        camera.position.set(0.35, 0.25, 2.55);
        activeCameraRef = camera;

        scene.add(new THREE.HemisphereLight(0xffffff, 0x1e293b, config.lightingIntensity));
        const keyLight = new THREE.DirectionalLight(0xffffff, config.lightingIntensity * 1.15);
        keyLight.position.set(1.5, 2.5, 2.5);
        scene.add(keyLight);

        const worldAnchorGroup = new THREE.Group();
        scene.add(worldAnchorGroup);
        scene.add(portalStage.portalGroup);

        const onResize = () => {
          if (!renderer || !container) return;
          const w = container.clientWidth || 720;
          const h = container.clientHeight || 540;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };
        window.addEventListener('resize', onResize);

        if (activeMode === 'webxr') {
          setLoadPct(100);
          setXrWaitingTap(true);
          reticleGeo = new THREE.RingGeometry(0.14, 0.19, 32).rotateX(-Math.PI / 2);
          reticleMat = new THREE.MeshBasicMaterial({
            color: 0x34d399,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
          });
          const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
          reticleMesh.matrixAutoUpdate = false;
          reticleMesh.visible = false;
          scene.add(reticleMesh);

          startWebXRSessFnRef.current = async () => {
            if (!renderer || !navigator.xr) return;
            try {
              const session = await navigator.xr.requestSession('immersive-ar', {
                requiredFeatures: ['local-floor'],
                optionalFeatures: ['hit-test', 'anchors', 'dom-overlay'],
                domOverlay: hostWrapperRef.current ? { root: hostWrapperRef.current } : undefined,
              } as XRSessionInit);
              xrSession = session;
              setXrWaitingTap(false);
              await renderer.xr.setSession(session);
              portalStage.portalGroup.position.set(0, 0.85, -1.6);
              floorYRef.current = -0.85;

              let hitTestSource: XRHitTestSource | null = null;
              let surfaceLocked = false;
              try {
                const viewerSpace = await session.requestReferenceSpace('viewer');
                hitTestSource = (await session.requestHitTestSource?.({ space: viewerSpace })) || null;
              } catch {}

              session.addEventListener('select', () => {
                if (reticleMesh.visible) {
                  const p = new THREE.Vector3().setFromMatrixPosition(reticleMesh.matrix);
                  portalStage.portalGroup.position.set(p.x, p.y + 0.65, p.z);
                  floorYRef.current = -0.65;
                  surfaceLocked = true;
                  reticleMesh.visible = false;
                  timelineClockRef.current = 0;
                  setMachineState('POSTER_DETECTED');
                }
              });

              timelineClockRef.current = 0;
              setMachineState('POSTER_DETECTED');
              logAnalytics('poster_detected');

              let last = performance.now();
              renderer.setAnimationLoop((_time, frame?: XRFrame) => {
                if (disposed || !renderer) return;
                const now = performance.now();
                const dt = Math.min(0.1, (now - last) / 1000);
                last = now;
                if (frame && hitTestSource && !surfaceLocked) {
                  const refSpace = renderer.xr.getReferenceSpace();
                  if (refSpace) {
                    const hits = frame.getHitTestResults(hitTestSource);
                    if (hits.length > 0) {
                      const pose = hits[0].getPose(refSpace);
                      if (pose) {
                        reticleMesh.visible = true;
                        reticleMesh.matrix.fromArray(pose.transform.matrix);
                        floorYRef.current = pose.transform.position.y - portalStage.portalGroup.position.y;
                      }
                    } else {
                      reticleMesh.visible = false;
                    }
                  }
                }
                advanceTimeline(dt, worldAnchorGroup);
                renderer.render(scene, camera);
              });
              session.addEventListener('end', () => setXrWaitingTap(true));
            } catch (e: any) {
              setErrorMsg(e?.message || 'WebXR Floor AR failed; switching back to Camera / Preview.');
              setActiveMode('preview');
            }
          };
          controls = new OrbitControls(camera, renderer.domElement);
          controls.enableDamping = true;
          controls.target.set(0, -0.05, 0.35);
          setMachineState('POSTER_DETECTED');
          let last = performance.now();
          const idleLoop = () => {
            if (disposed || !renderer || xrSession) return;
            const now = performance.now();
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            controls?.update();
            advanceTimeline(dt, worldAnchorGroup);
            renderer.render(scene, camera);
            rafId = requestAnimationFrame(idleLoop);
          };
          rafId = requestAnimationFrame(idleLoop);
          return () => window.removeEventListener('resize', onResize);
        }

        scene.background = new THREE.Color(0x0f172a);
        const floorMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(8, 8),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
        );
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.y = floorYRef.current;
        scene.add(floorMesh);

        const wallFrame = new THREE.Mesh(
          new THREE.PlaneGeometry(posterW + 0.04, posterH + 0.04),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
        );
        wallFrame.position.set(config.portalPosX, config.portalPosY, config.portalOffsetZ - 0.012);
        scene.add(wallFrame);

        const texLoader = new THREE.TextureLoader();
        texLoader.load(experience.posterImageUrl, (posterTex) => {
          previewPosterMat = new THREE.ShaderMaterial({
            transparent: true,
            side: THREE.DoubleSide,
            uniforms: {
              uMap: { value: posterTex },
              uOpen: { value: 0.0 },
            },
            vertexShader: `
              varying vec2 vUv;
              void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform float uOpen;
              varying vec2 vUv;
              void main() {
                vec4 tex = texture2D(uMap, vUv);
                vec2 p = vUv * 2.0 - 1.0;
                float jag = 0.06 * sin(p.y * 22.0);
                float holeW = mix(0.0, 0.84, clamp(uOpen, 0.0, 1.0));
                float holeH = mix(0.0, 0.90, clamp(uOpen * 1.1, 0.0, 1.0));
                if (uOpen > 0.02 && abs(p.x) + jag < holeW && abs(p.y) < holeH) {
                  discard;
                }
                gl_FragColor = tex;
              }
            `,
          });
          const posterMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(posterW, posterH),
            previewPosterMat
          );
          posterMesh.position.set(config.portalPosX, config.portalPosY, config.portalOffsetZ - 0.005);
          scene.add(posterMesh);
        });

        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.target.set(0, -0.1, 0.35);

        setLoadPct(100);
        setMachineState('POSTER_DETECTED');
        logAnalytics('poster_detected');

        let last = performance.now();
        const animate = () => {
          if (disposed || !renderer) return;
          const now = performance.now();
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          floorMesh.position.y = floorYRef.current;
          controls?.update();
          advanceTimeline(dt, worldAnchorGroup);
          renderer.render(scene, camera);
          rafId = requestAnimationFrame(animate);
        };
        rafId = requestAnimationFrame(animate);
      } catch (err: any) {
        if (!disposed) {
          setErrorMsg(err?.message || 'Failed to initialize AR Portal engine');
          logAnalytics('tracking_failure', { errorReason: err?.message });
        }
      }
    };

    start();

    return () => {
      disposed = true;
      recorderRef.current?.stop();
      cancelAnimationFrame(rafId);
      lipSync.stop();
      videoElRef.current = null;
      spatialVideoRef.current = null;
      portalStageRef.current = null;
      mindSessionRef.current = null;
      portalRootRef.current = null;
      spatialVideo?.dispose();
      previewPosterMat?.dispose();
      khaliPosterGeo?.dispose();
      khaliPosterMat?.dispose();
      khaliPosterTex?.dispose();
      khaliBezelGeo?.dispose();
      khaliBezelMat?.dispose();
      khaliLegGeo?.dispose();
      khaliLegMat?.dispose();
      khaliFootGeo?.dispose();
      khaliFootMat?.dispose();
      reticleGeo?.dispose();
      reticleMat?.dispose();
      controls?.dispose();
      xrSession?.end().catch(() => {});
      mindSession?.stop();
      portalStage.dispose();
      character?.dispose();
      renderer?.setAnimationLoop(null);
      renderer?.dispose();
      const dur = (Date.now() - startTimeRef.current) / 1000;
      logAnalytics('session_end', { durationSec: Number(dur.toFixed(1)) });
    };
  }, [activeMode, experience, config, posterW, posterH, hasHybridVideo, hasStageOneClimb, logAnalytics, setMachineState, triggerSpeech, enableFreeMove, initialMode, syncVideoAudio]);

  // 1-finger drag + 2-finger pinch/rotate gestures in camera AR + auto audio unlock on tap
  const handleStagePointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input')) return;

    if (needsSoundTap && videoElRef.current) {
      videoElRef.current.muted = mutedRef.current;
      videoElRef.current.play().then(() => setNeedsSoundTap(false)).catch(() => {});
    }
    if (activeMode !== 'mindar' || !freeMoveRef.current) return;
    if (
      stateRef.current !== 'WALK_OUT' &&
      stateRef.current !== 'WORLD_ANCHORED' &&
      stateRef.current !== 'SPEAKING' &&
      stateRef.current !== 'COMPLETED'
    ) {
      return;
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchBaseRef.current = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        angle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        scale: freePoseRef.current.scale,
        rotY: freePoseRef.current.rotY,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (activeMode !== 'mindar' || !pointersRef.current.has(e.pointerId)) return;
    const prev = pointersRef.current.get(e.pointerId)!;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchBaseRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const scaleFactor = dist / pinchBaseRef.current.dist;
      const dAngle = angle - pinchBaseRef.current.angle;
      const base = pinchBaseRef.current;
      setFreePose((p) => ({
        ...p,
        scale: Math.max(0.35, Math.min(2.5, base.scale * scaleFactor)),
        rotY: base.rotY + dAngle,
      }));
      return;
    }

    if (pointersRef.current.size === 1) {
      const rect = containerRef.current?.getBoundingClientRect();
      const halfW = Math.max(120, (rect?.width || 400) * 0.5);
      const halfH = Math.max(160, (rect?.height || 640) * 0.5);
      const dx = (e.clientX - prev.x) / halfW;
      const dy = (e.clientY - prev.y) / halfH;
      gyroBaseRef.current = null;
      setFreePose((p) => ({
        ...p,
        x: Math.max(-0.95, Math.min(0.95, p.x + dx)),
        y: Math.max(-0.95, Math.min(0.75, p.y - dy)),
      }));
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchBaseRef.current = null;
    }
  };

  const canDragCharacter =
    activeMode === 'mindar' &&
    (animState === 'WALK_OUT' || animState === 'WORLD_ANCHORED' || animState === 'SPEAKING' || animState === 'COMPLETED');

  const isFullscreenAR = fullscreen;

  return (
    <div
      ref={hostWrapperRef}
      className={
        isFullscreenAR
          ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-black overflow-hidden flex flex-col select-none'
          : 'w-full flex flex-col gap-3'
      }
    >
      {!isFullscreenAR && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-dark-900/90 border border-dark-700 rounded-2xl px-4 py-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              {freeMove
                ? 'Room Space (Drag / Pinch Anywhere)'
                : capabilities?.levelLabel || 'Detecting AR capabilities...'}
            </span>
            <span data-testid="portal-anim-state" className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono">
              {animState}
            </span>
            {videoStageActive && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 font-semibold">
                <Video className="w-3.5 h-3.5" />
                Live AR Video
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canDragCharacter ? (
              <button
                onClick={() => (freeMove ? snapBackToPoster() : enableFreeMove(false))}
                className={`px-3 py-1.5 rounded-lg border flex items-center gap-1.5 font-semibold ${
                  freeMove
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-dark-800 hover:bg-dark-700 text-emerald-300 border-dark-600'
                }`}
              >
                {freeMove ? <Lock className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
                {freeMove ? 'Lock to Poster' : 'Move Anywhere'}
              </button>
            ) : (
              activeMode === 'mindar' && (
                <button
                  onClick={launchInKhaliSpace}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Khali Space AR
                </button>
              )
            )}
            {capabilities?.supportsCamera && (
              <button
                onClick={() => setActiveMode(activeMode === 'mindar' ? 'preview' : 'mindar')}
                className="px-3 py-1.5 rounded-lg bg-dark-800 hover:bg-dark-700 text-white border border-dark-600 flex items-center gap-1.5"
              >
                {activeMode === 'mindar' ? <Box className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                {activeMode === 'mindar' ? '3D Preview' : 'AR Camera'}
              </button>
            )}
            <button
              onClick={() => setShowCalibration((s) => !s)}
              className="px-3 py-1.5 rounded-lg bg-dark-800 hover:bg-dark-700 text-slate-200 border border-dark-600 flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Floor Y
            </button>
            <button
              onClick={toggleBrowserFullscreen}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 font-semibold"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Full Screen
            </button>
          </div>
        </div>
      )}

      {!isFullscreenAR && capabilities?.honestNote && (
        <p className="text-xs text-slate-400 px-1 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>{capabilities.honestNote}</span>
        </p>
      )}

      <div
        className={
          isFullscreenAR
            ? 'relative w-full h-full flex-1 overflow-hidden bg-black touch-none'
            : 'relative w-full h-[540px] sm:h-[620px] rounded-2xl overflow-hidden bg-dark-950 border border-dark-800 shadow-2xl touch-none'
        }
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
      >
        <div ref={containerRef} className="w-full h-full" />

        {isFullscreenAR && (
          <div className="absolute top-0 inset-x-0 z-30 pt-3 px-3 pb-6 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-2 flex-wrap pointer-events-auto">
              <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] font-bold text-white truncate max-w-[160px]">
                {experience.title}
              </span>
              <span
                data-testid="portal-anim-state"
                className="px-2.5 py-1 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-400/35 text-[10px] font-mono text-emerald-300"
              >
                {videoStageActive ? 'AR VIDEO LIVE' : animState}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              {canDragCharacter ? (
                <button
                  onClick={() => (freeMove ? snapBackToPoster() : enableFreeMove(false))}
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-md border flex items-center gap-1 ${
                    freeMove
                      ? 'bg-emerald-600/90 border-emerald-400 text-white'
                      : 'bg-black/60 border-white/20 text-emerald-300'
                  }`}
                >
                  {freeMove ? <Lock className="w-3 h-3" /> : <Move className="w-3 h-3" />}
                  {freeMove ? 'Poster Lock' : 'Move'}
                </button>
              ) : (
                activeMode === 'mindar' && (
                  <button
                    onClick={launchInKhaliSpace}
                    className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-md border bg-emerald-600/90 border-emerald-400 text-white flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Khali Space
                  </button>
                )
              )}
              {capabilities?.supportsWebXR && activeMode !== 'webxr' && (
                <button
                  onClick={() => setActiveMode('webxr')}
                  className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-md border bg-indigo-600/85 border-indigo-400 text-white"
                  title="Real Room Floor SLAM AR (Android WebXR)"
                >
                  Floor AR
                </button>
              )}
              {capabilities?.supportsCamera && (
                <button
                  onClick={() => setActiveMode(activeMode === 'mindar' ? 'preview' : 'mindar')}
                  className="p-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white"
                  title={activeMode === 'mindar' ? 'Switch to 3D Preview' : 'Switch to AR Camera'}
                >
                  {activeMode === 'mindar' ? <Box className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                onClick={() => setShowCalibration((s) => !s)}
                className="p-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white"
                title="Floor Height"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={toggleBrowserFullscreen}
                className="p-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white"
                title="Exit Fullscreen"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {showCalibration && (
          <div className="absolute top-14 left-3 right-3 sm:left-auto sm:w-80 z-30 bg-black/85 backdrop-blur-md border border-white/20 rounded-xl p-3 flex flex-col gap-1.5 text-xs text-white">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Floor / Ground Level (Y): {floorY.toFixed(2)}m</span>
              <button onClick={() => setShowCalibration(false)} className="text-slate-400 hover:text-white text-[11px]">
                Close
              </button>
            </div>
            <input
              type="range"
              min={-1.6}
              max={0.2}
              step={0.05}
              value={floorY}
              onChange={(e) => setFloorY(parseFloat(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>
        )}

        {needsSoundTap && (
          <div className="absolute top-16 right-3 z-30">
            <button
              onClick={speakNow}
              className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 animate-pulse"
            >
              <Volume2 className="w-4 h-4" />
              Tap for Voice Audio
            </button>
          </div>
        )}

        {freeMove && (
          <div className="absolute bottom-20 left-3 z-20 flex items-center gap-1.5 bg-black/65 backdrop-blur-md border border-white/15 rounded-full px-2.5 py-1.5 text-[11px] text-white">
            <span className="px-1.5 font-semibold text-emerald-300 hidden sm:inline">Drag / Pinch to resize</span>
            <button
              onClick={() => setFreePose((p) => ({ ...p, scale: Math.min(2.5, p.scale + 0.15) }))}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20"
              title="Make Bigger"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setFreePose((p) => ({ ...p, scale: Math.max(0.35, p.scale - 0.15) }))}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20"
              title="Make Smaller"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setFreePose((p) => ({ ...p, rotY: p.rotY + 0.35 }))}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20"
              title="Rotate"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeMode === 'webxr' && xrWaitingTap && (
          <div className="absolute top-16 left-3 z-20">
            <button
              onClick={() => startWebXRSessFnRef.current?.()}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg flex items-center gap-2"
            >
              <Camera className="w-4 h-4" />
              Enter Spatial AR (WebXR Camera)
            </button>
          </div>
        )}

        {loadPct < 100 && !errorMsg && (
          <div className="absolute inset-0 bg-dark-950/85 flex flex-col items-center justify-center gap-3 z-20">
            <div className="w-48 h-2 bg-dark-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${loadPct}%` }}
              />
            </div>
            <p className="text-xs text-slate-300">Loading Portal & Character Assets ({loadPct}%)...</p>
          </div>
        )}

        {animState === 'SCANNING' && (
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-between py-20 px-4 z-10">
            <div />
            <div className="w-56 h-72 sm:w-64 sm:h-80 rounded-2xl border-2 border-dashed border-cyan-400/50 bg-cyan-500/5 flex items-end justify-center p-2">
              <span className="text-[11px] font-medium text-cyan-200 bg-black/60 px-2.5 py-0.5 rounded-full">
                Align poster inside frame
              </span>
            </div>
            <div className="flex flex-col items-center gap-2.5 pointer-events-auto">
              <button
                onClick={launchInKhaliSpace}
                className="px-4 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs shadow-xl flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                Khali Space me Portal Kholo (Direct AR)
              </button>
              <div className="flex items-center gap-2.5 bg-black/75 border border-indigo-400/40 rounded-2xl px-3.5 py-2 backdrop-blur-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={experience.posterImageUrl}
                  alt={experience.title}
                  className="w-8 h-11 rounded object-cover border border-white/20"
                />
                <span className="text-xs text-white max-w-[210px]">
                  Ya poster par camera rakhein — portal apne aap khulega
                </span>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="absolute inset-0 bg-dark-950/90 flex flex-col items-center justify-center gap-3 p-6 text-center z-30">
            <AlertTriangle className="w-8 h-8 text-amber-400" />
            <p className="text-sm text-white font-semibold">{errorMsg}</p>
            <button
              onClick={() => {
                setErrorMsg(null);
                setActiveMode('preview');
              }}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
            >
              Open Interactive 3D Preview
            </button>
          </div>
        )}

        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 z-20">
          <div className="flex items-center gap-1.5 bg-black/70 backdrop-blur-md border border-white/15 rounded-full px-2.5 py-1.5">
            <button
              onClick={() => setPaused((p) => !p)}
              className="p-1.5 rounded-full hover:bg-white/10 text-white"
              title={paused ? 'Resume' : 'Pause'}
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              onClick={restartSequence}
              className="p-1.5 rounded-full hover:bg-white/10 text-white"
              title="Replay Portal Emergence"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={speakNow}
              className="px-3 py-1.5 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1"
              title="Play AR Video & Voice Now"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              {hasHybridVideo ? 'Play Video & Sound' : 'Speak'}
            </button>
            <button
              onClick={() => setMuted((m) => !m)}
              className="p-1.5 rounded-full hover:bg-white/10 text-white"
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={async () => {
                const c = containerRef.current;
                const gl = c?.querySelector('canvas');
                if (!gl) return;
                const camVid = c?.querySelector('video') || null;
                try {
                  const res = await captureARPhoto({ webglCanvas: gl, cameraVideo: camVid, title: experience.title });
                  setSavedMedia((prev) => {
                    if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
                    return res;
                  });
                } catch {}
              }}
              data-testid="portal-photo-capture"
              className="p-1.5 rounded-full hover:bg-white/10 text-emerald-400"
              title="Click AR Photo"
            >
              <Aperture className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                if (isRecording) {
                  recorderRef.current?.stop();
                  recorderRef.current = null;
                  setIsRecording(false);
                  return;
                }
                const c = containerRef.current;
                const gl = c?.querySelector('canvas');
                if (!gl) return;
                const camVid = c?.querySelector('video') || null;
                setRecordSeconds(0);
                setIsRecording(true);
                try {
                  recorderRef.current = startARVideoRecording({
                    webglCanvas: gl,
                    cameraVideo: camVid,
                    title: experience.title,
                    onElapsed: (sec) => setRecordSeconds(sec),
                    onComplete: (saved) => {
                      recorderRef.current = null;
                      setIsRecording(false);
                      setSavedMedia((prev) => {
                        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
                        return saved;
                      });
                    },
                    onError: () => {
                      recorderRef.current = null;
                      setIsRecording(false);
                    },
                  });
                } catch {
                  setIsRecording(false);
                }
              }}
              data-testid="portal-video-record"
              className={`px-2 py-1 rounded-full text-xs font-semibold flex items-center gap-1 ${
                isRecording ? 'bg-rose-600 text-white animate-pulse' : 'hover:bg-white/10 text-rose-400'
              }`}
              title={isRecording ? 'Stop Recording' : 'Record AR Video'}
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-white" />
                  <span>{String(recordSeconds).padStart(2, '0')}s</span>
                </>
              ) : (
                <Circle className="w-3.5 h-3.5 fill-rose-400" />
              )}
            </button>
          </div>

          {savedMedia && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/90 backdrop-blur-md border border-emerald-400/60 text-xs text-white shadow-2xl">
              <a
                href={savedMedia.objectUrl}
                download={savedMedia.fileName}
                className="text-emerald-300 font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Save {savedMedia.fileName.endsWith('.png') ? 'Photo' : 'Video'}
              </a>
              <button onClick={() => setSavedMedia(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
          )}

          <a
            href={experience.posterImageUrl}
            download="bolta-poster-target.png"
            className="px-3 py-2 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/15 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Poster
          </a>
        </div>
      </div>
    </div>
  );
}
