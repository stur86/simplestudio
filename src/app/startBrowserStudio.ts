// Browser-only persistence, shared by the website and the standalone HTTP server.
import type { Song } from "../song/model.ts";
import { loadAutosave, loadSavedName, startAutosave } from "./autosave.ts";
import { downloadFile } from "./downloadFile.ts";
import { startStudio } from "./startStudio.tsx";
import type { StartOptions } from "./startStudio.tsx";

export function startBrowserStudio(options: Pick<StartOptions, "library" | "agentUrl" | "goHome"> & {
  offeredSong?: Song | null;
}) {
  const previous = options.offeredSong ? null : loadAutosave(localStorage);
  const studio = startStudio({
    ...options,
    recovery: previous ? { song: previous, name: loadSavedName(localStorage) } : null,
    themeStorage: localStorage,
    saveFile: downloadFile,
  });
  const { session } = studio;
  startAutosave({ ...session, getSavedName: () => session.getState().savedName }, localStorage);
  return studio;
}
