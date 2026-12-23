// Gesture keys for controls that send many quick changes, such as sliders. A native
// slider does not tell when a drag begins, so the time between changes decides.

import { randomId } from "./randomId.ts";

/** A pause of this length ends a burst, in milliseconds. */
const PAUSE = 1000;

/**
 * Make a function that gives the gesture key for a change of a control. The key stays
 * the same while the same control changes without a pause of 1 s, so the store makes
 * one undo step of these changes.
 *
 * @param now - Clock in milliseconds.
 */
export function createBurstKeys(now: () => number = Date.now): (control: string) => string {
  let burst = { control: "", key: "", time: -Infinity };

  return (control) => {
    const time = now();
    const continues = burst.control === control && time - burst.time < PAUSE;
    burst = { control, key: continues ? burst.key : randomId(), time };
    return burst.key;
  };
}
