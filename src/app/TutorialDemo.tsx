// A small tutorial that shows how a page embeds, limits and observes applets.

import { useState, type JSX } from "react";
import { InstrumentApplet } from "../applets/InstrumentApplet.tsx";
import { createInstrument } from "../instruments/instrument.ts";
import { MelodyLesson } from "./MelodyLesson.tsx";

/** Attack in seconds from which the start of a note counts as soft. */
const SOFT_ATTACK = 0.2;

const LESSON_PRESETS = ["string-section", "flute", "brass-section", "8-bit-square"];

/** Two short lessons: one about an instrument, one about a melody. */
export function TutorialDemo(): JSX.Element {
  const [lesson, setLesson] = useState(() => createInstrument("lesson", "8-bit-square"));
  const [free, setFree] = useState(() => createInstrument("free", "marimba"));
  const isSoft = lesson.controls.attack > SOFT_ATTACK;

  return (
    <article className="ss-article">
      <h2>How a note begins</h2>
      <p>
        The first moment of a note tells the ear a lot. A plucked string starts at once. A bowed
        string grows. The time that a note needs to reach its full volume is its <em>attack</em>.
      </p>
      <p>
        <strong>Try it.</strong> Play a few notes below. Then move <em>Attack</em> until the note
        starts softly, and play again.
      </p>
      <InstrumentApplet
        instrument={lesson}
        onChange={setLesson}
        presets={LESSON_PRESETS}
        controls={["envelope", "vibrato"]}
      />
      <p className={isSoft ? "ss-message is-success" : "ss-message"} role="status">
        {isSoft
          ? "Well done. The note now grows, like a bowed string or a slow breath."
          : "Exercise: make a note that starts softly."}
      </p>
      <h2>Now explore</h2>
      <p>
        Here you have all instruments and all controls. Which instruments sound natural with a slow
        attack, and which do not?
      </p>
      <InstrumentApplet instrument={free} onChange={setFree} />
      <MelodyLesson />
    </article>
  );
}
