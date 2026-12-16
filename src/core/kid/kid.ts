import { isBlackKey, pitchClass } from '../music';
import type { Score } from '../types';

/** A song in kid mode: the child plays the right hand, the app plays the left hand along. */
export interface KidSong {
  /** Key for the child's stars: the built-in song id, or the imported score's id. */
  id: string;
  title: string;
  score: Score;
}

/** Title of the kid-mode row that lists songs a grown-up added in the Library. */
export const KID_MY_SONGS = 'My songs';

/** Built-in songs offered in kid mode, in groups from easiest. */
export const KID_SONG_GROUPS: readonly { title: string; ids: readonly string[] }[] = [
  { title: 'Very easy', ids: ['hotCrossBuns', 'mary', 'twinkle', 'baaBaa', 'rowboat', 'londonBridge', 'jingle', 'oldMacDonald'] },
  { title: 'A bit harder', ids: ['frere', 'itsyBitsy', 'yankeeDoodle', 'thisOldMan', 'brahmsLullaby', 'aucLair', 'saints'] },
  { title: 'Classical', ids: ['ode', 'minuetG', 'canCan'] },
];

export const KID_SONG_IDS: readonly string[] = KID_SONG_GROUPS.flatMap((g) => g.ids);

/** Letter index (C=0 … B=6) of a key; a black key takes the letter of the white key below it. */
export function noteLetterIndex(midi: number): number {
  const pc = pitchClass(isBlackKey(midi) ? midi - 1 : midi);
  return [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6][pc];
}

/** Letter on a key or falling note: C … B, with a sharp sign on black keys (F♯). */
export function noteLetter(midi: number): string {
  return 'CDEFGAB'[noteLetterIndex(midi)] + (isBlackKey(midi) ? '♯' : '');
}

/**
 * Kid mode always shows the same three octaves, C3 to B5 (middle C in the middle), so the keys
 * never move between songs.
 */
export const KID_KEY_RANGE = { low: 48, high: 83 } as const;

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
