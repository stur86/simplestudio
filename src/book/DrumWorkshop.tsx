// The place where the reader writes the drums of their own song.

import type { JSX } from "react";
import { useSession } from "../session/useSession.ts";
import { AppletFrame } from "./AppletFrame.tsx";
import { TempoSlider } from "./BeatControls.tsx";
import type { Book } from "./book.ts";
import { DrumRoll } from "./DrumRoll.tsx";
import { DRUM_IDEAS, hasOwnHits, ideaCommands, repeatBarsCommands } from "./drumPatterns.ts";
import type { DrumIdea } from "./drumPatterns.ts";
import { BarButtons, ErrorMessage, GridTools, IdeaPicker, SectionButtons, useGridPlayback } from "./EditTools.tsx";
import { findPart, startPart } from "./parts.ts";
import { useQuestion } from "./Question.tsx";
import { removePart } from "./sections.ts";
import { regionAt } from "./writing.ts";

const TRACK_ID = "drums";

/** Let the reader write a drum line, or decide to have none. */
export function DrumWorkshop({ book }: { book: Book }): JSX.Element {
  const { session } = book;
  const { song } = useSession(session);
  return (
    <AppletFrame title="Your drums" isOwnSong>
      {findPart(song, TRACK_ID) ? (
        <DrumEditor book={book} />
      ) : (
        <div className="ss-book-empty">
          <p>Your song has no drums yet.</p>
          <button
            type="button"
            className="ss-button ss-book-main"
            onClick={() => session.send(startPart(song, TRACK_ID, session.newId))}
          >
            Add drums
          </button>
        </div>
      )}
    </AppletFrame>
  );
}

/** Show the drum line with its tools. */
function DrumEditor({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const { range } = state;
  const playback = useGridPlayback(book, TRACK_ID);
  const [ask, question] = useQuestion();
  const region = regionAt(song, range.from);

  /** Write an idea. Hits that the reader wrote do not go without a question. */
  function write(idea: DrumIdea): void {
    const run = () => {
      session.send(ideaCommands(session.getSong(), TRACK_ID, idea, session.newId, region));
    };
    if (hasOwnHits(song, TRACK_ID, region)) ask("This will replace the drums you wrote. Continue?", run);
    else run();
  }

  function remove(): void {
    const run = () => void session.send(removePart(session.getSong(), TRACK_ID));
    if (hasOwnHits(song, TRACK_ID)) ask("Remove the drums from your song?", run);
    else run();
  }

  return (
    <>
      <GridTools session={session} playback={playback} />
      <TempoSlider
        tempo={song.tempo}
        onChange={(tempo) => session.send({ type: "setTempo", tempo })}
      />
      <SectionButtons song={song} range={range} onShow={playback.showBars} />
      <DrumRoll
        player={player}
        song={song}
        trackId={TRACK_ID}
        range={range}
        grid={state.grid}
        tool="draw"
        selection={state.notes}
        onSelect={session.selectNotes}
        onEdit={session.send}
        onPreviewNote={session.previewNote}
        newId={session.newId}
      />
      <div className="ss-book-tools">
        <BarButtons song={song} range={range} onShow={playback.showBars} />
        <button
          type="button"
          className="ss-button"
          onClick={() => {
            session.send(repeatBarsCommands(song, TRACK_ID, range, session.newId));
          }}
        >
          {song.sections.length > 0 ? "Copy these bars to the whole section" : "Copy these bars to the whole song"}
        </button>
      </div>
      <IdeaPicker
        ideas={DRUM_IDEAS.filter(({ beatsPerBar }) => beatsPerBar === song.beatsPerBar)}
        onUse={write}
      />
      {question}
      <p className="ss-book-small">
        Click to add a hit, or drag along a row to add several. Right-click a hit to delete it.{" "}
        <button type="button" className="ss-book-link" onClick={remove}>
          Remove the drums
        </button>
      </p>
      <ErrorMessage session={session} />
    </>
  );
}
