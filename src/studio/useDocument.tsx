// One desktop document. All destructive UI actions use the same save decision.
import { useLayoutEffect, useRef, useState } from "react";
import type { Session } from "../session/session.ts";
import type { Song } from "../song/model.ts";
import { Dialog } from "../ui/Dialog.tsx";
import type { DocumentFile, DocumentFiles } from "./documentFiles.ts";
import { commitTypedText } from "./openSong.ts";
import type { OpenDialog } from "./StudioDialogs.tsx";

type Decision = "save" | "discard" | "cancel";
interface Question {
  title: string;
  answer(choice: Decision): void;
}

export function useDocument(session: Session, files: DocumentFiles | null, onDialog: (dialog: OpenDialog) => void) {
  const saved = useRef(session.getSong());
  const current = useRef<DocumentFile | undefined>(undefined);
  const busy = useRef(false);
  const [question, ask] = useState<Question | null>(null);
  const host = files?.window;

  function updateTitle() {
    const label = session.getState().savedName ?? session.getSong().title;
    const mark = saved.current === session.getSong() ? "" : "*";
    host?.setTitle(mark + label + " — Simple Studio");
  }

  async function save(as: boolean): Promise<boolean> {
    if (!files) return false;
    const song = session.getSong();
    const target = !as && current.current?.name === session.getState().savedName ? current.current : undefined;
    const file = await files.save(song, target);
    if (!file) return false;
    if (session.getSong() !== song) {
      session.tell("The song changed during saving. Save again to keep those changes.");
      return false;
    }
    current.current = file;
    saved.current = song;
    session.setSavedName(file.name);
    session.tell(`Saved as "${file.name}".`);
    updateTitle();
    return true;
  }

  /** The promise stays pending while the modal is visible. A second close cannot bypass it. */
  async function mayLeave(): Promise<boolean> {
    const song = session.getSong();
    const choice = await new Promise<Decision>((resolve) => {
      ask({
        title: session.getState().savedName ?? song.title,
        answer(result) { ask(null); resolve(result); },
      });
    });
    if (choice === "cancel" || session.getSong() !== song) return false;
    return choice === "discard" || save(false);
  }

  async function run(action: "open" | "save" | "saveAs" | "quit" | (() => Song)) {
    if (!files || busy.current) return;
    busy.current = true;
    let opening = false;
    try {
      commitTypedText();
      if (action === "save" || action === "saveAs") {
        await save(action === "saveAs");
        return;
      }
      if (saved.current !== session.getSong() && !(await mayLeave())) return;
      if (action === "open") {
        const previous = session.getSong();
        opening = true;
        const file = await files.open();
        opening = false;
        if (!file || session.getSong() !== previous) return;
        current.current = { id: file.id, name: file.name };
        saved.current = file.song;
        session.replaceSong(file.song, file.name);
      } else {
        if (action === "quit") return host?.quit();
        current.current = undefined;
        saved.current = action();
        session.replaceSong(saved.current);
      }
      updateTitle();
    } catch (error) {
      const title = opening ? "The song was not opened" : "The song was not saved";
      onDialog({ kind: "message", title, text: error instanceof Error ? error.message : String(error) });
    } finally {
      busy.current = false;
    }
  }

  useLayoutEffect(() => {
    if (!host) return;
    const unsubscribe = host.onCloseRequest(() => void run("quit"));
    updateTitle();
    let last = session.getSong();
    const stop = session.subscribe(() => {
      if (last === session.getSong()) return;
      last = session.getSong();
      updateTitle();
    });
    return () => { unsubscribe(); stop(); };
  }, [host, session]);

  return {
    replace: (make: () => Song) => void run(make),
    menuActions: {
      openSong: () => void run("open"),
      saveSong: () => void run("save"),
      saveSongAs: () => void run("saveAs"),
    },
    prompt: question && (
      <Dialog title="Save changes?" closeLabel="Cancel" onClose={() => question.answer("cancel")}>
        <p className="ss-dialog-text">Save changes to “{question.title}”? Discarding loses your changes.</p>
        <div className="ss-dialog-buttons">
          <button type="button" className="ss-button" onClick={() => question.answer("save")}>Save</button>
          <button type="button" className="ss-button" onClick={() => question.answer("discard")}>Discard</button>
        </div>
      </Dialog>
    ),
  };
}
