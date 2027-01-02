// The program: menus, tabs, dialogs and files around one open song.

import { useRef, useState } from "react";
import type { JSX } from "react";
import { BarMap } from "../editor/BarMap.tsx";
import { SongTab } from "../editor/SongTab.tsx";
import type { ChordGrip } from "../editor/useChordDrag.ts";
import type { SoundInput } from "../melody/soundInput.ts";
import type { Player } from "../player/player.ts";
import { createActions } from "../session/actions.ts";
import type { ActionHost, InstrumentTarget } from "../session/actions.ts";
import type { Session, Tab } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import type { SongLibrary } from "../song/library.ts";
import type { Song } from "../song/model.ts";
import { CommitField } from "../ui/CommitField.tsx";
import { Menu } from "../ui/Menu.tsx";
import { MenuBar } from "../ui/MenuBar.tsx";
import type { AgentControl } from "./AgentDialog.tsx";
import type { RenderAudio } from "./ExportDialog.tsx";
import { createExampleSong } from "./exampleSong.ts";
import { HarmonyNavigator } from "./HarmonyNavigator.tsx";
import { InstrumentsTab } from "./InstrumentsTab.tsx";
import { MelodyGuesser } from "./MelodyGuesser.tsx";
import { StatusLine } from "./StatusLine.tsx";
import { StudioDialogs } from "./StudioDialogs.tsx";
import type { OpenDialog } from "./StudioDialogs.tsx";
import { Toolbar } from "./Toolbar.tsx";
import { useSongFiles } from "./useSongFiles.tsx";
import { useSongLibrary } from "./useSongLibrary.ts";
import type { DocumentFiles } from "./documentFiles.ts";
import { useTheme, type ThemeStorage } from "./useTheme.ts";
import { useStudioKeys } from "./useStudioKeys.ts";

/** The tabs in order, with their names on the screen. */
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "instruments", label: "Instruments" },
  { id: "song", label: "Song" },
  { id: "map", label: "Song Map" },
];

/** Properties of `StudioApp`. */
export interface StudioAppProps {
  session: Session;
  recovery?: { song: Song; name: string | null } | null;
  /** Plays the song of the session. */
  player: Player;
  /** Makes the song for "New song". */
  newSong: () => Song;
  library: SongLibrary | DocumentFiles;
  themeStorage?: ThemeStorage;
  /** Gives a file to the user. */
  saveFile: (fileName: string, content: string | Blob) => void;
  /** Makes the sound files of some bars. Null if nothing can be heard in them. */
  renderAudio: RenderAudio;
  /** Reads recordings for the melody guesser. */
  soundInput: SoundInput;
  /** Address for AI agents; null if they cannot use this page. */
  agentUrl: string | null;
  agentControl?: AgentControl;
  /** Leaves the program for the homepage; null if there is no homepage. */
  goHome: (() => void) | null;
}

