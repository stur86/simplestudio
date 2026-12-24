// The sounds and the volumes of the reader's song.

import type { JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { audition } from "../applets/audition.ts";
import { CATEGORIES, PRESETS } from "../instruments/catalogue.ts";
import { useSession } from "../session/useSession.ts";
import type { Song } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";
import { Slider } from "../ui/Slider.tsx";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { setSound } from "./createExample.ts";
import { ErrorMessage, HistoryButtons, IdeaPicker, playBars } from "./EditTools.tsx";
import { findPart, PARTS } from "./parts.ts";
import type { PartId } from "./parts.ts";
import { SOUND_SETS } from "./variants.ts";
import type { SoundSet } from "./variants.ts";
import { wholeSong } from "./writing.ts";

/** Give the preset of a part; null for the drums, which have several. */
function presetOf(song: Song, id: PartId): string | null {
  const track = findPart(song, id);
  return track && !track.rows ? instrumentOf(song, track).presetId : null;
}

/** Let the reader choose a sound and a volume for each part. */
export function SoundWorkshop({ book }: { book: Book }): JSX.Element {
  const engine = useEngine();
  const { session, player } = book;
  const { song, state } = useSession(session);
  const parts = PARTS.filter(({ id }) => findPart(song, id));

  function choose(id: PartId, presetId: string): void {
    session.send(setSound(song, id, presetId));
    const track = findPart(session.getSong(), id);
    // During the playback, the reader hears the sound in the song.
    if (track && !track.rows && !player.isPlaying()) audition(engine, instrumentOf(session.getSong(), track));
  }

  /** Give all parts the sounds of a set, in one undo step. */
  function chooseSet({ presets }: SoundSet): void {
    session.send((["chords", "bass", "melody"] as const).flatMap((id) => setSound(song, id, presets[id])));
  }

  function togglePlay(): void {
    if (!state.isPlaying) playBars(session, wholeSong(song));
    session.togglePlay();
  }

  if (parts.length === 0) {
    return (
      <AppletFrame title="Your sounds" isOwnSong>
        <p>Your song has no parts yet, so there is nothing to give a sound to.</p>
      </AppletFrame>
    );
  }

  return (
    <AppletFrame title="Your sounds" isOwnSong>
      <div className="ss-book-tools">
        <PlayButton label="Play in a loop" isPlaying={state.isPlaying} onToggle={togglePlay} />
        <HistoryButtons session={session} />
      </div>
      <IdeaPicker ideas={SOUND_SETS} onUse={chooseSet} />
      <ul className="ss-book-sounds">
        {parts.map(({ id, name }) => {
          const presetId = presetOf(song, id);
          return (
            <li key={id} className="ss-book-sound">
              <strong>{name}</strong>
              {presetId === null ? (
                <span className="ss-book-small">Change single drums in the studio</span>
              ) : (
                <select
                  className="ss-select-input"
                  aria-label={`Sound of the ${name.toLowerCase()}`}
                  value={presetId}
                  onChange={(event) => choose(id, event.currentTarget.value)}
                >
                  {CATEGORIES.filter((category) => category.id !== "drums").map((category) => (
                    <optgroup key={category.id} label={category.name}>
                      {PRESETS.filter((preset) => preset.category === category.id).map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
              <Slider
                label={`Volume of the ${name.toLowerCase()}`}
                min={0}
                max={1}
                value={findPart(song, id)!.volume}
                format={(volume) => `${Math.round(volume * 100)}%`}
                onChange={(volume) => session.send({ type: "setMix", trackId: id, volume })}
              />
            </li>
          );
        })}
      </ul>
      <ErrorMessage session={session} />
    </AppletFrame>
  );
}
