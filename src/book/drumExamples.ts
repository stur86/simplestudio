// The examples of the chapter about drums.

import { TICKS_PER_BEAT } from "../song/model.ts";
import { DRUM, hitsOf } from "./drumPatterns.ts";
import type { LayerExample } from "./LayerDemo.tsx";

const TEMPO = 100;

/** The usual beat, one drum after the other. */
export const BUILD_A_BEAT: LayerExample = {
  title: "Build a beat",
  bars: 2,
  tempo: TEMPO,
  layers: [
    { name: "Kick", hits: hitsOf({ kick: "x...x..." }, 4, 2), isOn: true },
    { name: "Snare", hits: hitsOf({ snare: "..x...x." }, 4, 2), isOn: false },
    { name: "Closed hat", hits: hitsOf({ closedHat: "xxxxxxxx" }, 4, 2), isOn: false },
  ],
};

/** The third beat of bar 4. */
const FILL_START = (3 * 4 + 2) * TICKS_PER_BEAT;

/** The same beat for four bars, with and without a change at the end. */
export const CHANGE_AT_THE_END: LayerExample = {
  title: "A fill at the end",
  bars: 4,
  tempo: TEMPO,
  layers: [
    {
      name: "Beat",
      hits: hitsOf({ kick: "x...x...", snare: "..x...x.", closedHat: "xxxxxxxx" }, 4, 4),
      isOn: true,
    },
    {
      name: "Fill",
      hits: [
        ...[0, 1, 2, 3].map((step) => ({
          row: DRUM.snare,
          start: FILL_START + (step * TICKS_PER_BEAT) / 2,
        })),
        { row: DRUM.kick, start: FILL_START },
      ],
      isOn: false,
      replacesFrom: FILL_START,
    },
  ],
};
