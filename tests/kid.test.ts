import { describe, expect, it } from 'vitest';
import { KID_KEY_RANGE, kidStars, noteLetter, openingNotes, KID_SONG_IDS } from '../src/core/kid/kid';
import { songById } from '../src/core/content/songs';
import { builtInScore } from '../src/core/progress/library';

describe('kid mode helpers', () => {
  it('names keys by letter, black keys as the white key below plus a sharp', () => {
    expect([60, 62, 64, 65, 67, 69, 71, 72].map(noteLetter).join('')).toBe('CDEFGABC');
    expect(noteLetter(61)).toBe('C♯');
    expect(noteLetter(66)).toBe('F♯');
  });

  it('gives a finished song at least one star', () => {
    expect(kidStars(0.2, true)).toBe(1);
    expect(kidStars(0.75, true)).toBe(2);
    expect(kidStars(0.95, true)).toBe(3);
    expect(kidStars(0, false)).toBe(0);
  });

  it('every kid song exists, has a left hand to accompany, and its melody fits the three octaves', () => {
    for (const id of KID_SONG_IDS) {
      const song = songById(id);
      expect(song, id).toBeTruthy();
      const s = builtInScore(song!, 'easy');
      expect(s.notes.some((n) => n.hand === 'L'), id).toBe(true);
      for (const n of s.notes.filter((x) => x.hand !== 'L')) {
        expect(n.midi, id).toBeGreaterThanOrEqual(KID_KEY_RANGE.low);
        expect(n.midi, id).toBeLessThanOrEqual(KID_KEY_RANGE.high);
      }
      expect(openingNotes(s)).toHaveLength(5);
    }
    expect(openingNotes(builtInScore(songById('mary')!, 'easy')).map(noteLetter).join('')).toBe('EDCDE');
    expect(new Set(KID_SONG_IDS).size).toBe(KID_SONG_IDS.length);
    expect(KID_SONG_IDS).toHaveLength(18);
  });
});
