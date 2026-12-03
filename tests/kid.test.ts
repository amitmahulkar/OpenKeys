import { describe, expect, it } from 'vitest';
import { kidKeyRange, kidStars, noteLetter, openingNotes, KID_SONG_IDS } from '../src/core/kid/kid';
import { songById } from '../src/core/content/songs';
import { builtInScore } from '../src/core/progress/library';

describe('kid mode helpers', () => {
  it('names keys by letter, black keys take the white key below', () => {
    expect([60, 62, 64, 65, 67, 69, 71, 72].map(noteLetter).join('')).toBe('CDEFGABC');
    expect(noteLetter(61)).toBe('C');
    expect(noteLetter(70)).toBe('A');
  });

  it('shows a big, C-based key range around the song', () => {
    expect(kidKeyRange([60, 64, 67, 69])).toEqual({ low: 60, high: 76 });
    expect(kidKeyRange([62, 79])).toEqual({ low: 60, high: 81 });
  });

  it('gives a finished song at least one star', () => {
    expect(kidStars(0.2, true)).toBe(1);
    expect(kidStars(0.75, true)).toBe(2);
    expect(kidStars(0.95, true)).toBe(3);
    expect(kidStars(0, false)).toBe(0);
  });

  it('every kid song exists, has a left hand to accompany, and fits on the kid keyboard', () => {
    for (const id of KID_SONG_IDS) {
      const song = songById(id);
      expect(song, id).toBeTruthy();
      const s = builtInScore(song!, 'easy');
      expect(s.notes.some((n) => n.hand === 'L'), id).toBe(true);
      const r = kidKeyRange(s.notes.filter((n) => n.hand !== 'L').map((n) => n.midi));
      expect(r.high - r.low, id).toBeLessThanOrEqual(26);
      expect(openingNotes(s)).toHaveLength(5);
    }
    expect(openingNotes(builtInScore(songById('mary')!, 'easy')).map(noteLetter).join('')).toBe('EDCDE');
  });
});
