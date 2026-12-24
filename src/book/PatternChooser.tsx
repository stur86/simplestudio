// The way in which the chords of the reader's song are played.

import type { JSX } from "react";
import { useSession } from "../session/useSession.ts";
import { CHORD_PATTERNS, patternOf, writeChords } from "./accompaniment.ts";
import type { PartIdea } from "./accompaniment.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { ChordRoll } from "./ChordRoll.tsx";
import { ErrorMessage, HistoryButtons, playBars, SectionButtons } from "./EditTools.tsx";
import { readChords } from "./harmony.ts";
import { regionAt } from "./writing.ts";

/** Let the reader play the chords in another way. The chords stay the same. */
export function PatternChooser({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const region = regionAt(song, state.range.from);
  const chords = readChords(song)
    .slice(region.from, region.to)
    .map((bar) => bar?.chord ?? null);
  const hasChords = chords.some((chord) => chord !== null);
  const present = patternOf(song, region);

  function choose(pattern: PartIdea): void {
    session.send(writeChords(song, region, chords, pattern, session.newId));
  }

  function togglePlay(): void {
    if (!state.isPlaying) playBars(session, region);
    session.togglePlay();
  }

  return (
    <AppletFrame title="How your chords are played" isOwnSong>
      {hasChords ? (
        <>
          <div className="ss-book-tools">
            <PlayButton isPlaying={state.isPlaying} onToggle={togglePlay} />
            <HistoryButtons session={session} />
          </div>
          <SectionButtons song={song} range={state.range} onShow={session.setRange} />
          <div className="ss-book-bars" role="group" aria-label="Pattern">
            {CHORD_PATTERNS.map((pattern) => (
              <button
                key={pattern.id}
                type="button"
                className="ss-button"
                aria-pressed={pattern === present}
                onClick={() => choose(pattern)}
              >
                {pattern.name}
              </button>
            ))}
          </div>
          <div className="ss-book-roll is-chords">
            <ChordRoll song={song} player={player} range={region} />
          </div>
          <ErrorMessage session={session} />
        </>
      ) : (
        <p>
          Your song has no chords yet. Choose some in <a href="./progressions.html">chapter 6</a>, then
          come back.
        </p>
      )}
    </AppletFrame>
  );
}
