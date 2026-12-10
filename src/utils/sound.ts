import type { AlertSoundPreset } from '../types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  volume: number
): void {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };

  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function playAlertSound(preset: AlertSoundPreset, volume = 0.85): void {
  if (preset === 'muted' || volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const v = Math.min(1, Math.max(0.05, volume)) * 0.45;

  switch (preset) {
    case 'race_horn': {
      scheduleTone(ctx, 440, 0, 0.25, 'sawtooth', v * 0.65);
      scheduleTone(ctx, 554.37, 0, 0.25, 'sawtooth', v * 0.55);
      scheduleTone(ctx, 440, 0.32, 0.25, 'sawtooth', v * 0.65);
      scheduleTone(ctx, 554.37, 0.32, 0.25, 'sawtooth', v * 0.55);
      scheduleTone(ctx, 659.25, 0.65, 0.55, 'sawtooth', v * 0.8);
      scheduleTone(ctx, 329.63, 0.65, 0.55, 'triangle', v * 0.7);
      break;
    }
    case 'pit_chime': {
      scheduleTone(ctx, 587.33, 0, 0.22, 'sine', v);
      scheduleTone(ctx, 783.99, 0.18, 0.25, 'sine', v);
      scheduleTone(ctx, 1046.5, 0.36, 0.55, 'triangle', v * 0.9);
      break;
    }
    case 'digital_beep': {
      for (let i = 0; i < 4; i++) {
        scheduleTone(ctx, 980, i * 0.22, 0.12, 'square', v * 0.5);
      }
      scheduleTone(ctx, 1320, 0.9, 0.4, 'square', v * 0.6);
      break;
    }
    case 'triple_klaxon': {
      for (let i = 0; i < 3; i++) {
        const offset = i * 0.34;
        scheduleTone(ctx, 370, offset, 0.24, 'sawtooth', v * 0.7);
        scheduleTone(ctx, 392, offset, 0.24, 'sawtooth', v * 0.7);
      }
      break;
    }
  }
}

export function playWarningChime(volume = 0.85): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const v = Math.min(1, Math.max(0.05, volume)) * 0.22;
  scheduleTone(ctx, 740, 0, 0.14, 'triangle', v);
  scheduleTone(ctx, 880, 0.15, 0.18, 'triangle', v);
}

export function playAddBookingChime(preset: AlertSoundPreset, volume = 0.85): void {
  if (preset === 'muted' || volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const v = Math.min(1, Math.max(0.05, volume)) * 0.16;
  scheduleTone(ctx, 660, 0, 0.08, 'triangle', v);
  scheduleTone(ctx, 990, 0.07, 0.13, 'triangle', v * 1.1);
}

export function playStartRaceChime(preset: AlertSoundPreset, volume = 0.85): void {
  if (preset === 'muted' || volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const v = Math.min(1, Math.max(0.05, volume)) * 0.2;
  scheduleTone(ctx, 523.25, 0, 0.09, 'sine', v);
  scheduleTone(ctx, 659.25, 0.08, 0.09, 'sine', v);
  scheduleTone(ctx, 1046.5, 0.16, 0.18, 'triangle', v * 1.15);
}
