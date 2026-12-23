// A dialog that only tells the user something.

import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `MessageDialog`. */
export interface MessageDialogProps {
  title: string;
  text: string;
  onClose: () => void;
}

/** Show one text until the user closes it. */
export function MessageDialog({ title, text, onClose }: MessageDialogProps): JSX.Element {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="ss-dialog-text">{text}</p>
    </Dialog>
  );
}
