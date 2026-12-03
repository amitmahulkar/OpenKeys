import { isBlackKey, pitchClass } from '../music';

/**
 * Treble-staff position of a key, in half staff spaces above the bottom line (E4 = 0, F4 = 1,
 * G4 = 2 … F5 = 8, middle C = -2). A black key sits on the line or space of the white key below it.
 */
export function staffStep(midi: number): number {
  const white = isBlackKey(midi) ? midi - 1 : midi;
  const letter = [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6][pitchClass(white)];
  const octave = Math.floor(white / 12) - 1;
  return letter + 7 * octave - 30;
}

/** Ledger lines a note needs (steps of the lines, below the staff or above it). */
export function ledgerSteps(step: number): number[] {
  const out: number[] = [];
  for (let s = -2; s >= step; s -= 2) out.push(s);
  for (let s = 10; s <= step; s += 2) out.push(s);
  return out;
}

/** How a note of a given length is written: hollow or filled head, stem, flags and a dot. */
export interface NoteShape {
  filled: boolean;
  stem: boolean;
  flags: number;
  dotted: boolean;
}

/** The written note for a length in beats (quarter notes), rounded down to the nearest common value. */
export function noteShape(beats: number): NoteShape {
  const e = 1e-6;
  if (beats >= 4 - e) return { filled: false, stem: false, flags: 0, dotted: beats >= 6 - e };
  if (beats >= 2 - e) return { filled: false, stem: true, flags: 0, dotted: beats >= 3 - e };
  if (beats >= 1 - e) return { filled: true, stem: true, flags: 0, dotted: beats >= 1.5 - e };
  if (beats >= 0.5 - e) return { filled: true, stem: true, flags: 1, dotted: beats >= 0.75 - e };
  return { filled: true, stem: true, flags: 2, dotted: false };
}

/** Stems go up for notes below the middle line (B4) and down from it upward, as in printed music. */
export function stemUp(step: number): boolean {
  return step < 4;
}

/**
 * Smooths a clock that advances in steps (the audio clock updates every few milliseconds) into
 * steady movement: between steps it moves on at the last measured speed, never more than one step
 * ahead, and stops when the clock stops (Flow waiting).
 */
export function makeSmoother(maxAheadMs = 40) {
  let raw = NaN;
  let rawAt = 0;
  let speed = 0; // units per ms
  return (value: number, nowMs: number): number => {
    if (value !== raw) {
      if (!Number.isNaN(raw) && nowMs > rawAt) speed = Math.max(0, (value - raw) / (nowMs - rawAt));
      if (Number.isNaN(raw) || value < raw) speed = 0;
      raw = value;
      rawAt = nowMs;
      return value;
    }
    const dt = nowMs - rawAt;
    if (dt > maxAheadMs) return raw; // the clock stopped (Flow is waiting): stay put
    return raw + speed * dt;
  };
}
