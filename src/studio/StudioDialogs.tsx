// All that can open over the program: the dialogs, and the menu that adds a track.
// One value tells which is open, so there can never be two.

import type { JSX } from "react";
import type { Instrument } from "../instruments/model.ts";
import type { ActionMenu, InstrumentTarget } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import { fileNameFor } from "../song/fileName.ts";
import type { SavedSong } from "../song/library.ts";
import type { Section } from "../song/model.ts";
import { Menu } from "../ui/Menu.tsx";
import type { MenuItem } from "../ui/Menu.tsx";
import { AgentDialog, type AgentControl } from "./AgentDialog.tsx";
import { ExportDialog } from "./ExportDialog.tsx";
import type { RenderAudio } from "./ExportDialog.tsx";
import { HelpDialog } from "./HelpDialog.tsx";
import { ImportDialog } from "./ImportDialog.tsx";
import { addChordTrack, addDrumTrack, addImported, addNewInstrument, addTrackWith, changeSound } from "./instrumentEdits.ts";
import { MessageDialog } from "./MessageDialog.tsx";
import { OpenSongDialog } from "./OpenSongDialog.tsx";
import { OverlayDialog } from "./OverlayDialog.tsx";
import { RenameDialog } from "./RenameDialog.tsx";
import { SaveSongDialog } from "./SaveSongDialog.tsx";
import { SoundDialog } from "./SoundDialog.tsx";
import type { LibraryDialogActions } from "./useSongLibrary.ts";

/** The dialog that is open, with what it needs. */
export type OpenDialog =
  | { kind: "message"; title: string; text: string }
  | { kind: "open-song"; songs: readonly SavedSong[] }
  /** The name is the first text of the field. */
  | { kind: "save-song"; name: string; otherNames: readonly string[] }
  | { kind: "import"; instruments: readonly Instrument[] }
  | { kind: "rename-section"; section: Section }
  /** The position is in pixels of the window. */
  | { kind: "add-track"; position: { x: number; y: number } }
  | { kind: "new-instrument"; target: InstrumentTarget }
  | { kind: "change-sound"; instrument: Instrument }
  | { kind: "export" }
  | { kind: "overlays" }
  | { kind: "help" }
  | { kind: "agent"; agentUrl: string; control?: AgentControl };

/** Properties of `StudioDialogs`. */
export interface StudioDialogsProps {
  session: Session;
  dialog: OpenDialog;
  /** For the list of shortcuts. */
  menus: readonly ActionMenu[];
  /** Makes the sound files of some bars. Null if nothing can be heard in them. */
  renderAudio: RenderAudio;
  /** Gives a file to the user. */
  saveFile: (fileName: string, content: Blob) => void;
  /** What the dialogs with the saved songs do. */
  libraryActions: LibraryDialogActions | null;
  /** Open another dialog in place of this one. */
  onOpen: (dialog: OpenDialog) => void;
  onClose: () => void;
}

/** Show the open dialog, and do what the user chooses in it. */
export function StudioDialogs(props: StudioDialogsProps): JSX.Element | null {
  const { session, dialog, menus, libraryActions, onOpen, onClose } = props;

  switch (dialog.kind) {
    case "message":
      return <MessageDialog title={dialog.title} text={dialog.text} onClose={onClose} />;
    case "open-song":
      if (!libraryActions) return null;
      return (
        <OpenSongDialog
          songs={dialog.songs}
          openName={session.getState().savedName}
          onOpen={libraryActions.load}
          onDelete={libraryActions.remove}
          onClose={onClose}
        />
      );
    case "save-song":
      if (!libraryActions) return null;
      return (
        <SaveSongDialog
          name={dialog.name}
          otherNames={dialog.otherNames}
          onSave={libraryActions.saveAs}
          onClose={onClose}
        />
      );
    case "import":
      return (
        <ImportDialog
          instruments={dialog.instruments}
          onImport={(chosen) => {
            onClose();
            addImported(session, chosen);
          }}
          onClose={onClose}
        />
      );
    case "rename-section": {
      const { id: sectionId, name: oldName } = dialog.section;
      return (
        <RenameDialog
          name={oldName}
          onRename={(name) => {
            onClose();
            // The same name must not make an undo step.
            if (name !== oldName) session.send({ type: "renameSection", sectionId, name });
          }}
          onClose={onClose}
        />
      );
    }
    case "add-track":
      return (
        <Menu
          label="Add track"
          position={dialog.position}
          items={addTrackItems(session, onOpen)}
          onClose={onClose}
        />
      );
    case "new-instrument":
      return (
        <SoundDialog
          title="New instrument"
          presetId={null}
          onUse={(presetId) => {
            onClose();
            addNewInstrument(session, dialog.target, presetId);
          }}
          onClose={onClose}
        />
      );
    case "change-sound":
      return (
        <SoundDialog
          title="Change the base sound"
          presetId={dialog.instrument.presetId}
          onUse={(presetId) => {
            onClose();
            changeSound(session, dialog.instrument, presetId);
          }}
          onClose={onClose}
        />
      );
    case "export": {
      // An agent can change the song while the dialog is open. The file then has the new one.
      const song = session.getSong();
      return (
        <ExportDialog
          song={song}
          state={session.getState()}
          makeFile={(bars, ending, onProgress) => props.renderAudio(song, bars, ending, onProgress)}
          onFiles={({ main, start }) => {
            onClose();
            props.saveFile(fileNameFor(song.title, "wav"), main);
            if (start) props.saveFile(fileNameFor(`${song.title || "song"} start`, "wav"), start);
          }}
          onClose={onClose}
        />
      );
    }
    case "overlays":
      return <OverlayDialog session={session} onClose={onClose} />;
    case "help":
      return <HelpDialog menus={menus} onClose={onClose} />;
    case "agent":
      return <AgentDialog agentUrl={dialog.agentUrl} control={dialog.control} onClose={onClose} />;
  }
}

/** Make the items for the kinds of new tracks. */
function addTrackItems(session: Session, onOpen: (dialog: OpenDialog) => void): MenuItem[] {
  const instruments = session.getSong().instruments.map(({ id, name }) => ({
    label: name,
    run: () => addTrackWith(session, id),
  }));
  return [
    ...instruments,
    ...(instruments.length > 0 ? (["separator"] as const) : []),
    {
      label: "New instrument...",
      run: () => onOpen({ kind: "new-instrument", target: { kind: "new-track" } }),
    },
    { label: "Chord track", run: () => addChordTrack(session) },
    { label: "Drum track", run: () => addDrumTrack(session) },
  ];
}
