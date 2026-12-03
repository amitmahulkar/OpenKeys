import type { ExpectedNoteEvidence, NoteEvent, ScoreEvent, ScoreNote } from '../types';
import type { ExtraNote, NoteResult } from '../judge/types';
import { buildMoments, buildScoreEvents } from '../score/events';
import type { TempoMap } from '../score/tempo';
import type { Follower, FollowerFeedback } from './types';

export interface FlowOptions {
  /** Score time at practice tempo. */
  tempo: TempoMap;
  /** First beat of the take (the lead-in counts down to it). */
  startBeat: number;
  /** Seconds of music before the first note, so the first notes can fall into view. */
  leadInSec: number;
  /** A note played up to this long after it lands costs nothing: the music keeps flowing. */
  lateGraceSec: number;
  /** A right key pressed up to this long before its note lands counts for that note. */
  earlyWindowSec: number;
  /** Minimum confidence for a mic note to count. */
  minConfidence: number;
}

export const FLOW_DEFAULTS = { leadInSec: 2, lateGraceSec: 0.12, earlyWindowSec: 0.3 } as const;

/**
 * Flowing mode: the music runs at the chosen tempo like play-along, but when a note reaches the
 * keys and has not been played, the music stops just past it and waits (like Wait mode), then
 * flows on from there once the right key(s) are pressed. Wrong keys never move the music.
 *
 * The gate follows Pianly's practice gate (github.com/KeerCode/Pianly, src/practice/practiceGate.js,
 * MIT): a small late grace so normal timing jitter never stalls the music, a stop point just past
 * the landing, and an early window so a right key pressed while it is lit (or up to 0.3 s early) counts.
 *
 * The follower owns its own score clock (`pos`, seconds of score time at practice tempo), advanced
 * by `sync(now)` from tick, viewBeat and every note, so all of them agree on where the music is.
 */
export class FlowFollower implements Follower {
  readonly kind = 'flow';
  readonly timingJudged = false;
  readonly moments: ScoreEvent[];
  index = 0;
  /** Score position in seconds (practice tempo); starts before the first note by the lead-in. */
  private pos: number;
  private lastNow: number | null = null;
  /** Did the music stop for the current moment? */
  private stalledHere = false;
  private struck = new Map<number, number>();
  private firstWrong: { midi: number; time: number } | null = null;
  private moveTime = -1;
  private results = new Map<string, NoteResult>();
  private readonly endSec: number;
  done = false;

  constructor(notes: readonly ScoreNote[], private readonly opts: FlowOptions) {
    this.moments = buildMoments(buildScoreEvents(notes));
    this.pos = opts.tempo.beatToSec(opts.startBeat) - opts.leadInSec;
    const last = this.moments[this.moments.length - 1];
    this.endSec = last ? this.landSec(last) + Math.min(2, Math.max(0.5, ...last.notes.map((n) => opts.tempo.durationSec(n.startBeat, n.durationBeats)))) : this.pos;
    if (!this.moments.length) this.done = true;
  }

  get current(): ScoreEvent | null {
    return this.moments[this.index] ?? null;
  }

  /** Is the music stopped, waiting for the learner? */
  get waiting(): boolean {
    const cur = this.current;
    return !!cur && this.pos >= this.landSec(cur) + this.opts.lateGraceSec - 1e-9;
  }

  /** Current score position in beats (for the accompaniment). */
  get beat(): number {
    return this.opts.tempo.secToBeat(this.pos);
  }

  /**
   * How early a right key may be pressed for the current moment: the early window, or as long
   * as its key is already lit (`upcoming`), whichever is longer. A key that is lit always counts.
   */
  private earlyLimit(ev: ScoreEvent): number {
    return Math.max(this.opts.earlyWindowSec, 0.6 * this.opts.tempo.secPerBeatAt(ev.startBeat));
  }

  private landSec(ev: ScoreEvent): number {
    return this.opts.tempo.beatToSec(ev.startBeat);
  }

  /** Moves the score clock to `now`, stopping it just past an unplayed note. */
  sync(now: number): void {
    if (this.lastNow === null) this.lastNow = now;
    const dt = now - this.lastNow;
    if (dt <= 0) return;
    this.lastNow = now;
    const cur = this.current;
    const next = this.pos + dt;
    if (cur) {
      const hold = this.landSec(cur) + this.opts.lateGraceSec;
      if (next >= hold) {
        this.stalledHere = true;
        this.pos = Math.max(this.pos, hold);
        return;
      }
    }
    this.pos = next;
  }

  onNote(e: NoteEvent): FollowerFeedback[] {
    if (e.kind !== 'noteOn' || this.done) return [];
    if (e.confidence < this.opts.minConfidence) return [];
    this.sync(e.time);
    return this.strike(e.midi, e.time, e.confidence);
  }

