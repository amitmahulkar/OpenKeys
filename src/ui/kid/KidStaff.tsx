import { useEffect, useRef } from 'react';
import type { Score } from '../../core/types';
import type { TimingVerdict } from '../../core/judge/types';
import { ledgerSteps, makeSmoother, staffStep } from '../../core/kid/staff';
import { practiceLive, verdictHex } from '../practice/live';
import { OK, canvasColors } from '../design/palette';
import { kidColor, kidLabel } from './colors';

interface Props {
  /** Melody only. */
  score: Score;
  lookAheadSec: number;
  dark: boolean;
}

/** A note the music waited for still counts as right for a child: show it green, not grey. */
export function kidMarkColor(mark: TimingVerdict, dark: boolean): string {
  return verdictHex(mark === 'late' || mark === 'early' ? 'perfect' : mark, dark);
}

/**
 * Kid staff view (like the big-note view of popular piano apps): big coloured note heads with
 * their letter slide from right to left along a treble staff to the play line, and stop there
 * when Flow waits. Long notes trail a bar for their length. Canvas, decoupled from React.
 */
export function KidStaff({ score, lookAheadSec, dark }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const col = canvasColors(dark);
    const ink = dark ? OK.white : OK.ink;
    const notes = [...score.notes].filter((n) => !n.tiedFromPrevious).sort((a, b) => a.startBeat - b.startBeat);
    const smooth = makeSmoother();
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

    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!w || !h) return;
      const now = performance.now();
      const beat = smooth(practiceLive.getBeat(), now);
      const spb = practiceLive.secPerBeat || 0.5;
      const playX = Math.round(w * 0.18);
      const visBeats = Math.max(1, lookAheadSec / spb);
      const pxPerBeat = (w - playX) / visBeats;
      // Staff: 5 lines; space between lines `s`; room for G3 below and B5 above.
      const s = Math.max(16, Math.min(36, h / 11));
      const bottom = h / 2 + 2 * s - s * 0.5;
      const yOf = (step: number) => bottom - (step * s) / 2;
      const r = s * 0.85;

      ctx.fillStyle = col.bg;
      ctx.fillRect(0, 0, w, h);
      // Staff lines.
      ctx.strokeStyle = col.text;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const y = Math.round(yOf(i * 2)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Bar lines.
      ctx.strokeStyle = col.line;
      ctx.lineWidth = 2;
      for (const m of score.measures) {
        // Just before the bar's first note, as in printed music (not through the note head).
        const x = playX + (m.startBeat - beat) * pxPerBeat - r * 1.6;
        if (x < -2 || x > w + 2) continue;
        ctx.beginPath();
        ctx.moveTo(x, yOf(8));
        ctx.lineTo(x, yOf(0));
        ctx.stroke();
      }
      // Play line.
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(playX - 2, yOf(12), 4, yOf(-7) - yOf(12));
      ctx.globalAlpha = 1;

      for (const n of notes) {
        const mark = practiceLive.marks.get(n.id);
        // A note still to play never slides past the line: it waits on it.
        const x = mark ? playX + (n.startBeat - beat) * pxPerBeat : Math.max(playX, playX + (n.startBeat - beat) * pxPerBeat);
        const len = n.durationBeats * pxPerBeat;
        if (x + len < -r || x - r > w) continue;
        const step = staffStep(n.midi);
        const y = yOf(step);
        const fill = mark ? kidMarkColor(mark, dark) : kidColor(n.midi);
        const past = x < playX - r && !!mark;
        ctx.globalAlpha = past ? 0.35 : 1;
        // Ledger lines.
        ctx.strokeStyle = col.text;
        ctx.lineWidth = 1.5;
        for (const ls of ledgerSteps(step)) {
          const ly = Math.round(yOf(ls)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x - r * 1.5, ly);
          ctx.lineTo(x + r * 1.5, ly);
          ctx.stroke();
        }
        // Length trail.
        if (len > r * 2) {
          ctx.fillStyle = fill;
          ctx.globalAlpha = past ? 0.2 : 0.4;
          ctx.fillRect(x, y - r * 0.35, len - r * 0.6, r * 0.7);
          ctx.globalAlpha = past ? 0.35 : 1;
        }
        // Time to play: a halo at the play line.
        const due = !mark && Math.abs(x - playX) < pxPerBeat * 0.6;
        if (due) {
          ctx.fillStyle = fill;
          ctx.globalAlpha = 0.3;
          ctx.beginPath();
          ctx.arc(x, y, r * 1.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        // Head with its letter.
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = mark ? OK.white : OK.ink;
        ctx.font = `500 ${Math.round(r * (kidLabel(n.midi).length > 1 ? 0.85 : 1.1))}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(kidLabel(n.midi), x, y + 1);
        ctx.globalAlpha = 1;
      }
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [score, lookAheadSec, dark]);

  return (
    <div className="falling-wrap">
      <canvas ref={ref} aria-label="Notes on a music staff" role="img" />
    </div>
  );
}
