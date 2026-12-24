// The working title of the reader's song.

import type { JSX } from "react";
import { useSession } from "../session/useSession.ts";
import { CommitField } from "../ui/CommitField.tsx";
import { AppletFrame } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";

/** Let the reader name the song, as a reminder of its mood. */
export function TitleField({ book: { session } }: { book: Book }): JSX.Element {
  const { song } = useSession(session);
  return (
    <AppletFrame title="Your idea" isOwnSong>
      <div className="ss-book-tools ss-book-title">
        <CommitField
          label="Working title"
          value={song.title}
          onCommit={(title) => session.send({ type: "setTitle", title })}
        />
      </div>
    </AppletFrame>
  );
}