  onEvidence(ev: ExpectedNoteEvidence, now: number): FollowerFeedback[] {
    const cur = this.current;
    if (!cur || ev.onsetTime === undefined || ev.presence < 0.5) return [];
    if (!cur.notes.some((n) => n.id === ev.scoreNoteId)) return [];
    this.sync(now);
    return this.strike(ev.midi, ev.onsetTime ?? now, ev.presence);
  }

  private strike(midi: number, time: number, confidence: number): FollowerFeedback[] {
    const cur = this.current;
    if (!cur) return [];
    const ahead = this.landSec(cur) - this.pos; // seconds until the current note lands
    const note = cur.notes.find((n) => n.midi === midi);
    if (!note) {
      // Re-striking a note of the previous moment right after moving on is not a mistake.
      const prev = this.moments[this.index - 1];
      if (prev && prev.notes.some((n) => n.midi === midi) && time - this.moveTime < 0.25) return [];
      // Nothing is due yet (a rest or a long note): an extra key, not a wrong one.
      if (ahead > this.earlyLimit(cur)) return [{ type: 'extra', midi, time, confidence }];
      if (!this.firstWrong) this.firstWrong = { midi, time };
      const near = nearestByPitch(cur.notes.filter((n) => !this.struck.has(n.midi)), midi) ?? nearestByPitch(cur.notes, midi);
      return [{ type: 'wrong', midi, nearNoteId: near?.id, time, confidence }];
    }
    // Far too early: ignore it (the note will wait for a fresh press when it lands).
    if (ahead > this.earlyLimit(cur)) return [];
    const out: FollowerFeedback[] = [];
    if (!this.struck.has(midi)) {
      const verdict = this.firstWrong ? 'wrong' : this.stalledHere ? 'late' : 'perfect';
      this.results.set(note.id, {
        noteId: note.id,
        midi,
        hand: note.hand,
        measure: note.measure,
        startBeat: note.startBeat,
        verdict,
        playedMidi: this.firstWrong?.midi,
        playedTime: time,
        confidence,
      });
      out.push({ type: 'hit', noteId: note.id, midi, verdict: verdict === 'perfect' ? 'perfect' : verdict === 'late' ? 'late' : 'ok', time });
    }
    this.struck.set(midi, time);
    if (cur.notes.every((n) => this.struck.has(n.midi))) out.push(...this.advance(time));
    return out;
  }

  private advance(time: number): FollowerFeedback[] {
    this.moveTime = time;
    this.index++;
    this.struck.clear();
    this.firstWrong = null;
    this.stalledHere = false;
    return [{ type: 'advance', eventIndex: this.index }];
  }

  /** Skip the current moment (the learner gives up on it). */
  skip(now: number): FollowerFeedback[] {
    const cur = this.current;
    if (!cur) return [];
    this.sync(now);
    const out: FollowerFeedback[] = [];
    for (const n of cur.notes) {
      if (!this.results.has(n.id)) {
        this.results.set(n.id, { noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: 'missed', confidence: 1 });
        out.push({ type: 'miss', noteId: n.id, midi: n.midi });
      }
    }
    return [...out, ...this.advance(now)];
  }

  tick(now: number): FollowerFeedback[] {
    this.sync(now);
    if (!this.done && !this.current && this.pos >= this.endSec) {
      this.done = true;
      return [{ type: 'done' }];
    }
    return [];
  }

  viewBeat(now: number): number {
    this.sync(now);
    return this.beat;
  }

  upcoming(now: number): ScoreEvent[] {
    this.sync(now);
    const cur = this.current;
    if (!cur) return [];
    // Light the keys a little before the note lands, and keep them lit while waiting.
    if (this.landSec(cur) - this.pos > this.earlyLimit(cur)) return [];
    return [{ ...cur, notes: cur.notes.filter((n) => !this.struck.has(n.midi)) }];
  }

  expectedNear(now: number) {
    this.sync(now);
    const cur = this.current;
    if (!cur || this.landSec(cur) - this.pos > this.earlyLimit(cur) + 0.1) return [];
    return cur.notes.filter((n) => !this.struck.has(n.midi)).map((n) => ({ id: n.id, midi: n.midi, time: now }));
  }

  finish(): { results: NoteResult[]; extras: ExtraNote[] } {
    // Only notes the learner reached are judged.
    return { results: [...this.results.values()], extras: [] };
  }
}

function nearestByPitch(notes: readonly ScoreNote[], midi: number): ScoreNote | undefined {
  let best: ScoreNote | undefined;
  for (const n of notes) if (!best || Math.abs(n.midi - midi) < Math.abs(best.midi - midi)) best = n;
  return best;
}
