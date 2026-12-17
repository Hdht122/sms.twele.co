// Zero-dependency Web Audio API fintech notification chime engine.
// Automatically unlocks on first user gesture so iOS Safari & Android play crisp dings reliably.

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let sharedCtx: AudioContext | null = null;
let listenersBound = false;
let lastDingAtMs = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx) return sharedCtx;
  const Ctor = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function primeNotificationAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

function bindGestureUnlock(): void {
  if (typeof window === 'undefined' || listenersBound) return;
  listenersBound = true;
  const unlock = () => {
    primeNotificationAudio();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

bindGestureUnlock();

function scheduleBellTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const gain = ctx.createGain();
  const harmonicGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, now);

  // Soft 2nd harmonic adds crisp glass-bell shimmer like mobile banking chimes
  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(frequency * 2, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  harmonicGain.gain.setValueAtTime(0.0001, now);
  harmonicGain.gain.exponentialRampToValueAtTime(peakGain * 0.22, now + 0.012);
  harmonicGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec * 0.65);

  osc.connect(gain);
  harmonic.connect(harmonicGain);
  gain.connect(ctx.destination);
  harmonicGain.connect(ctx.destination);

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + durationSec + 0.03);
  harmonic.stop(now + durationSec + 0.03);
}

/**
 * Crisp two-tone fintech success "ding!" for completed purchases, bills, virtual numbers, and top-ups.
 */
export function playSuccessDing(): void {
  const nowMs = Date.now();
  if (nowMs - lastDingAtMs < 250) return;
  lastDingAtMs = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      // Bright C6 -> E6 fintech confirmation chime
      scheduleBellTone(ctx, 1046.5, 0, 0.32, 0.16);
      scheduleBellTone(ctx, 1318.51, 0.085, 0.44, 0.18);
    } catch {
      // Ignore audio hardware restrictions
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(trigger)
      .catch(() => {});
  } else {
    trigger();
  }
}

/**
 * Bright three-note notification chime when an incoming SMS verification OTP arrives.
 */
export function playOtpArrivalDing(): void {
  const nowMs = Date.now();
  if (nowMs - lastDingAtMs < 350) return;
  lastDingAtMs = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      // Uplifting G5 -> C6 -> E6 arrival chime
      scheduleBellTone(ctx, 783.99, 0, 0.24, 0.14);
      scheduleBellTone(ctx, 1046.5, 0.085, 0.28, 0.15);
      scheduleBellTone(ctx, 1318.51, 0.17, 0.46, 0.18);
    } catch {
      // Ignore audio hardware restrictions
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(trigger)
      .catch(() => {});
  } else {
    trigger();
  }
}
