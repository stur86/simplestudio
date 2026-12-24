// The place where the reader writes the melody and the bass of their own song.

import type { JSX } from "react";
import { useSession } from "../session/useSession.ts";
import { ideaNotes } from "./accompaniment.ts";
import type { PartIdea } from "./accompaniment.ts";
import { AppletFrame } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { repeatBarsCommands } from "./drumPatterns.ts";
import { BarButtons, ErrorMessage, GridTools, IdeaPicker, SectionButtons, useGridPlayback } from "./EditTools.tsx";
import { FIRST_SCALE, readChords, readerScale, setReaderScale } from "./harmony.ts";
import { NoteRoll } from "./NoteRoll.tsx";
import { findPart } from "./parts.ts";
import { useQuestion } from "./Question.tsx";
import { ScaleLine } from "./ScaleApplets.tsx";
import { clearPart } from "./sections.ts";
import { fillBars, hasOwnNotes, regionAt } from "./writing.ts";

/** What is different between the melody and the bass. */
export interface NoteWorkshopProps {
  book: Book;
  partId: "melody" | "bass";
  title: string;
  /** The name in a sentence, for example "melody". */
  name: string;
  ideas: readonly PartIdea[];
}

/** Let the reader write one part, or decide to have none. */
export function NoteWorkshop(props: NoteWorkshopProps): JSX.Element {
  const { book, partId, title, name } = props;
  const { session } = book;
  const { song } = useSession(session);

  function start(): void {
    session.send(setReaderScale(song, readerScale(song) ?? FIRST_SCALE, session.newId));
  }

  return (
    <AppletFrame title={title} isOwnSong>
      {findPart(song, partId) ? (
        <NoteEditor {...props} />
      ) : (
        <div className="ss-book-empty">
          <p>Your song has no {name} yet.</p>
          <button type="button" className="ss-button ss-book-main" onClick={start}>
            Add a {name}
          </button>
        </div>
      )}
    </AppletFrame>
  );
}

/** Show the part with its tools. */
function NoteEditor({ book, partId, name, ideas }: NoteWorkshopProps): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const { range } = state;
  const playback = useGridPlayback(book, partId);
  const [ask, question] = useQuestion();
  const region = regionAt(song, range.from);
  const hasChords = readChords(song).some((chord) => chord !== null);
  const notesOf = (idea: PartIdea) => ideaNotes(song, idea, region);

  /** Write an idea. Notes that the reader wrote do not go without a question. */
  function write(idea: PartIdea): void {
    const run = () => {
      const present = session.getSong();
      session.send(fillBars(present, partId, region, ideaNotes(present, idea, region), session.newId));
    };
    if (hasOwnNotes(song, partId, region, ideas.map(notesOf))) {
      ask(`This will replace the ${name} you wrote. Continue?`, run);
    } else run();
  }

  /** Remove all notes. The track stays, because it holds the scale and the sound. */
  function clear(): void {
    ask(`Remove every note of the ${name}?`, () => {
      session.send(clearPart(session.getSong(), partId));
    });
  }

  return (
    <>
      <GridTools session={session} playback={playback} />
      <SectionButtons song={song} range={range} onShow={playback.showBars} />
      <NoteRoll
        player={player}
        song={song}
        trackId={partId}
        range={range}
        grid={state.grid}
        tool="draw"
        selection={state.notes}
        onSelect={session.selectNotes}
        onEdit={session.send}
        onPreviewNote={session.previewNote}
        newId={session.newId}
      />
      <p className="ss-book-small">
        {hasChords ? (
          <>
            Your chords are at the top. Below them, shaded rows are the notes of your scale, and the
            strong blocks are the notes of the chord in that bar.
          </>
        ) : (
          <>
            Shaded rows are the notes of your scale. Your song has no chords yet. If you choose some
            in <a href="./progressions.html">chapter 6</a>, you'll see them here too.
          </>
        )}
      </p>
      <div className="ss-book-tools">
        <BarButtons song={song} range={range} onShow={playback.showBars} />
        <button
          type="button"
          className="ss-button"
          onClick={() => session.send(repeatBarsCommands(song, partId, range, session.newId))}
        >
          {song.sections.length > 0 ? "Copy these bars to the whole section" : "Copy these bars to the whole song"}
        </button>
      </div>
      <IdeaPicker ideas={ideas} onUse={write} />
      {question}
      <p className="ss-book-small">
        Click to add a note, and drag to make it longer. Drag a note to move it, or its right end to
        change its length. Right-click it to delete it.{" "}
        <button type="button" className="ss-book-link" onClick={clear}>
          Remove all notes
        </button>
      </p>
      <ScaleLine scale={readerScale(song)} />
      <ErrorMessage session={session} />
    </>
  );
}
