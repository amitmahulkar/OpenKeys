import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuiltInSong } from '../../core/content/songs';
import { builtInScore } from '../../core/progress/library';
import { TempoMap } from '../../core/score/tempo';
import { KID_BACKING, withBacking } from '../../core/kid/backing';
import type { Score } from '../../core/types';
import { kvGet, kvSet } from '../../core/progress/db';
import { cheerFor, KID_KEY_RANGE, kidStars } from '../../core/kid/kid';
import { useDark, useMedia } from '../hooks';
import { useApp } from '../store';
import { runtime } from '../runtime';
import { practice } from '../practice/controller';
import { FallingNotes } from '../practice/FallingNotes';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { InputStatus } from '../components/InputStatus';
import { Icon } from '../components/Icon';
import { kidColor, kidLabel, KID_STARS_KEY } from './colors';
import { chime, cheer } from './sounds';
import { KidStaff } from './KidStaff';

/** Kid songs flow a little slower than written; Flow mode waits for missed notes anyway. */
const KID_TEMPO = 0.8;
/** Seconds of falling notes on screen. */
const LOOK_AHEAD = 3.5;
/** The first note starts just above the top of the screen, so the child sees where it will land. */
const LEAD_IN = LOOK_AHEAD + 0.3;
/** The staff shows twice as much music, so its notes move half as fast (calmer to read). */
const STAFF_LOOK_AHEAD = 2 * LOOK_AHEAD;
const STAFF_LEAD_IN = STAFF_LOOK_AHEAD + 0.3;
/** After a song ends, piano keys wait this long before they can start it again. */
const RESTART_GUARD_MS = 2500;

/**
 * One song in kid mode: the right hand in Flow mode, the app playing the left hand along.
 * Only the right-hand notes fall; keys and notes share one colour per note name.
 */
