import { useEffect, useRef } from 'react';
import type { Score } from '../../core/types';
import type { TimingVerdict } from '../../core/judge/types';
import { isBlackKey } from '../../core/music';
import { ledgerSteps, makeSmoother, noteShape, staffStep, stemUp, type NoteShape } from '../../core/kid/staff';
import { practiceLive, verdictHex } from '../practice/live';
import { KID_STAFF_BG, OK } from '../design/palette';
import { kidColor, kidLabel } from './colors';

interface Props {
  /** Melody only. */
  score: Score;
  lookAheadSec: number;
}

/** A note the music waited for still counts as right for a child: show it green, not grey. */
export function kidMarkColor(mark: TimingVerdict, dark: boolean): string {
  return verdictHex(mark === 'late' || mark === 'early' ? 'perfect' : mark, dark);
}

/**
 * Kid staff view: real written notes (heads, stems, flags, dots, sharps), black on baby-pink paper,
 * slide from right to left along a treble staff to the play line, and stop there when Flow
 * waits. The letter name sits under the staff as a reading aid. Canvas, decoupled from React.
 */
export function KidStaff({ score, lookAheadSec }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    // Black notes on baby-pink paper, in light and dark themes alike.
    const ink = OK.ink;
    const col = { bg: KID_STAFF_BG, text: OK.ink, line: OK.ink };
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
      // Staff: 5 lines; space between lines `s`; room for stems above B5 and the letters below.
      // The treble staff takes the top half, leaving the bottom half for a bass staff later.
      const s = Math.max(10, Math.min(22, h / 23));
      // Centre the band from the letters (step -9.5) to above B5 (step 12.5) in the top half.
      const bottom = h / 4 + 0.75 * s;
      const yOf = (step: number) => bottom - (step * s) / 2;
      const clefRight = s * 3.2;
      const letterY = yOf(-8.5);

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
      ctx.lineWidth = 1.5;
      for (const m of score.measures) {
        // Just before the bar's first note, as in printed music (not through the note head).
        const x = playX + (m.startBeat - beat) * pxPerBeat - s * 1.4;
        if (x < clefRight || x > w + 2) continue;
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
        if (x + s * 3 < clefRight || x - s * 3 > w) continue;
        const step = staffStep(n.midi);
        const y = yOf(step);
        // Black until played; then green for right, red for wrong.
        const fill = mark ? kidMarkColor(mark, false) : ink;
        const past = x < playX - s && !!mark;
        const shape = noteShape(n.durationBeats);
        const rx = s * (shape.stem ? 0.7 : 0.8);
        const ry = s * 0.52;
        ctx.globalAlpha = past ? 0.35 : 1;
        // Ledger lines.
        ctx.strokeStyle = col.text;
        ctx.lineWidth = 1.5;
        for (const ls of ledgerSteps(step)) {
          const ly = Math.round(yOf(ls)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x - rx * 1.7, ly);
          ctx.lineTo(x + rx * 1.7, ly);
          ctx.stroke();
        }
        // Time to play: a glow round the note at the play line.
        if (!mark && Math.abs(x - playX) < pxPerBeat * 0.6) {
          ctx.fillStyle = kidColor(n.midi); // the glow matches the key's colour
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.arc(x, y, s * 1.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        drawNote(ctx, x, y, step, s, rx, ry, shape, fill, ink, col.bg);
        if (isBlackKey(n.midi)) drawSharp(ctx, x - rx - s * 0.75, y, s, ink);
        // Letter name under the staff, a small aid while the child learns to read the notes.
        ctx.fillStyle = col.text;
        ctx.font = `500 ${Math.round(s * 0.8)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(kidLabel(n.midi), x, letterY);
        ctx.globalAlpha = 1;
      }
      // Clef last, over a plain margin, so notes that have gone by slide under it.
      ctx.fillStyle = col.bg;
      ctx.fillRect(0, yOf(12), clefRight, yOf(-7) - yOf(12));
      ctx.strokeStyle = col.text;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const y = Math.round(yOf(i * 2)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(clefRight, y);
        ctx.stroke();
      }
      drawTrebleClef(ctx, s * 1.6, yOf(2), s, ink);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [score, lookAheadSec]);

  return (
    <div className="falling-wrap">
      <canvas ref={ref} aria-label="Notes on a music staff" role="img" />
    </div>
  );
}

type Ctx = CanvasRenderingContext2D;

/** One written note: head (filled or hollow), stem, flags and dot, the head in the note's colour. */
function drawNote(ctx: Ctx, x: number, y: number, step: number, s: number, rx: number, ry: number, shape: NoteShape, fill: string, ink: string, bg: string) {
  const tilt = shape.stem ? -0.35 : 0;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (!shape.filled) {
    // The hole of a half or whole note.
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * (shape.stem ? 0.62 : 0.45), ry * (shape.stem ? 0.42 : 0.62), shape.stem ? -0.6 : 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const lw = Math.max(2, s * 0.1);
  if (shape.stem) {
    const up = stemUp(step);
    const sx = up ? x + rx * 0.93 - lw / 2 : x - rx * 0.93 + lw / 2;
    const tip = up ? y - s * 3.5 : y + s * 3.5;
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sx, up ? y - ry * 0.3 : y + ry * 0.3);
    ctx.lineTo(sx, tip);
    ctx.stroke();
    const dir = up ? 1 : -1; // flags hang down from an up stem and rise from a down stem
    ctx.fillStyle = ink;
    for (let f = 0; f < shape.flags; f++) {
      const ty = tip + dir * f * s * 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, ty);
      ctx.bezierCurveTo(sx + s * 0.15, ty + dir * s * 0.9, sx + s * 1.15, ty + dir * s * 1.2, sx + s * 0.75, ty + dir * s * 2.3);
      ctx.bezierCurveTo(sx + s * 0.95, ty + dir * s * 1.4, sx + s * 0.2, ty + dir * s * 1.1, sx, ty + dir * s * 0.75);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (shape.dotted) {
    // A dot on a line moves up into the space.
    const dy = step % 2 === 0 ? -s / 2 : 0;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x + rx + s * 0.45, y + dy, s * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A sharp sign: two upright strokes and two thick rising bars. */
function drawSharp(ctx: Ctx, cx: number, cy: number, s: number, ink: string) {
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.2, s * 0.07);
  ctx.beginPath();
  for (const dx of [-0.17, 0.17]) {
    ctx.moveTo(cx + dx * s, cy - s * 1.25 + (dx < 0 ? 0.1 * s : 0));
    ctx.lineTo(cx + dx * s, cy + s * 1.15 + (dx < 0 ? 0.1 * s : 0));
  }
  ctx.stroke();
  ctx.lineWidth = Math.max(2, s * 0.2);
  ctx.beginPath();
  for (const dy of [-0.38, 0.38]) {
    ctx.moveTo(cx - s * 0.42, cy + dy * s + s * 0.12);
    ctx.lineTo(cx + s * 0.42, cy + dy * s - s * 0.12);
  }
  ctx.stroke();
}

/**
 * Treble (G) clef drawn as one smooth stroke through points around the G line (in staff spaces,
 * y down): the spiral round G, up through the top loop, down the spine to the hook and its ball.
 */
const CLEF: readonly [number, number][] = [
  [0.15, 0.05], [0.5, -0.35], [0.2, -0.85], [-0.45, -0.75], [-0.85, -0.05], [-0.6, 0.8], [0.15, 1.1], [0.85, 0.65],
  [1.0, -0.25], [0.65, -1.25], [0.05, -2.3], [-0.2, -3.3], [-0.05, -4.3], [0.4, -4.75], [0.62, -4.15], [0.35, -3.2],
  [0.2, -2.0], [0.15, 0], [0.15, 2.2], [0.0, 3.2], [-0.4, 3.45], [-0.65, 3.05],
];

function drawTrebleClef(ctx: Ctx, cx: number, gy: number, s: number, ink: string) {
  const pts = CLEF.map(([px, py]) => [cx + px * s, gy + py * s] as const);
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(2, s * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  // Catmull-Rom through the points, as cubic Béziers.
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  const end = pts[pts.length - 1];
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(end[0] + s * 0.1, end[1], s * 0.28, 0, Math.PI * 2);
  ctx.fill();
}
