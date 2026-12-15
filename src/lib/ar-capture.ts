export interface ARCaptureOptions {
  webglCanvas: HTMLCanvasElement;
  cameraVideo?: HTMLVideoElement | null;
  audioVideo?: HTMLVideoElement | null;
  title?: string;
}

export interface ARSavedMedia {
  blob: Blob;
  objectUrl: string;
  fileName: string;
  mimeType: string;
  method: 'share' | 'download' | 'cancelled' | 'ready';
}

function drawCoverVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  outW: number,
  outH: number
) {
  const vw = video.videoWidth || outW;
  const vh = video.videoHeight || outH;
  const videoRatio = vw / vh;
  const targetRatio = outW / outH;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) * 0.5;
  } else {
    sh = vw / targetRatio;
    sy = (vh - sh) * 0.5;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
}

export function drawARCompositeFrame(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  options: ARCaptureOptions
) {
  const { webglCanvas, cameraVideo } = options;

  if (cameraVideo && cameraVideo.readyState >= 2 && cameraVideo.videoWidth > 0) {
    drawCoverVideo(ctx, cameraVideo, outW, outH);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, outH);
    bg.addColorStop(0, '#030712');
    bg.addColorStop(0.6, '#0f172a');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, outW, outH);
  }

  if (webglCanvas.width > 0 && webglCanvas.height > 0) {
    ctx.drawImage(webglCanvas, 0, 0, outW, outH);
  }
}

export async function saveOrShareMediaBlob(
  blob: Blob,
  fileName: string,
  title = 'Zuit Ar Studio Capture'
): Promise<ARSavedMedia> {
  const objectUrl = URL.createObjectURL(blob);
  const mimeType = blob.type || (fileName.endsWith('.png') ? 'image/png' : 'video/mp4');

  // Prefer native OS Share Sheet on mobile (iOS Save Image / Save Video, Android Photos/WhatsApp)
  const isTouchMobile =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');

  if (isTouchMobile && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], fileName, { type: mimeType });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return { blob, objectUrl, fileName, mimeType, method: 'share' };
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { blob, objectUrl, fileName, mimeType, method: 'cancelled' };
      }
      // Fall through cleanly to <a download> on iOS Safari after async recording
    }
  }

  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { blob, objectUrl, fileName, mimeType, method: 'download' };
  } catch {
    return { blob, objectUrl, fileName, mimeType, method: 'ready' };
  }
}

export async function captureARPhoto(options: ARCaptureOptions): Promise<ARSavedMedia> {
  const { webglCanvas, title } = options;
  const rect = webglCanvas.getBoundingClientRect();
  const maxW = 1080;
  const rawW = Math.max(360, Math.round((rect.width || webglCanvas.width || 720) * Math.min(2, window.devicePixelRatio || 1)));
  const rawH = Math.max(480, Math.round((rect.height || webglCanvas.height || 960) * Math.min(2, window.devicePixelRatio || 1)));
  const scale = rawW > maxW ? maxW / rawW : 1;
  const outW = Math.round(rawW * scale);
  const outH = Math.round(rawH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for AR photo');

  drawARCompositeFrame(ctx, outW, outH, options);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode AR snapshot'))),
      'image/png'
    );
  });

  const fileName = `ar-photo-${Date.now()}.png`;
  return saveOrShareMediaBlob(blob, fileName, title || 'AR Photo');
}

export interface ARVideoRecorderHandle {
  stop: () => void;
}

export function pickSupportedRecorderMime(hasAudio = false): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'mp4' };
  }
  const mp4Candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = hasAudio
    ? [
        { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4;codecs=avc1.4D401E,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4;codecs=h264,aac', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
      ]
    : [
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
        { mime: 'video/mp4;codecs=h264', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
      ];
  const webmFallback: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];

  for (const c of [...mp4Candidates, ...webmFallback]) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, ext: c.ext };
      }
    } catch {
      // skip unsupported mime check
    }
  }
  return { mimeType: '', ext: 'mp4' };
}

