import { useEffect, useRef } from 'react';
import type { HandSelection, Score } from '../../core/types';
import { keyboardLayout } from '../components/PianoKeyboard';
import { midiToName } from '../../core/music';
import { practiceLive, verdictHex } from './live';
import { OK, canvasColors } from '../design/palette';
import { makeSmoother } from '../../core/kid/staff';

interface Props {
  score: Score;
  low: number;
  high: number;
  hands: HandSelection;
  lookAheadSec: number;
  dark: boolean;
  showNames: boolean;
  /** Kid mode: colour each note by its name (and always label it). */
  noteColor?: (midi: number) => string;
  /** Kid mode: note label text (default: the note name). */
  noteLabel?: (midi: number) => string;
}

/**
 * Falling-notes view (Synthesia style) on a 2D canvas at display rate, decoupled from React.
 * Bar length = duration; left/right hand in different colours; the hit line flashes per note.
 */
export function FallingNotes({ score, low, high, hands, lookAheadSec, dark, showNames, noteColor, noteLabel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const geo = new Map(keyboardLayout(low, high).map((k) => [k.midi, k]));
    const notes = [...score.notes].sort((a, b) => a.startBeat - b.startBeat);
    const maxDur = Math.max(4, ...notes.map((n) => n.durationBeats));
    const col = { ...canvasColors(dark), hit: dark ? OK.white : OK.ink };
    const practised = (h: string) => hands === 'both' || h === hands || (h === 'unknown' && hands === 'R');
    let raf = 0;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const lowerBound = (beat: number) => {
      let lo = 0;
      let hi = notes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (notes[mid].startBeat < beat) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };

    const smooth = makeSmoother();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!w || !h) return;
      // Kid mode: extrapolate between clock updates so the notes glide.
      const beat = noteColor ? smooth(practiceLive.getBeat(), performance.now()) : practiceLive.getBeat();
      const spb = practiceLive.secPerBeat || 0.5;
      const visBeats = Math.max(0.5, lookAheadSec / spb);
      const hitY = h - 6;
      const pxPerBeat = hitY / visBeats;
      const yOf = (b: number) => hitY - (b - beat) * pxPerBeat;
      ctx.fillStyle = col.bg;
      ctx.fillRect(0, 0, w, h);
      // Black-key lanes for orientation.
      ctx.fillStyle = col.lane;
      for (const k of geo.values()) if (k.black) ctx.fillRect((k.left / 100) * w, 0, (k.width / 100) * w, h);
      // Loop range shading.
      const loop = practiceLive.loop;
      if (loop) {
        ctx.fillStyle = OK.blue;
        ctx.globalAlpha = 0.07;
        const y0 = yOf(loop.endBeat);
        const y1 = yOf(loop.startBeat);
        ctx.fillRect(0, Math.max(0, y0), w, Math.min(h, y1) - Math.max(0, y0));
        ctx.globalAlpha = 1;
      }
      // Measure lines.
      ctx.strokeStyle = col.line;
      ctx.fillStyle = col.text;
      ctx.font = '500 11px Inter, system-ui, sans-serif';
      ctx.lineWidth = 1;
      for (const m of score.measures) {
        const y = yOf(m.startBeat);
        if (y < -2 || y > hitY) continue;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        ctx.fillText(String(m.number ?? m.index + 1), 4, y - 3);
      }
      // Notes in view.
      const from = lowerBound(beat - maxDur - 1);
      const end = beat + visBeats + 0.1;
      for (let i = from; i < notes.length; i++) {
        const n = notes[i];
        if (n.startBeat > end) break;
        const k = geo.get(n.midi);
        if (!k) continue;
        const mark = practiceLive.marks.get(n.id);
        // Kid mode: a note still to play rests on the keys while the music waits, never sinks into them.
        const sink = noteColor && !mark && practised(n.hand) ? Math.max(0, yOf(n.startBeat) - hitY) : 0;
        const yTop = yOf(n.startBeat + n.durationBeats) - sink;
        const yBot = yOf(n.startBeat) - sink;
        if (yBot < 0 || yTop > h) continue;
        const x = (k.left / 100) * w + 1;
        const bw = Math.max(3, (k.width / 100) * w - 2);
        let fill: string = noteColor && practised(n.hand) ? noteColor(n.midi) : n.hand === 'L' ? col.L : col.R;
        let alpha = practised(n.hand) ? 1 : 0.28;
        if (mark) {
          // Kid mode: a note the music waited for still counts as right, so it shows green.
          fill = verdictHex(noteColor && (mark === 'late' || mark === 'early') ? 'perfect' : mark, dark);
          if (mark === 'missed') alpha = 0.45;
        }
        // Kid mode: a glow round the bar when it is time to play it.
        if (noteColor && !mark && practised(n.hand) && n.startBeat - beat <= 0.6) {
          ctx.globalAlpha = 0.3;
          ctx.fillStyle = fill;
          ctx.fillRect(x - 6, Math.max(0, yTop - 6), bw + 12, Math.min(hitY, yBot + 6) - Math.max(0, yTop - 6));
          ctx.globalAlpha = 0.6;
          ctx.fillRect(x - 4, hitY - 12, bw + 8, 14);
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fill;
        ctx.fillRect(x, yTop, bw, Math.max(4, yBot - yTop - 1));
        if (k.black) {
          ctx.strokeStyle = OK.ink;
          ctx.strokeRect(x + 0.5, yTop + 0.5, bw - 1, Math.max(4, yBot - yTop - 1) - 1);
        }
        if (noteColor && practised(n.hand)) {
          // Kid mode: the letter always sits inside the bar, sized to fit it.
          const label = noteLabel ? noteLabel(n.midi) : midiToName(n.midi, false, false);
          const bh = Math.max(4, yBot - yTop - 1);
          const size = Math.max(9, Math.min(26, bw * (label.length > 1 ? 0.5 : 0.7), bh - 4));
          ctx.globalAlpha = 1;
          ctx.fillStyle = mark ? OK.white : OK.ink;
          ctx.font = `500 ${Math.round(size)}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, x + bw / 2, Math.max(yTop + bh / 2, yBot - Math.min(bh / 2, size)));
          ctx.textAlign = 'start';
          ctx.textBaseline = 'alphabetic';
        } else if (showNames && yBot - yTop > 16 && bw > 12) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = fill === col.L ? OK.ink : OK.white;
          ctx.font = '500 10px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(noteLabel ? noteLabel(n.midi) : midiToName(n.midi, false, false), x + bw / 2, yBot - 5);
          ctx.textAlign = 'start';
        }
        ctx.globalAlpha = 1;
      }
      // Hit line + flashes.
      ctx.fillStyle = col.hit;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(0, hitY, w, 2);
      ctx.globalAlpha = 1;
      const now = performance.now();
      for (const [midi, f] of practiceLive.flashes) {
        if (f.until < now) {
          practiceLive.flashes.delete(midi);
          continue;
        }
        const k = geo.get(midi);
        if (!k) continue;
        const a = Math.min(1, (f.until - now) / 200);
        ctx.globalAlpha = a;
        ctx.fillStyle = f.kind === 'hit' ? verdictHex('perfect', dark) : f.kind === 'wrong' ? verdictHex('wrong', dark) : OK.stone;
        const x = (k.left / 100) * w;
        ctx.fillRect(x - 2, hitY - 10, (k.width / 100) * w + 4, 16);
        ctx.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [score, low, high, hands, lookAheadSec, dark, showNames, noteColor, noteLabel]);

  return (
    <div className="falling-wrap">
      <canvas ref={canvasRef} aria-label="Falling notes" role="img" />
    </div>
  );
}
