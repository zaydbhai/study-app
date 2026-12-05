export type SoundKind = 'timer' | 'success' | 'notify' | 'error';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay restriction errors
    });
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine'
): void {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function playSound(kind: SoundKind, enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay restriction errors
    });
  }

  try {
    if (kind === 'timer') {
      // Two-bar ascending study chime (C5 - E5 - G5 - C6)
      scheduleTone(ctx, 523.25, 0.0, 0.28, 0.14, 'triangle');
      scheduleTone(ctx, 659.25, 0.14, 0.28, 0.14, 'triangle');
      scheduleTone(ctx, 783.99, 0.28, 0.34, 0.15, 'triangle');
      scheduleTone(ctx, 1046.5, 0.44, 0.55, 0.16, 'sine');
      return;
    }

    if (kind === 'success') {
      scheduleTone(ctx, 659.25, 0.0, 0.18, 0.11, 'sine');
      scheduleTone(ctx, 880.0, 0.11, 0.26, 0.12, 'sine');
      return;
    }

    if (kind === 'error') {
      scheduleTone(ctx, 293.66, 0.0, 0.18, 0.11, 'triangle');
      scheduleTone(ctx, 220.0, 0.15, 0.24, 0.11, 'triangle');
      return;
    }

    // Subtle notification ping
    scheduleTone(ctx, 783.99, 0.0, 0.22, 0.09, 'sine');
  } catch {
    // Never break UI if Web Audio fails
  }
}
