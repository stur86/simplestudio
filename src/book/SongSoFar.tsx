// The whole song of the reader, with the parts from all chapters.

import type { JSX } from "react";
import { useSession } from "../session/useSession.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { readerScale, scaleName } from "./harmony.ts";
import { PartList } from "./PartList.tsx";
import { createReaderSong } from "./parts.ts";
import { useQuestion } from "./Question.tsx";

/** Show the parts that the reader has, and let the reader hear them together. */
export function SongSoFar({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const scale = readerScale(song);
  const isEmpty = song.tracks.length === 0;
  const [ask, question] = useQuestion();

  /** Play the song one time from the start, or stop it. */
  function togglePlay(): void {
    if (!state.isPlaying) {
      session.setLoop(null);
      session.setStart(0);
    }
    session.togglePlay();
  }

  function startAgain(): void {
    ask("This will delete every part of your song in the book. Continue?", () => {
      session.replaceSong(createReaderSong());
    });
  }

  return (
    <AppletFrame title="Your song so far" isOwnSong>
      <p>
        <strong>{song.title}</strong>, {Math.round(song.tempo)} beats per minute, {song.beatsPerBar}{" "}
        beats per bar{scale && `, ${scaleName(scale)}`}
      </p>
      <PartList
        song={song}
        player={player}
        onMute={(trackId, muted) => session.send({ type: "setMix", trackId, muted })}
      />
      <div className="ss-book-tools">
        <PlayButton
          label="Play the song"
          isPlaying={state.isPlaying}
          disabled={isEmpty}
          onToggle={togglePlay}
        />
        <button type="button" className="ss-button" disabled={isEmpty} onClick={book.openInStudio}>
          Open a copy in the studio
        </button>
        <button type="button" className="ss-button" disabled={isEmpty} onClick={startAgain}>
          Start a new song
        </button>
      </div>
      {question}
      <p className="ss-book-small">
        Your song is saved in this browser, so you can close the book and pick it up again later.
      </p>
    </AppletFrame>
  );
}
