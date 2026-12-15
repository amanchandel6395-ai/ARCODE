export async function extractVideoPosterPng(videoFile: File): Promise<Blob | null> {
  if (!videoFile.type.startsWith('video/')) return null;

  return new Promise((resolve) => {
    const url = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const cleanup = () => URL.revokeObjectURL(url);

    const capture = () => {
      try {
        const w = video.videoWidth || 720;
        const h = video.videoHeight || 720;
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          resolve(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            cleanup();
            resolve(blob);
          },
          'image/png',
          0.95
        );
      } catch {
        cleanup();
        resolve(null);
      }
    };

    video.onloadeddata = () => {
      if (video.duration && Number.isFinite(video.duration) && video.duration > 0.2) {
        video.currentTime = Math.min(0.5, video.duration * 0.2);
      } else {
        capture();
      }
    };
    video.onseeked = capture;
    video.onerror = () => {
      cleanup();
      resolve(null);
    };
  });
}

