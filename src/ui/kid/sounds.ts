import { runtime } from '../runtime';

/** A soft, short bell over the piano for each right note (quiet so the keyboard stays in front). */
export function chime(): void {
  const eng = runtime.engine;
  if (!eng) return;
  const ctx = eng.ctx;
  const t = ctx.currentTime + 0.005;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 1568; // G6
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.06, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.4);
}

/** The end-of-song cheer: a quick rising arpeggio on the app piano. */
export function cheer(stars: number): void {
  const eng = runtime.engine;
  if (!eng) return;
  const notes = stars >= 3 ? [72, 76, 79, 84, 88] : stars === 2 ? [72, 76, 79, 84] : [72, 76, 79];
  notes.forEach((midi, i) => eng.player.playNow([{ midi, velocity: 0.55, durationSec: i === notes.length - 1 ? 1.2 : 0.3 }], 0.05 + i * 0.12));
}
