import { KID_NOTE_COLORS } from '../design/palette';
import { noteLetter, noteLetterIndex } from '../../core/kid/kid';

export const kidColor = (midi: number): string => KID_NOTE_COLORS[noteLetterIndex(midi)];
export const kidLabel = (midi: number): string => noteLetter(midi);

/** Best stars per kid song (IndexedDB key). */
export const KID_STARS_KEY = 'kidStars';
