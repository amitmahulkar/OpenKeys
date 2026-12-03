import type { Score, ScoreNote } from '../types';
import { timeSignatureAt } from '../score/tempo';

/**
 * Backing music for kid mode: a chord chart per song (one entry per bar, chords in a bar split it
 * evenly, "-" = no chord) turned into a simple "oom-pah" part, like a teacher playing along: the
 * bass note on the first pulse, the chord on the other pulses (the fifth in the bass on the third
 * pulse of a long chord). Original to this project, CC0; the melodies are public domain.
 */
export const KID_BACKING: Record<string, string> = {
  hotCrossBuns: 'C | C | C G | C',
  mary: 'C | C | G | C | C | C | G | C',
  twinkle: 'C | F C | F C | G7 C | C F | C G | C F | C G | C | F C | F C | G7 C',
  baaBaa: 'C | F C | F C | G7 C | C F | C G | C F | C G | C | F C | F C | G7 C',
  rowboat: 'C | C | C | C | C | C | G7 | C',
  londonBridge: 'C | C | G7 | C | C | C | G7 | C',
  jingle: 'C | C | C | C | F | C | D7 | G7 | C | C | C | C | F | C | G7 | C',
  oldMacDonald: 'C | F C | C G | C | C | F C | C G | C | C | C | C | C | C | F C | C G7 | C',
  frere: 'C | C | C | C | C | C | C | C',
  itsyBitsy: '- | C | C | G7 | C | C | C | G7 | C | C | C | G7 | C | C | C | G7 | C',
  yankeeDoodle: 'C | C G | C | C G | C | F | G7 | C',
  thisOldMan: 'C | C | F | G7 | C | C | G7 | C',
  brahmsLullaby: '- | C | C | F | C | G7 | G7 | G7 | C | F | C | F | C | F | C | G7 | C',
  aucLair: 'C | G | C G | C | C | G | C G | C | G | Dm | G | G | C | G | C G | C',
  saints: 'C | C | C | C | C | C | C | G7 | G7 | C | C | F | C | C | G7 | C',
  ode: 'C | G | C | G | C | G | C | G C | G | C G | C G | C G | C | G | C | G C',
  minuetG: 'G | G | C | G | Am | G | D | D | G | G | C | G | Am | G | D | G',
  canCan: 'C | G7 | C | C | G | G7 | C | G | C | G7 | C | C | G | G | C | C',
};

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Pitch classes of a chord symbol (C, Am, G7, F#m, Bb …): root first. */
export function chordPitchClasses(symbol: string): number[] {
  const m = /^([A-G])([#b]?)(m?)(7?)$/.exec(symbol.trim());
  if (!m) throw new Error(`Unknown chord "${symbol}"`);
  const root = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const pcs = [root, (root + (m[3] ? 3 : 4)) % 12, (root + 7) % 12];
  if (m[4]) pcs.push((root + 10) % 12);
  return pcs;
}

/** Bass notes C2–B2; chord notes in close position C3–B3, under the melody. */
const BASS_LOW = 36;
const CHORD_LOW = 48;

/** The backing notes for a score from its chord chart (hand "L", soft velocities). */
export function backingNotes(score: Score, chart: string): ScoreNote[] {
  const bars = chart.split('|').map((b) => b.trim().split(/\s+/).filter(Boolean));
  if (bars.length !== score.measures.length) throw new Error(`Chart has ${bars.length} bars, the score has ${score.measures.length}`);
  const out: ScoreNote[] = [];
  score.measures.forEach((m, mi) => {
    const chords = bars[mi];
    const ts = timeSignatureAt(score.timeSignatures, m.startBeat);
    const compound = ts.denominator === 8 && ts.numerator % 3 === 0;
    const pulse = compound ? 1.5 : 4 / ts.denominator;
    const seg = m.lengthBeats / chords.length;
    chords.forEach((sym, ci) => {
      if (sym === '-') return;
      const pcs = chordPitchClasses(sym);
      const start = m.startBeat + ci * seg;
      const pulses = Math.max(1, Math.round(seg / pulse));
      for (let p = 0; p < pulses; p++) {
        const beat = start + p * pulse;
        const dur = Math.min(pulse, start + seg - beat) * 0.9;
        const add = (midi: number, velocity: number) =>
          out.push({ id: `bk${out.length}`, midi, startBeat: beat, durationBeats: dur, measure: mi, hand: 'L', velocity });
        if (p === 0) add(BASS_LOW + pcs[0], 0.5);
        else if (p === 2 && pulses >= 4) add(BASS_LOW + pcs[2], 0.45);
        else for (const pc of pcs.slice(0, 3)) add(CHORD_LOW + pc, 0.32);
      }
    });
  });
  return out;
}

/** A kid-mode score: the melody (right hand) with the backing as the left hand. */
export function withBacking(score: Score, chart: string | undefined): Score {
  if (!chart) return score;
  const melody = score.notes.filter((n) => n.hand !== 'L');
  return { ...score, notes: [...melody, ...backingNotes(score, chart)].sort((a, b) => a.startBeat - b.startBeat) };
}