/** Show the whole program. It needs an `EngineProvider` above it. */
export function StudioApp(props: StudioAppProps): JSX.Element {
  const { session, player, newSong, library, saveFile, renderAudio, soundInput, agentUrl, goHome } = props;
  const { song, state } = useSession(session);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [themeMenu, setThemeMenu] = useState<{ x: number; y: number } | null>(null);
  const themes = useTheme(props.themeStorage);
  const [hint, setHint] = useState<string | null>(null);
  // Not a kind of dialog, because it stays while dialogs open and close.
  const [isHarmonyOpen, setHarmonyOpen] = useState(false);
  const [isMelodyOpen, setMelodyOpen] = useState(false);
  const [isChordDragged, setChordDragged] = useState(false);
  const chordGripRef = useRef<ChordGrip | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const savedSongs = useSongLibrary({ session, library, onDialog: setDialog });
  const { fields, ...fileActions } = useSongFiles({
    session,
    newSong,
    mayReplace: savedSongs.mayReplace,
    saveFile,
    onDialog: setDialog,
  });

  /** Let the user choose an instrument for a new track, or a drum track. */
  function addTrack(position = positionBelow(barRef.current)): void {
    setDialog({ kind: "add-track", position });
  }

  /** Let the user choose the sound of a new instrument. */
  function newInstrument(target: InstrumentTarget): void {
    setDialog({ kind: "new-instrument", target });
  }

  /** Let the user choose another sound for an instrument. */
  function openChangeSound(instrumentId: string): void {
    const instrument = session.getSong().instruments.find(({ id }) => id === instrumentId);
    if (instrument) setDialog({ kind: "change-sound", instrument });
  }

  /** Let the user choose which tracks show behind others. */
  function showOverlays(): void {
    setDialog({ kind: "overlays" });
  }

  /** Let the user rename the section of the selected copy. */
  function renameSection(): void {
    const { placements, sections } = session.getSong();
    const { placementId } = session.getState();
    const placement = placements.find(({ id }) => id === placementId);
    const section = sections.find(({ id }) => id === placement?.sectionId);
    if (section) setDialog({ kind: "rename-section", section });
  }

  const { recovery } = props;
  const host: ActionHost = {
    recoverSession: recovery ? () => {
      if (savedSongs.mayReplace()) session.replaceSong(recovery.song, recovery.name ?? undefined);
    } : undefined,
    ...fileActions,
    newSong: savedSongs.document ? () => savedSongs.document?.replace(newSong) : fileActions.newSong,
    fileOnly: "open" in library,
    ...savedSongs.menuActions,
    addTrack,
    newInstrument,
    renameSection,
    showOverlays,
    exportAudio: () => setDialog({ kind: "export" }),
    harmony: { isOpen: isHarmonyOpen, toggle: () => setHarmonyOpen(!isHarmonyOpen) },
    melody: { isOpen: isMelodyOpen, toggle: () => setMelodyOpen(!isMelodyOpen) },
    // The menu has returned focus to the View button.
    showTheme: () => setThemeMenu(positionBelow(document.activeElement)),
    loadExample: () => {
      if (savedSongs.document) savedSongs.document.replace(createExampleSong);
      else if (savedSongs.mayReplace()) session.replaceSong(createExampleSong());
    },
    showHelp: () => setDialog({ kind: "help" }),
    showAgentHelp: agentUrl === null ? null : () => setDialog({ kind: "agent", agentUrl, control: props.agentControl }),
    goHome,
  };
  const { menus, trackMenu, sectionMenu, barMenu } = createActions(session, host);
  useStudioKeys(session, host, dialog !== null || !!savedSongs.document?.prompt);

  return (
    <div className="ss-studio-app">
      <div ref={barRef} className="ss-studio-bar">
        <MenuBar menus={menus} />
        {themeMenu && (
          <Menu label="Theme" position={themeMenu} items={themes} onClose={() => setThemeMenu(null)} />
        )}
        <div className="ss-studio-title">
          <CommitField
            label="Title"
            value={song.title}
            onCommit={(title) => session.send({ type: "setTitle", title })}
          />
        </div>
        <TabButtons openTab={state.tab} onOpen={session.setTab} />
      </div>
      {state.tab !== "instruments" && <Toolbar session={session} barMenu={barMenu} />}
      <div className="ss-studio-main">
        {state.tab === "song" ? (
          <SongTab
            session={session}
            player={player}
            host={host}
            trackMenu={trackMenu}
            sectionMenu={sectionMenu}
            onHint={setHint}
            chordGripRef={chordGripRef}
            onChordDrag={setChordDragged}
          />
        ) : state.tab === "map" ? (
          <BarMap session={session} player={player} barMenu={barMenu} />
        ) : (
          <InstrumentsTab
            session={session}
            onNew={() => newInstrument({ kind: "song" })}
            onChangeSound={openChangeSound}
          />
        )}
      </div>
      <StatusLine session={session} hint={hint} />
      {isHarmonyOpen && (
        <HarmonyNavigator
          session={session}
          position={{ x: window.innerWidth, y: positionBelow(barRef.current).y }}
          isDragging={isChordDragged}
          onGrip={(event, chord) => chordGripRef.current?.(event, chord)}
          onClose={() => setHarmonyOpen(false)}
        />
      )}
      {isMelodyOpen && (
        <MelodyGuesser
          session={session}
          soundInput={soundInput}
          position={{ x: 0, y: positionBelow(barRef.current).y }}
          onClose={() => setMelodyOpen(false)}
        />
      )}
      {fields}
      {savedSongs.document?.prompt}
      {dialog && (
        <StudioDialogs
          session={session}
          dialog={dialog}
          menus={menus}
          renderAudio={renderAudio}
          saveFile={saveFile}
          libraryActions={savedSongs.dialogActions}
          onOpen={setDialog}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

/** Show the buttons that change the tab. */
function TabButtons(props: { openTab: Tab; onOpen: (tab: Tab) => void }): JSX.Element {
  const { openTab, onOpen } = props;
  return (
    <div className="ss-studio-tabs" role="tablist" aria-label="Views">
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          className="ss-studio-tab"
          role="tab"
          aria-selected={id === openTab}
          onClick={() => onOpen(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Give the lower left corner of an element, in pixels of the window. */
function positionBelow(element: Element | null): { x: number; y: number } {
  const box = element?.getBoundingClientRect();
  return { x: box?.left ?? 0, y: box?.bottom ?? 0 };
}
