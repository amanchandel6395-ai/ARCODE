import type { VisemeCue } from '@/lib/portal-types';

export interface LipSyncFrame {
  jawOpen: number;      // 0..1 vertical mouth opening
  mouthWidth: number;   // 0..1 horizontal stretch (ee/smile)
  mouthRound: number;   // 0..1 lip rounding (oh/oo)
  energy: number;       // 0..1 speech energy for gesture modulation
  viseme: VisemeCue['value'];
}

const VISEME_SHAPES: Record<VisemeCue['value'], Omit<LipSyncFrame, 'energy' | 'viseme'>> = {
  X: { jawOpen: 0.0, mouthWidth: 0.2, mouthRound: 0.0 },
  A: { jawOpen: 0.05, mouthWidth: 0.1, mouthRound: 0.1 }, // closed M/B/P
  B: { jawOpen: 0.28, mouthWidth: 0.55, mouthRound: 0.15 }, // K/S/T
  C: { jawOpen: 0.52, mouthWidth: 0.65, mouthRound: 0.1 }, // EH/AE
  D: { jawOpen: 0.85, mouthWidth: 0.45, mouthRound: 0.2 }, // AA
  E: { jawOpen: 0.48, mouthWidth: 0.2, mouthRound: 0.65 }, // AO/ER
  F: { jawOpen: 0.25, mouthWidth: 0.1, mouthRound: 0.85 }, // UW/OW
  G: { jawOpen: 0.18, mouthWidth: 0.35, mouthRound: 0.15 }, // F/V
  H: { jawOpen: 0.42, mouthWidth: 0.4, mouthRound: 0.2 }, // L
};

export class LipSyncEngine {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private cues: VisemeCue[] = [];
  private ttsActive = false;
  private ttsWordPulse = 0;
  private ttsLastWordAt = 0;
  private currentFrame: LipSyncFrame = {
    jawOpen: 0,
    mouthWidth: 0.2,
    mouthRound: 0,
    energy: 0,
    viseme: 'X',
  };
  private onCompleteCb?: () => void;
  private muted = false;
  private volume = 1.0;

  constructor(options?: { visemes?: VisemeCue[] | null; volume?: number; onComplete?: () => void }) {
    if (options?.visemes?.length) this.cues = options.visemes;
    if (typeof options?.volume === 'number') this.volume = options.volume;
    this.onCompleteCb = options?.onComplete;
  }

  public startAudioFile(url: string) {
    this.stop();
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    audio.volume = this.muted ? 0 : this.volume;
    this.audioEl = audio;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      this.audioCtx = ctx;
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Fallback gracefully if CORS blocks WebAudio MediaElementSource
      this.analyser = null;
    }

    audio.onended = () => {
      this.resetFrame();
      this.onCompleteCb?.();
    };

    audio.play().catch(() => {});
  }

  public startTTS(text: string, lang = 'hi-IN') {
    this.stop();
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.volume = this.muted ? 0 : this.volume;
    utter.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
    if (match) utter.voice = match;

    this.ttsActive = true;
    this.ttsWordPulse = 0.6;
    this.ttsLastWordAt = performance.now();

    utter.onboundary = (ev) => {
      const char = text[ev.charIndex]?.toLowerCase() || 'a';
      this.ttsLastWordAt = performance.now();
      this.ttsWordPulse = /[aeiou]/.test(char) ? 0.9 : 0.65;
    };

    utter.onend = () => {
      this.ttsActive = false;
      this.resetFrame();
      this.onCompleteCb?.();
    };

    utter.onerror = () => {
      this.ttsActive = false;
      this.resetFrame();
    };

    window.speechSynthesis.speak(utter);
  }

  public pause() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && this.ttsActive) {
      window.speechSynthesis.pause();
    }
  }

  public resume() {
    if (this.audioEl && this.audioEl.paused) {
      this.audioEl.play().catch(() => {});
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && this.ttsActive) {
      window.speechSynthesis.resume();
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.audioEl) this.audioEl.volume = muted ? 0 : this.volume;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audioEl && !this.muted) this.audioEl.volume = this.volume;
  }

  public stop() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.freqData = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && this.ttsActive) {
      window.speechSynthesis.cancel();
    }
    this.ttsActive = false;
    this.resetFrame();
  }

  private resetFrame() {
    this.currentFrame = {
      jawOpen: 0,
      mouthWidth: 0.2,
      mouthRound: 0,
      energy: 0,
      viseme: 'X',
    };
  }

  public sample(): LipSyncFrame {
    // 1. If explicit Rhubarb viseme cues exist and audio is playing, use exact timeline
    if (this.audioEl && !this.audioEl.paused && this.cues.length > 0) {
      const t = this.audioEl.currentTime;
      const cue = this.cues.find((c) => t >= c.start && t <= c.end);
      if (cue) {
        const shape = VISEME_SHAPES[cue.value] || VISEME_SHAPES.X;
        this.currentFrame = { ...shape, energy: shape.jawOpen, viseme: cue.value };
        return this.currentFrame;
      }
    }

    // 2. Real-time FFT formant analysis from Web Audio API AnalyserNode
    if (this.analyser && this.freqData && this.audioEl && !this.audioEl.paused) {
      this.analyser.getByteFrequencyData(this.freqData);
      let lowMid = 0;
      let highMid = 0;
      for (let i = 2; i < 18; i++) lowMid += this.freqData[i];
      for (let i = 18; i < 48; i++) highMid += this.freqData[i];
      const jaw = Math.min(1, (lowMid / (16 * 255)) * 2.1);
      const sibilant = Math.min(1, (highMid / (30 * 255)) * 2.4);
      const viseme: VisemeCue['value'] =
        jaw < 0.08 ? 'X' : jaw > 0.65 ? 'D' : sibilant > 0.4 ? 'B' : jaw > 0.35 ? 'C' : 'E';

      this.currentFrame = {
        jawOpen: jaw,
        mouthWidth: 0.2 + sibilant * 0.55,
        mouthRound: Math.max(0, jaw * 0.6 - sibilant * 0.4),
        energy: Math.max(jaw, sibilant),
        viseme,
      };
      return this.currentFrame;
    }

    // 3. TTS boundary-driven deterministic envelope
    if (this.ttsActive) {
      const elapsedSinceWord = (performance.now() - this.ttsLastWordAt) / 1000;
      const decay = Math.max(0, 1 - elapsedSinceWord * 2.4);
      const syllableWave = 0.5 + 0.5 * Math.sin(performance.now() * 0.022);
      const jaw = Math.min(1, this.ttsWordPulse * decay * (0.45 + 0.55 * syllableWave));
      this.currentFrame = {
        jawOpen: jaw,
        mouthWidth: 0.25 + jaw * 0.35,
        mouthRound: jaw * 0.3,
        energy: jaw,
        viseme: jaw > 0.5 ? 'D' : jaw > 0.2 ? 'C' : 'A',
      };
      return this.currentFrame;
    }

    this.resetFrame();
    return this.currentFrame;
  }
}
