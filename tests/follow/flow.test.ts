import { describe, expect, it } from 'vitest';
import { FlowFollower, FLOW_DEFAULTS } from '../../src/core/follow/flow';
import { PracticeSession, type SessionConfig } from '../../src/core/session';
import { Player, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { TempoMap } from '../../src/core/score/tempo';
import { parseAbc } from '../../src/core/score/abc';
import type { NoteEvent } from '../../src/core/types';
import { odeRH } from '../synth';

const on = (midi: number, time: number): NoteEvent => ({ kind: 'noteOn', midi, time, velocity: 0.6, confidence: 1, source: 'virtual' });

/** Ode to Joy RH at 120 bpm: 0.5 s per beat. The first note (E4) lands 2 s (lead-in) after t = 0. */
function follower() {
  const s = odeRH();
  const tempo = new TempoMap(s.tempoMap);
  const f = new FlowFollower(s.notes, { tempo, startBeat: 0, ...FLOW_DEFAULTS, minConfidence: 0.5 });
  f.sync(0);
  return { s, f, tempo };
}

describe('flow follower', () => {
  it('flows at tempo while the learner keeps up, without ever stopping', () => {
    const { s, f } = follower();
    // Play every note exactly when it lands: land time = 2 s lead-in + beat * 0.5 s.
    const moments = f.moments;
    for (let t = 0; t <= 2 + moments[moments.length - 1].startBeat * 0.5 + 3; t += 0.01) {
      const cur = f.current;
      if (cur && 2 + cur.startBeat * 0.5 <= t) for (const n of cur.notes) f.onNote(on(n.midi, t));
      f.tick(t);
      expect(f.waiting).toBe(false);
    }
    expect(f.done).toBe(true);
    const { results } = f.finish();
    expect(results).toHaveLength(s.notes.length);
    expect(results.every((r) => r.verdict === 'perfect')).toBe(true);
  });

  it('stops just past a missed note, waits, then flows on from there', () => {
    const { f } = follower();
    // First note lands at 2 s. Nobody plays: the music stops at 2 s + late grace.
    f.tick(1.9);
    expect(f.waiting).toBe(false);
    f.tick(5);
    expect(f.waiting).toBe(true);
    const stopped = f.viewBeat(5);
    expect(stopped).toBeCloseTo(FLOW_DEFAULTS.lateGraceSec / 0.5, 3);
    expect(f.viewBeat(8)).toBeCloseTo(stopped, 6); // still waiting three seconds later
    // A wrong key does not move the music.
    expect(f.onNote(on(62, 8))[0].type).toBe('wrong');
    expect(f.waiting).toBe(true);
    // The right key releases it; the music carries on from where it stopped.
    const fb = f.onNote(on(64, 9));
    expect(fb.some((x) => x.type === 'advance')).toBe(true);
    expect(f.waiting).toBe(false);
    f.tick(9.5);
    expect(f.viewBeat(9.5)).toBeCloseTo(stopped + 1, 3); // half a second = one beat later
    const r = f.finish().results[0];
    expect(r.verdict).toBe('wrong');
    expect(r.playedMidi).toBe(62);
  });

  it('a note a little late keeps flowing and counts as perfect; waiting makes it late', () => {
    const { f } = follower();
    f.tick(2.05);
    f.onNote(on(64, 2.08)); // 80 ms late, inside the grace
    expect(f.finish().results[0].verdict).toBe('perfect');
    // Second note (E4 again) lands at 2.5 s; play it at 3 s, after the music stopped.
    f.tick(3);
    expect(f.waiting).toBe(true);
    f.onNote(on(64, 3));
    expect(f.finish().results[1].verdict).toBe('late');
  });

  it('counts a press while the key is lit, ignores a far too early one', () => {
    const { f } = follower();
    f.tick(1);
    expect(f.onNote(on(64, 1))).toEqual([]); // 1 s early: ignored
    expect(f.index).toBe(0);
    f.tick(1.8);
    const fb = f.onNote(on(64, 1.8)); // 0.2 s early: counts
    expect(fb.some((x) => x.type === 'advance')).toBe(true);
  });

  it('wrong keys during a rest are extra notes, not wrong ones', () => {
    const { f } = follower();
    f.tick(0.5);
    expect(f.onNote(on(70, 0.5))[0].type).toBe('extra');
  });
});

class Ticks implements TickSource {
  cbs = new Set<() => void>();
  onTick(cb: () => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
  run() {
    for (const cb of [...this.cbs]) cb();
  }
}

const TWO_HANDS = `X:1
T:Two hands
M:4/4
L:1/4
Q:1/4=120
K:C
V:1
E D C D | E E E2 |]
V:2 clef=bass
C,4 | G,,4 |]`;

describe('flowing mode session', () => {
  it('plays the other hand in time and holds it while waiting', async () => {
    const score = parseAbc(TWO_HANDS);
    let t = 1;
    const ticks = new Ticks();
    const sink = new RecordingSink();
    const player = new Player(() => t, ticks, sink, sink);
    player.setScore(score);
    const played: { midi: number; at: number }[] = [];
    const cfg: SessionConfig = {
      mode: 'flow',
      hands: 'R',
      tempoFactor: 1,
      range: null,
      loop: false,
      ramp: { enabled: false, start: 1, step: 0.05, target: 1 },
      preset: 'standard',
      source: 'virtual',
      accompaniment: true,
      appAudioAllowed: true,
      metronome: false,
      subdivision: 1,
      countInBars: 0,
      chordWindow: 0.12,
      confidenceThreshold: 0.55,
    };
    const s = new PracticeSession(score, cfg, {
      player,
      now: () => t,
      onTick: (cb) => ticks.onTick(cb),
      isHeld: () => false,
      playNow: (notes) => played.push(...notes.map((n) => ({ midi: n.midi, at: t }))),
    });
    let result = null as ReturnType<typeof s.stop>;
    s.finished.on((r) => (result = r));
    s.start();
    const step = (until: number, each?: () => void) => {
      while (t < until - 1e-9) {
        t += 0.01;
        each?.();
        ticks.run();
      }
    };
    // Lead-in: 2 s. The left hand's C2 plays when the first bar lands (t = 3).
    step(2.95);
    expect(played).toEqual([]);
    step(3.05);
    expect(played.map((p) => p.midi)).toEqual([48]);
    // Nobody plays the right hand: the music waits, so bar 2's G1 does not play.
    step(8);
    expect(played).toHaveLength(1);
    // Now play everything as it lands; the left hand comes in with bar 2.
    step(20, () => {
      const f = s.currentFollower as FlowFollower;
      const cur = f.current;
      if (cur && f.viewBeat(t) >= cur.startBeat - 0.1) for (const n of cur.notes) s.handleNote(on(n.midi, t));
    });
    expect(played.map((p) => p.midi)).toEqual([48, 43]);
    await Promise.resolve(); // the take finishes in a microtask
    expect(result).not.toBeNull();
    expect(result!.mode).toBe('flow');
    expect(result!.accuracy).toBe(1);
  });
});
