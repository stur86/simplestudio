// The form of the reader's song: its sections in order, and what each of them plays.

import { useState } from "react";
import type { JSX } from "react";
import { SECTION_COLORS } from "../editor/colors.ts";
import { cssVariables } from "../editor/trackView.ts";
import { useSession } from "../session/useSession.ts";
import type { SongCommand } from "../song/commands.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { usePlayingBar } from "./ChordBoard.tsx";
import { ErrorMessage, HistoryButtons, IdeaPicker, playBars } from "./EditTools.tsx";
import { PartList } from "./PartList.tsx";
import { PARTS } from "./parts.ts";
import type { PartId } from "./parts.ts";
import { useQuestion } from "./Question.tsx";
import {
  addSection,
  backToLoop,
  FORMS,
  formCommands,
  isSameIn,
  MAX_BLOCKS,
  orderOf,
  playsIn,
  sectionOf,
  setOrder,
  setPlaysIn,
} from "./sections.ts";
import { wholeSong } from "./writing.ts";

/** The number of different sections that the book lets the reader make. */
const MAX_SECTIONS = 4;

/** The forms as a list of ideas. */
const FORM_IDEAS = FORMS.map(({ form, name }) => ({ id: form, name }));

/** Let the reader build a longer song from sections. */
export function FormWorkshop({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const [ask, question] = useQuestion();
  const hasSections = song.sections.length > 0;
  const isEmpty = !hasSections && song.tracks.every(({ notes }) => notes.length === 0);
  const seconds = Math.round((song.bars * song.beatsPerBar * 60) / song.tempo);

  function togglePlay(): void {
    if (!state.isPlaying) playBars(session, wholeSong(song));
    session.togglePlay();
  }

  function applyForm(form: string): void {
    const run = () => void session.send(formCommands(session.getSong(), form, session.newId));
    const lost = song.sections.slice(new Set(form).size);
    if (lost.length === 0) run();
    else ask(`This form has no section ${lost.map(({ name }) => name).join(" or ")}, so it will be deleted. Continue?`, run);
  }

  if (isEmpty) {
    return (
      <AppletFrame title="Your sections" isOwnSong>
        <p>
          Your song has no notes yet. Write a few bars first, for example the drums in{" "}
          <a href="./drums.html">chapter 3</a>.
        </p>
      </AppletFrame>
    );
  }

  return (
    <AppletFrame title="Your sections" isOwnSong>
      <div className="ss-book-tools">
        <PlayButton isPlaying={state.isPlaying} onToggle={togglePlay} />
        <HistoryButtons session={session} />
        <span className="ss-book-small">
          {song.bars} bars, about {seconds} seconds
        </span>
      </div>
      {hasSections ? (
        <Blocks book={book} />
      ) : (
        <p>Your song is one loop. Choose a form to turn it into section A, and add a section B.</p>
      )}
      <IdeaPicker ideas={FORM_IDEAS} onUse={({ id }) => applyForm(id)} />
      {question}
      <PartList song={song} player={player} />
      {hasSections && (
        <p className="ss-book-small">
          <button
            type="button"
            className="ss-book-link"
            onClick={() =>
              ask("This keeps only the first section. Continue?", () => {
                session.send(backToLoop(session.getSong()));
              })
            }
          >
            Go back to a single loop
          </button>
        </p>
      )}
      <ErrorMessage session={session} />
    </AppletFrame>
  );
}

/** Show the sections in order, with the tools for the chosen one. */
function Blocks({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song } = useSession(session);
  const playingBar = usePlayingBar(player, song);
  const [wanted, setWanted] = useState(0);
  const [ask, question] = useQuestion();
  const order = orderOf(song);
  const chosen = Math.min(wanted, order.length - 1);
  const section = sectionOf(song, order[chosen]!);
  const first = song.sections[0]!;
  const isFull = order.length >= MAX_BLOCKS;
  const isLastCopy = order.filter((id) => id === section.id).length === 1;

  const send = (commands: SongCommand[]) => session.send(commands);
  const reorder = (next: readonly string[]) => send(setOrder(session.getSong(), next, session.newId));

  /** Change the places of the chosen block and the one beside it. */
  function move(step: -1 | 1): void {
    const next = [...order];
    [next[chosen], next[chosen + step]] = [next[chosen + step]!, next[chosen]!];
    if (reorder(next)) setWanted(chosen + step);
  }

  function remove(): void {
    const run = () => void reorder(order.filter((_, index) => index !== chosen));
    if (isLastCopy) ask(`This is the only copy of section ${section.name}. Remove it?`, run);
    else run();
  }

  /** Turn a part of the chosen section on or off. Music that is only here does not go without a question. */
  function togglePart(partId: PartId, isOn: boolean): void {
    const run = () => void send(setPlaysIn(session.getSong(), section.id, partId, isOn, session.newId));
    const isOwn = !isOn && !isSameIn(song, section.id, first.id, partId);
    if (isOwn) ask(`Section ${section.name} has its own notes here. Remove them?`, run);
    else run();
  }

  return (
    <>
      <div className="ss-book-blocks" role="group" aria-label="Order of the sections">
        {order.map((id, index) => {
          const { name, color, bars } = sectionOf(song, id);
          const isPlaying = playingBar !== null && Math.floor(playingBar / bars) === index;
          return (
            <button
              key={index}
              type="button"
              className={isPlaying ? "ss-book-block is-playing" : "ss-book-block"}
              style={cssVariables({ "--ss-section": SECTION_COLORS[color]! })}
              aria-pressed={index === chosen}
              aria-label={`Place ${index + 1}: section ${name}`}
              onClick={() => setWanted(index)}
            >
              {name}
            </button>
          );
        })}
      </div>
      <div className="ss-book-tools">
        <button type="button" className="ss-button" disabled={chosen === 0} onClick={() => move(-1)}>
          Move left
        </button>
        <button
          type="button"
          className="ss-button"
          disabled={chosen === order.length - 1}
          onClick={() => move(1)}
        >
          Move right
        </button>
        <button type="button" className="ss-button" disabled={order.length === 1} onClick={remove}>
          Remove
        </button>
        {song.sections.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            className="ss-button"
            disabled={isFull}
            onClick={() => reorder([...order, id])}
          >
            Add {name}
          </button>
        ))}
        <button
          type="button"
          className="ss-button"
          disabled={isFull || song.sections.length >= MAX_SECTIONS}
          onClick={() => send(addSection(song, section.id, session.newId))}
        >
          New section from {section.name}
        </button>
      </div>
      {section.id === first.id ? (
        <p>Section {section.name} is your loop. Choose another section above to change what it plays.</p>
      ) : (
        <div className="ss-book-tools" role="group" aria-label={`Parts of section ${section.name}`}>
          <span className="ss-select-label">Section {section.name} plays</span>
          {PARTS.map(({ id, name }) => {
            const isOn = playsIn(song, section.id, id);
            const canPlay = isOn || playsIn(song, first.id, id);
            return (
              <label key={id} className="ss-book-check">
                <input
                  type="checkbox"
                  checked={isOn}
                  disabled={!canPlay}
                  onChange={() => togglePart(id, !isOn)}
                />
                {name}
                {isOn && (isSameIn(song, section.id, first.id, id) ? ` (as in ${first.name})` : " (its own)")}
              </label>
            );
          })}
        </div>
      )}
      {question}
    </>
  );
}
