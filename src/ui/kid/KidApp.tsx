import { useEffect, useRef, useState } from "react";
import { BUILT_IN_SONGS } from "../../core/content/songs";
import { builtInScore, importedScores } from "../../core/progress/library";
import { kvGet } from "../../core/progress/db";
import { KID_BACKING, withBacking } from "../../core/kid/backing";
import {
  KID_MY_SONGS,
  KID_SONG_GROUPS,
  openingNotes,
  type KidSong,
} from "../../core/kid/kid";
import { webMidiSupported } from "../../core/input/midi/midi";
import { getSettings, useApp } from "../store";
import { runtime } from "../runtime";
import { practice } from "../practice/controller";
import { Icon } from "../components/Icon";
import { KidPlay } from "./KidPlay";
import { kidColor, kidLabel, KID_STARS_KEY } from "./colors";
import { KID_NOTE_COLORS } from "../design/palette";

interface KidGroup {
  title: string;
  songs: KidSong[];
}

/** Built-in songs: the easy melody with this project's backing part as the left hand. */
const GROUPS: KidGroup[] = KID_SONG_GROUPS.map((g) => ({
  title: g.title,
  songs: g.ids.flatMap((id) => {
    const song = BUILT_IN_SONGS.find((s) => s.id === id);
    if (!song) return [];
    const score = withBacking(builtInScore(song, "easy"), KID_BACKING[song.id]);
    return [{ id: song.id, title: song.title, score }];
  }),
}));

/** Songs a grown-up imported in the Library (kept on this device only), played as written. */
function useMySongs(): KidSong[] {
  const [songs, setSongs] = useState<KidSong[]>([]);
  useEffect(() => {
    void importedScores()
      .then((scores) =>
        setSongs(scores.map((score) => ({ id: score.id, title: score.title, score }))),
      )
      .catch(() => setSongs([]));
  }, []);
  return songs;
}

/**
 * Kid mode: a separate, simple shell for a young child. A picture song picker, then the song in
 * Flow mode with big coloured keys and falling notes. Everything grown-up (sheet music, course,
 * microphone, settings) is out of reach; a grown-up leaves by holding the corner button.
 */
export function KidApp() {
  const [song, setSong] = useState<KidSong | null>(null);

  // The child plays the real piano: never the microphone. Pick MIDI up if it was chosen before.
  useEffect(() => {
    const s = getSettings();
    if (s.inputSource === "mic")
      runtime.setSource(webMidiSupported() ? "midi" : "virtual");
    if (getSettings().inputSource === "midi" && !runtime.midi)
      void runtime.startMidi();
  }, []);

  return (
    <div
      className="kid-app"
      style={{ "--kid-star": KID_NOTE_COLORS[2] } as React.CSSProperties}
    >
      <GrownUpExit />
      {song ? (
        <KidPlay key={song.id} song={song} onBack={() => setSong(null)} />
      ) : (
        <KidSongs onPick={setSong} />
      )}
    </div>
  );
}

function KidSongs({ onPick }: { onPick: (s: KidSong) => void }) {
  const mySongs = useMySongs();
  const groups = mySongs.length
    ? [...GROUPS, { title: KID_MY_SONGS, songs: mySongs }]
    : GROUPS;
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => {
    void kvGet<Record<string, number>>(KID_STARS_KEY)
      .then((b) => setBest(b ?? {}))
      .catch(() => setBest({}));
  }, []);
  return (
    <div className="kid-songs">
      <h1 className="kid-title">Pick a song</h1>
      {groups.map((group) => (
        <section
          key={group.title}
          className="kid-group"
          aria-label={group.title}
        >
          <h2 className="kid-group-title">{group.title}</h2>
          <div className="kid-grid">
            {group.songs.map((song) => {
              const notes = openingNotes(song.score);
              const stars = best[song.id] ?? 0;
              return (
                <button
                  key={song.id}
                  className="kid-song"
                  onClick={() => {
                    // This click is the gesture that lets the app's sound start.
                    void runtime.ensureAudio();
                    onPick(song);
                  }}
                >
                  <span className="kid-dots" aria-hidden="true">
                    {notes.map((m, i) => (
                      <span
                        key={i}
                        className="kid-dot"
                        style={{ background: kidColor(m) }}
                      >
                        {kidLabel(m)}
                      </span>
                    ))}
                  </span>
                  <span className="kid-song-title">{song.title}</span>
                  <span
                    className="kid-stars"
                    role="img"
                    aria-label={`${stars} of 3 stars`}
                  >
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={`kid-star${i < stars ? " earned" : ""}`}
                      >
                        <Icon name="star" size={28} />
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

const HOLD_MS = 2000;

/** Corner button: hold it for two seconds to leave kid mode (a tap does nothing). */
function GrownUpExit() {
  const update = useApp((s) => s.updateSettings);
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const stop = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  const begin = (e: React.PointerEvent) => {
    e.preventDefault();
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      practice.stop(false);
      update({ kidMode: false });
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className={`kid-exit${holding ? " holding" : ""}`}>
      {holding && (
        <span className="kid-exit-hint">Keep holding to leave kid mode</span>
      )}
      <button
        className="icon-btn soft"
        aria-label="Grown-ups: hold to leave kid mode"
        title="Grown-ups: hold to leave kid mode"
        onPointerDown={begin}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Icon name="settings" size={18} />
      </button>
    </div>
  );
}