export function KidPlay({ song, onBack }: { song: BuiltInSong; onBack: () => void }) {
  const dark = useDark();
  const short = useMedia('(max-height: 620px)');
  const view = useApp((s) => s.settings.kidView);
  const music = useApp((s) => s.settings.kidMusic);
  const updateSettings = useApp((s) => s.updateSettings);
  // The melody with this project's backing part as the left hand (the app plays it).
  const score = useMemo(() => withBacking(builtInScore(song, 'easy'), KID_BACKING[song.id]), [song]);
  const melody = useMemo(() => ({ ...score, notes: score.notes.filter((n) => n.hand !== 'L') }), [score]);
  const { low, high } = KID_KEY_RANGE;
  const total = useMemo(() => melody.notes.filter((n) => !n.tiedFromPrevious).length, [melody]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<{ stars: number; text: string } | null>(null);
  const endedAt = useRef(-Infinity);

  useEffect(() => {
    practice.setScore(score);
    return () => practice.setScore(null);
  }, [score]);

  const start = useCallback(() => {
    setDone(null);
    void runtime.ensureAudio();
    void practice.start({ mode: 'flow', hands: 'R', tempoFactor: KID_TEMPO, range: null, loop: false, leadInSec: view === 'staff' ? STAFF_LEAD_IN : LEAD_IN, accompaniment: music });
  }, [view, music]);

  /** Listen: the app plays the song (with its backing music when that is on) at the same speed, without waiting. */
  const listen = useCallback(() => {
    setDone(null);
    void runtime.ensureAudio();
    // Listen has no lead-in of its own: count in for as many bars as the first notes need to fall.
    void practice.start({ mode: 'listen', hands: music ? 'both' : 'R', tempoFactor: KID_TEMPO, range: null, loop: false, metronome: false, countInBars: countInBarsFor(score, view === 'staff' ? STAFF_LEAD_IN : LEAD_IN), accompaniment: music });
  }, [score, view, music]);

  useEffect(() => {
    const offs = [
      practice.stateChange.on((st) => setRunning(st !== 'idle' && st !== 'finished')),
      practice.feedback.on((fb) => {
        if (fb.type === 'hit') chime();
      }),
      practice.takeEnded.on((res) => {
        endedAt.current = performance.now();
        if (!res) return;
        const stars = kidStars(res.accuracy, res.notes.length >= total);
        cheer(stars);
        setDone({ stars, text: cheerFor(stars) });
        void kvGet<Record<string, number>>(KID_STARS_KEY)
          .then((b) => kvSet(KID_STARS_KEY, { ...(b ?? {}), [song.id]: Math.max(b?.[song.id] ?? 0, stars) }))
          .catch(() => undefined);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [song.id, total]);

  // Any piano key starts the song (or plays it again), so the child never needs the mouse.
  useEffect(
    () =>
      runtime.bus.events.on((e) => {
        if (e.kind !== 'noteOn' || practice.running) return;
        if (performance.now() - endedAt.current < RESTART_GUARD_MS) return;
        start();
      }),
    [start],
  );

  const back = () => {
    practice.stop(false);
    onBack();
  };

  return (
    <div className="kid-play">
      <div className="kid-bar">
        <button className="icon-btn soft kid-back" onClick={back} aria-label="Back to the songs" title="Back to the songs">
          <Icon name="arrow-left" size={24} />
        </button>
        <span className="kid-play-title">{song.title}</span>
        <div className="seg kid-view-switch" role="group" aria-label="How the notes move">
          {(
            [
              ['falling', 'Falling notes'],
              ['staff', 'Music staff'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} aria-pressed={view === v} onClick={() => updateSettings({ kidView: v })}>
              {label}
            </button>
          ))}
        </div>
        <div className="seg kid-music-switch" role="radiogroup" aria-label="Background music">
          <span className="kid-music-label">
            <Icon name="music" size={20} /> Music
          </span>
          {(
            [
              [true, 'On'],
              [false, 'Off'],
            ] as const
          ).map(([on, label]) => (
            <button key={label} role="radio" aria-checked={music === on} aria-pressed={music === on} disabled={running} onClick={() => updateSettings({ kidMusic: on })}>
              {label}
            </button>
          ))}
        </div>
        {running && (
          <button className="btn kid-stop" onClick={() => practice.stop(false)}>
            <Icon name="square" size={20} /> Stop
          </button>
        )}
      </div>
      <div className="kid-stage">
        {view === 'staff' ? (
          <KidStaff score={melody} lookAheadSec={STAFF_LOOK_AHEAD} />
        ) : (
          <FallingNotes score={melody} low={low} high={high} hands="R" lookAheadSec={LOOK_AHEAD} dark={dark} showNames noteColor={kidColor} noteLabel={kidLabel} />
        )}
        {!running && !done && (
          <div className="kid-overlay">
            <div className="row kid-actions">
              <button className="btn primary kid-big" onClick={start}>
                <Icon name="play" size={28} /> Play
              </button>
              <button className="btn kid-big" onClick={listen}>
                <Icon name="volume-2" size={28} /> Listen
              </button>
            </div>
            <p className="kid-hint">Or press any key on the piano to play</p>
          </div>
        )}
        {done && !running && (
          <div className="kid-overlay" role="dialog" aria-label="Song finished">
            <div className="kid-result-stars" role="img" aria-label={`${done.stars} of 3 stars`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={`kid-star${i < done.stars ? ' earned' : ''}`} style={{ animationDelay: `${i * 180}ms` }}>
                  <Icon name="star" size={short ? 64 : 96} strokeWidth={2.5} />
                </span>
              ))}
            </div>
            <div className="kid-cheer">{done.text}</div>
            <div className="row kid-actions">
              <button className="btn primary kid-big" onClick={start}>
                <Icon name="rotate-ccw" size={24} /> Play again
              </button>
              <button className="btn kid-big" onClick={listen}>
                <Icon name="volume-2" size={24} /> Listen
              </button>
              <button className="btn kid-big" onClick={back}>
                <Icon name="list-music" size={24} /> Songs
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="kid-bottom">
        <InputStatus />
        <PianoKeyboard
          low={low}
          high={high}
          height={short ? 120 : 200}
          labels="none"
          noteColor={kidColor}
          noteLabel={kidLabel}
          onPress={(m, v, t) => {
            void runtime.ensureAudio();
            runtime.virtual.press(m, t, v);
          }}
          onRelease={(m, t) => runtime.virtual.release(m, t)}
        />
      </div>
    </div>
  );
}

/** Count-in bars so the first notes of Listen fall from the top of the screen (at least one bar). */
export function countInBarsFor(score: Score, leadIn = LEAD_IN): number {
  const tm = new TempoMap(score.tempoMap, KID_TEMPO);
  const first = score.measures[0];
  const barSec = first ? tm.durationSec(first.startBeat, first.lengthBeats) : 2;
  return Math.max(1, Math.ceil(leadIn / barSec));
}
