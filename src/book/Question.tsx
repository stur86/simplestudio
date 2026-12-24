// A question in an applet, before it removes work of the reader. It is in the page and not a
// `confirm`, because a browser does not show that one when the book is in a frame.

import { useState } from "react";
import type { JSX } from "react";

/** Asks something. `onYes` runs only if the reader agrees. */
export type Ask = (text: string, onYes: () => void) => void;

/** Give the function that asks, and the element that shows the open question. */
export function useQuestion(): [ask: Ask, question: JSX.Element | null] {
  const [open, setOpen] = useState<{ text: string; onYes: () => void } | null>(null);
  const ask: Ask = (text, onYes) => setOpen({ text, onYes });
  if (!open) return [ask, null];

  function answer(isYes: boolean): void {
    setOpen(null);
    if (isYes) open?.onYes();
  }

  const question = (
    <div className="ss-book-question" role="alertdialog" aria-label={open.text}>
      <p>{open.text}</p>
      <button type="button" className="ss-button ss-book-main" autoFocus onClick={() => answer(true)}>
        Continue
      </button>
      <button type="button" className="ss-button" onClick={() => answer(false)}>
        Cancel
      </button>
    </div>
  );
  return [ask, question];
}
