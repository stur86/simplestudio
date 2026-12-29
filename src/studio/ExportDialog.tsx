// The choice of the bars to export as sound, and the wait for the file.

import { useEffect, useId, useRef, useState } from "react";
import type { JSX } from "react";
import type { BarRange } from "../editor/geometry.ts";
import type { AudioEnding } from "../player/renderSong.ts";
import type { SessionState } from "../session/session.ts";
import type { Song } from "../song/model.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** The files of an export. */
export interface AudioFiles {
  main: Blob;
  /** For "start-and-loop" only: the file to play once before the main one. */
  start?: Blob;
}

/**
 * Makes the sound files of some bars of a song. Null if nothing can be heard in them.
 * `onProgress` gets the finished part, 0..1.
 */
export type RenderAudio = (
  song: Song,
  bars: BarRange,
  ending: AudioEnding,
  onProgress: (fraction: number) => void,
) => Promise<AudioFiles | null>;

/** Properties of `ExportDialog`. */
export interface ExportDialogProps {
  song: Song;
  state: Pick<SessionState, "range" | "loop">;
  /** Makes the files for some bars. Null if nothing can be heard in them. */
  makeFile: (
    bars: BarRange,
    ending: AudioEnding,
    onProgress: (fraction: number) => void,
  ) => Promise<AudioFiles | null>;
  /** Called with the finished files. The parent then removes the dialog. */
  onFiles: (files: AudioFiles) => void;
  onClose: () => void;
}

/** Bars that the user can choose. */
interface Choice {
  label: string;
  bars: BarRange;
}

/** Let the user export the song, or a part of it. */
export function ExportDialog(props: ExportDialogProps): JSX.Element {
  const { song, state, makeFile, onFiles, onClose } = props;
  const choices = choicesFor(song, state);
  const [index, setIndex] = useState(0);
  const [isLoop, setIsLoop] = useState(false);
  const [hasStart, setHasStart] = useState(false);
  const ending: AudioEnding = !isLoop ? "fade" : hasStart ? "start-and-loop" : "loop";
  /** The finished part in percent; null while no file is made. */
  const [percent, setPercent] = useState<number | null>(null);
  const isWorking = percent !== null;
  const [error, setError] = useState<string | null>(null);
  const isOpen = useIsOpen();
  const groupName = useId();
  const chosen = choices[index] ?? choices[0]!;

  /** Make the file and give it to the parent, unless the user closed the dialog. */
  async function start(): Promise<void> {
    setPercent(0);
    setError(null);
    // The work can block the page, so the browser must show the text before it.
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      const files = await makeFile(chosen.bars, ending, (fraction) => setPercent(Math.floor(fraction * 100)));
      if (!isOpen.current) return;
      if (files) return onFiles(files);
      setError("There is nothing to hear in these bars.");
    } catch (reason) {
      console.error(reason);
      if (!isOpen.current) return;
      setError("The file could not be made. The song is possibly too long for this browser.");
    }
    setPercent(null);
  }

  return (
    <Dialog title="Export audio" onClose={onClose}>
      <div className="ss-import-dialog-list" role="radiogroup" aria-label="Bars to export">
        {choices.map(({ label, bars }, choice) => (
          <label key={label} className="ss-import-dialog-instrument">
            <input
              type="radio"
              className="ss-import-dialog-checkbox"
              name={groupName}
              checked={choice === index}
              disabled={isWorking}
              onChange={() => setIndex(choice)}
            />
            {`${label} (${barsText(bars)}, ${lengthText(song, bars)})`}
          </label>
        ))}
      </div>
      <label className="ss-import-dialog-instrument ss-export-dialog-loop">
        <input
          type="checkbox"
          className="ss-import-dialog-checkbox"
          checked={isLoop}
          disabled={isWorking}
          onChange={(event) => setIsLoop(event.currentTarget.checked)}
        />
        Make a file that repeats without a gap
      </label>
      <label className="ss-import-dialog-instrument ss-export-dialog-start">
        <input
          type="checkbox"
          className="ss-import-dialog-checkbox"
          checked={isLoop && hasStart}
          disabled={isWorking || !isLoop}
          onChange={(event) => setHasStart(event.currentTarget.checked)}
        />
        Also make a start file, to play once before the loop
      </label>
      <p className="ss-export-dialog-note">
        {isLoop
          ? "The loop file stops exactly at the end of the last bar. The end of the last notes is at the start of the file, so that you hear it when the file repeats."
          : "After the last bar, the file continues until the last notes are silent."}
      </p>
      {ending === "start-and-loop" && (
        <p className="ss-export-dialog-note">
          The start file is as long as the loop file, but begins without the end of those notes. Play
          it once, and then repeat the loop file.
        </p>
      )}
      <p className="ss-export-dialog-note">
        Each file is a WAV file. It has what you hear: muted tracks are silent.
      </p>
      <p className="ss-export-dialog-status" role="status">
        {isWorking && <progress aria-label="Export" max={100} value={percent} />}
        <span>{isWorking ? `Making the file... ${percent}%` : error}</span>
      </p>
      <div className="ss-dialog-buttons">
        <button type="button" className="ss-button" disabled={isWorking} onClick={start}>
          Export
        </button>
        <button type="button" className="ss-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

/** Give a ref that tells if the component is still on the page. */
function useIsOpen() {
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return isOpen;
}

/** List the bars to choose from. The visible bars are a choice only if some are not visible. */
function choicesFor(song: Song, { range, loop }: ExportDialogProps["state"]): Choice[] {
  const choices = [{ label: "Whole song", bars: { from: 0, to: song.bars } }];
  if (range.to - range.from < song.bars) choices.push({ label: "Visible bars", bars: range });
  if (loop) choices.push({ label: "Loop", bars: loop });
  return choices;
}

/** Name some bars as on the ruler. */
function barsText({ from, to }: BarRange): string {
  return to - from === 1 ? `bar ${to}` : `bars ${from + 1} to ${to}`;
}

/** Give the length of some bars as minutes and seconds. */
function lengthText({ beatsPerBar, tempo }: Song, { from, to }: BarRange): string {
  const seconds = Math.round(((to - from) * beatsPerBar * 60) / tempo);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
