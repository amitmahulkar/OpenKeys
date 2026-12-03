import { describe, expect, it } from 'vitest';
import { KID_KEY_RANGE, kidStars, noteLetter, openingNotes, KID_SONG_IDS } from '../src/core/kid/kid';
import { songById } from '../src/core/content/songs';
import { builtInScore } from '../src/core/progress/library';
import { ledgerSteps, makeSmoother, noteShape, staffStep, stemUp } from '../src/core/kid/staff';
import { backingNotes, chordPitchClasses, KID_BACKING, withBacking } from '../src/core/kid/backing';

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

describe('kid backing music', () => {
  it('reads chord symbols', () => {
    expect(chordPitchClasses('C')).toEqual([0, 4, 7]);
    expect(chordPitchClasses('Am')).toEqual([9, 0, 4]);
    expect(chordPitchClasses('G7')).toEqual([7, 11, 2, 5]);
    expect(chordPitchClasses('D')).toEqual([2, 6, 9]);
  });

  it('every kid song has a chart that fits its bars, under the melody', () => {
    for (const id of KID_SONG_IDS) {
      const s = builtInScore(songById(id)!, 'easy');
      const chart = KID_BACKING[id];
      expect(chart, id).toBeTruthy();
      const notes = backingNotes(s, chart);
      expect(notes.length, id).toBeGreaterThan(s.measures.length);
      const end = s.measures[s.measures.length - 1].startBeat + s.measures[s.measures.length - 1].lengthBeats;
      for (const n of notes) {
        expect(n.hand).toBe('L');
        expect(n.midi).toBeGreaterThanOrEqual(36);
        expect(n.midi).toBeLessThan(60);
        expect(n.startBeat + n.durationBeats, id).toBeLessThanOrEqual(end + 1e-6);
      }
      const k = withBacking(s, chart);
      expect(k.notes.filter((n) => n.hand !== 'L')).toEqual(s.notes.filter((n) => n.hand !== 'L'));
    }
  });

  it('4/4 is bass, chord, fifth, chord; 3/4 is bass, chord, chord; 6/8 is bass, chord', () => {
    const shape = (id: string, bar: number) => {
      const s = builtInScore(songById(id)!, 'easy');
      return backingNotes(s, KID_BACKING[id])
        .filter((n) => n.measure === bar)
        .reduce<string[]>((acc, n) => {
          const k = `${n.startBeat - s.measures[bar].startBeat}:${n.midi < 48 ? 'bass' : 'chord'}`;
          if (!acc.includes(k)) acc.push(k);
          return acc;
        }, []);
    };
    expect(shape('mary', 0)).toEqual(['0:bass', '1:chord', '2:bass', '3:chord']);
    expect(shape('brahmsLullaby', 1)).toEqual(['0:bass', '1:chord', '2:chord']);
    expect(shape('rowboat', 0)).toEqual(['0:bass', '1.5:chord']);
  });
});

describe('kid staff view', () => {
  it('writes each length as its note', () => {
    expect(noteShape(4)).toEqual({ filled: false, stem: false, flags: 0, dotted: false }); // whole
    expect(noteShape(3)).toEqual({ filled: false, stem: true, flags: 0, dotted: true }); // dotted half
    expect(noteShape(2)).toEqual({ filled: false, stem: true, flags: 0, dotted: false }); // half
    expect(noteShape(1.5)).toEqual({ filled: true, stem: true, flags: 0, dotted: true }); // dotted quarter
    expect(noteShape(1)).toEqual({ filled: true, stem: true, flags: 0, dotted: false }); // quarter
    expect(noteShape(0.5)).toEqual({ filled: true, stem: true, flags: 1, dotted: false }); // eighth
    expect(noteShape(0.25)).toEqual({ filled: true, stem: true, flags: 2, dotted: false }); // sixteenth
    expect(stemUp(0)).toBe(true); // E4 stem up
    expect(stemUp(4)).toBe(false); // B4 stem down
  });
  it('places keys on the treble staff', () => {
    expect(staffStep(64)).toBe(0); // E4 bottom line
    expect(staffStep(60)).toBe(-2); // middle C, first ledger line below
    expect(staffStep(77)).toBe(8); // F5 top line
    expect(staffStep(66)).toBe(staffStep(65)); // F♯ sits with F
    expect(staffStep(55)).toBe(-5); // G3
    expect(ledgerSteps(-5)).toEqual([-2, -4]);
    expect(ledgerSteps(11)).toEqual([10]);
    expect(ledgerSteps(4)).toEqual([]);
  });

  it('smooths a stepping clock and stops when it stops', () => {
    const s = makeSmoother(40);
    expect(s(1, 0)).toBe(1);
    expect(s(1.1, 10)).toBe(1.1); // 0.01 per ms
    expect(s(1.1, 15)).toBeCloseTo(1.15);
    expect(s(1.1, 100)).toBeCloseTo(1.1); // stopped
  });
});
