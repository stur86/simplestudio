// A window over the page, which the user must close before going on.

import { useEffectEvent, useId, useLayoutEffect, useRef } from "react";
import type { JSX, KeyboardEvent, MouseEvent, ReactNode } from "react";

/** Properties of `Dialog`. */
export interface DialogProps {
  /** Shown at the top; also the accessible name. */
  title: string;
  /** The parent must then remove the dialog. */
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
}

/** Show a dialog for as long as it is rendered. */
export function Dialog(props: DialogProps): JSX.Element {
  const { title, onClose, children } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  /** True if the last press started in the dialog, not on the backdrop. */
  const pressStartedInside = useRef(false);

  /** Report a close by the browser, which it can do without a "cancel" event before. */
  const handleNativeClose = useEffectEvent(() => {
    // Strict mode closes and opens again; the late event of that close does not count.
    if (!dialogRef.current?.open) onClose();
  });

  /** Close on Escape, and keep all keys from the page. */
  function handleKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key !== "Escape") return;
    // Without this, the browser also sends "cancel", and onClose would run twice.
    event.preventDefault();
    onClose();
  }

  /** Close on a click on the backdrop. */
  function handleClick(event: MouseEvent): void {
    // A drag from a text field to the backdrop also ends in a click on the dialog.
    const isBackdrop = event.target === event.currentTarget && !pressStartedInside.current;
    pressStartedInside.current = false;
    if (isBackdrop) onClose();
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onNativeClose = () => handleNativeClose();
    dialog.showModal();
    dialog.addEventListener("close", onNativeClose);
    return () => {
      dialog.removeEventListener("close", onNativeClose);
      // The browser gives the focus back on close(), but not if the element only goes away.
      dialog.close();
    };
  }, []);

  // The content fills the dialog, so a press on the dialog itself is on the backdrop.
  return (
    <dialog
      ref={dialogRef}
      className="ss-dialog"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      onKeyUp={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        pressStartedInside.current = event.target !== event.currentTarget;
      }}
      onClick={handleClick}
      onCancel={(event) => {
        // A file field in the dialog also sends "cancel".
        if (event.target !== event.currentTarget) return;
        // The parent decides, so the browser must not close the dialog.
        event.preventDefault();
        onClose();
      }}
    >
      <div className="ss-dialog-content">
        <h2 id={titleId} className="ss-dialog-title">
          {title}
        </h2>
        <div className="ss-dialog-body">{children}</div>
        <div className="ss-dialog-actions">
          <button type="button" className="ss-dialog-close" onClick={onClose}>
            {props.closeLabel ?? "Close"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
