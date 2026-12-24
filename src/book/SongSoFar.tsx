// The whole song of the reader, with the parts from all chapters.

import type { JSX } from "react";
import { TrackStrip } from "../editor/TrackStrip.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { useSession } from "../session/useSession.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { createReaderSong, findPart, PARTS } from "./parts.ts";

/** Show the parts that the reader has, and let the reader hear them together. */
export function SongSoFar({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const isEmpty = song.tracks.length === 0;
  const range = { from: 0, to: song.bars };

  /** Play the song one time from the start, or stop it. */
  function togglePlay(): void {
    if (!state.isPlaying) {
      session.setLoop(null);
      session.setStart(0);
    }
    session.togglePlay();
  }

  function startAgain(): void {
    const question = "This will delete every part of your song in the book. Continue?";
    if (confirm(question)) session.replaceSong(createReaderSong());
  }

  return (
    <AppletFrame title="Your song so far" isOwnSong>
      <ul className="ss-book-parts">
        {PARTS.map(({ id, name }) => {
          const track = findPart(song, id);
          return (
            <li key={id} className="ss-book-part">
              {track ? (
                <label className="ss-book-check">
                  <input
                    type="checkbox"
                    checked={!track.muted}
                    onChange={() =>
                      session.send({ type: "setMix", trackId: id, muted: !track.muted })
                    }
                  />
                  {name}
                </label>
              ) : (
                <span className="ss-book-part-name">{name}</span>
              )}
              <div className="ss-book-part-music">
                {track ? (
                  <TrackStrip
                    song={song}
                    trackId={id}
                    range={range}
                    playhead={<Playhead player={player} range={range} song={song} />}
                  />
                ) : (
                  <span className="ss-book-part-empty">Nothing yet</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="ss-book-tools">
        <PlayButton label="Play the song" isPlaying={state.isPlaying} onToggle={togglePlay} />
        <button type="button" className="ss-button" disabled={isEmpty} onClick={book.openInStudio}>
          Open a copy in the studio
        </button>
        <button type="button" className="ss-button" disabled={isEmpty} onClick={startAgain}>
          Start a new song
        </button>
      </div>
      <p className="ss-book-small">
        Your song is saved in this browser, so you can close the book and pick it up again later.
      </p>
    </AppletFrame>
  );
}
