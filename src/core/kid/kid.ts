import { isBlackKey, pitchClass } from '../music';
import type { Score } from '../types';

/** Built-in songs offered in kid mode, easiest first. */
export const KID_SONG_IDS = ['mary', 'twinkle', 'ode', 'rowboat', 'frere', 'aucLair', 'jingle', 'saints'] as const;

/** Letter index (C=0 … B=6) of a key; a black key takes the letter of the white key below it. */
export function noteLetterIndex(midi: number): number {
  const pc = pitchClass(isBlackKey(midi) ? midi - 1 : midi);
  return [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6][pc];
}

export function noteLetter(midi: number): string {
  return 'CDEFGAB'[noteLetterIndex(midi)];
}

/** Keys to show: from the C at or below the lowest note, at least 17 keys, ending past the highest. */
export function kidKeyRange(midis: readonly number[]): { low: number; high: number } {
  if (!midis.length) return { low: 60, high: 76 };
  const lo = Math.min(...midis);
  const hi = Math.max(...midis);
  const low = lo - pitchClass(lo);
  let high = Math.max(hi + 1, low + 16);
  while (isBlackKey(high)) high++;
  return { low, high };
}

/** First few melody notes of a score (a song card's "picture"). */
export function openingNotes(score: Score, count = 5): number[] {
  return score.notes
    .filter((n) => n.hand !== 'L' && !n.tiedFromPrevious)
    .sort((a, b) => a.startBeat - b.startBeat || b.midi - a.midi)
    .filter((n, i, a) => i === 0 || n.startBeat !== a[i - 1].startBeat)
    .slice(0, count)
    .map((n) => n.midi);
}

/** Stars for a child: finishing the song always earns at least one. */
export function kidStars(accuracy: number, finished: boolean): 0 | 1 | 2 | 3 {
  if (accuracy >= 0.9) return 3;
  if (accuracy >= 0.7) return 2;
  return finished || accuracy > 0 ? 1 : 0;
}

/** Short cheer for the end screen (plain, no exclamation marks: design-system copy rules). */
export function cheerFor(stars: number): string {
  return stars >= 3 ? 'Super playing' : stars === 2 ? 'Great playing' : 'Nice work';
}