export function startARVideoRecording(
  options: ARCaptureOptions & {
    onElapsed?: (sec: number) => void;
    onComplete: (saved: ARSavedMedia) => void;
    onError: (err: Error) => void;
  }
): ARVideoRecorderHandle {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported on this browser.');
  }

  const { webglCanvas, audioVideo, title, onElapsed, onComplete, onError } = options;
  const rect = webglCanvas.getBoundingClientRect();
  const baseW = Math.min(720, Math.max(360, Math.round(rect.width || webglCanvas.width || 480)));
  const ratio = (rect.height || webglCanvas.height || 640) / Math.max(1, rect.width || webglCanvas.width || 480);
  const outW = (baseW >> 1) << 1;
  const outH = (Math.max(400, Math.round(outW * ratio)) >> 1) << 1;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for recording');

  drawARCompositeFrame(ctx, outW, outH, options);

  const canvasStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  let hasAudio = false;
  if (audioVideo && !audioVideo.muted) {
    try {
      const capEl = audioVideo as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      const audioStream = capEl.captureStream?.() || capEl.mozCaptureStream?.();
      const audioTracks = audioStream?.getAudioTracks() || [];
      if (audioTracks.length > 0) {
        combinedTracks.push(audioTracks[0]);
        hasAudio = true;
      }
    } catch {
      // CORS or browser without video.captureStream; continue video-only cleanly
    }
  }
  const stream = new MediaStream(combinedTracks);
  const { mimeType, ext } = pickSupportedRecorderMime(hasAudio);
  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(stream);
  } catch {
    // Retry without audio track if MP4 muxer rejects mixed track
    const videoOnlyStream = new MediaStream(canvasStream.getVideoTracks());
    const fallbackMime = pickSupportedRecorderMime(false);
    recorder = fallbackMime.mimeType
      ? new MediaRecorder(videoOnlyStream, { mimeType: fallbackMime.mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(videoOnlyStream);
  }

  const chunks: BlobPart[] = [];
  let recordingActive = true;
  let rafId = 0;
  let fallbackTimer = 0;
  const startedAt = performance.now();
  let lastSec = -1;

  const drawFrame = () => {
    if (!recordingActive) return;
    drawARCompositeFrame(ctx, outW, outH, options);
    const sec = Math.floor((performance.now() - startedAt) / 1000);
    if (sec !== lastSec) {
      lastSec = sec;
      onElapsed?.(sec);
    }
  };

  const drawLoop = () => {
    if (!recordingActive) return;
    drawFrame();
    rafId = requestAnimationFrame(drawLoop);
  };
  rafId = requestAnimationFrame(drawLoop);
  fallbackTimer = window.setInterval(drawFrame, 100);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.onerror = () => {
    recordingActive = false;
    cancelAnimationFrame(rafId);
    window.clearInterval(fallbackTimer);
    canvasStream.getTracks().forEach((t) => t.stop());
    onError(new Error('AR video recording failed'));
  };

  recorder.onstop = async () => {
    recordingActive = false;
    cancelAnimationFrame(rafId);
    window.clearInterval(fallbackTimer);
    canvasStream.getTracks().forEach((t) => t.stop());
    try {
      const recMime = recorder.mimeType || mimeType || '';
      const isMp4 = recMime.includes('mp4') || ext === 'mp4';
      const outType = isMp4 ? 'video/mp4' : (recMime || 'video/webm');
      const blob = new Blob(chunks, { type: outType });
      if (blob.size === 0) {
        onError(new Error('Recorded video was empty'));
        return;
      }
      const fileName = `ar-recording-${Date.now()}.${isMp4 ? 'mp4' : 'webm'}`;
      const saved = await saveOrShareMediaBlob(blob, fileName, title || 'AR Recording');
      onComplete(saved);
    } catch (e: unknown) {
      onError(e instanceof Error ? e : new Error('Failed to save AR video'));
    }
  };

  recorder.start(500);

  return {
    stop: () => {
      if (!recordingActive) return;
      recordingActive = false;
      cancelAnimationFrame(rafId);
      window.clearInterval(fallbackTimer);
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    },
  };
}
