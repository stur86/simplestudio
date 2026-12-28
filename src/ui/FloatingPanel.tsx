// A window over the page that does not block it: the user can move it and go on with the work.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { JSX, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { placeInWindow } from "./Menu.tsx";

/** Properties of `FloatingPanel`. */
export interface FloatingPanelProps {
  /** Shown at the top; also the accessible name. */
  title: string;
  /** The first place of the top left corner, in pixels of the window. */
  position: { x: number; y: number };
  /** The panel is only as high as its content. */
  isSmall?: boolean;
  /** The user drags something out of the panel. It then lets the user see what is below it. */
  isDragging?: boolean;
  /** The parent must then remove the panel. */
  onClose: () => void;
  children: ReactNode;
}

/** Show a panel for as long as it is rendered. The title bar moves it. */
export function FloatingPanel(props: FloatingPanelProps): JSX.Element {
  const { title, position, isSmall = false, isDragging = false, onClose, children } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  /** The place that the user wants. The panel is there, or as near as the window permits. */
  const place = useRef(position);
  /** The press on the title bar, as the distance from the corner of the panel. */
  const grip = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const before = document.activeElement;
    const update = () => placeInWindow(panel, place.current);
    update();
    panel.focus({ preventScroll: true });
    window.addEventListener("resize", update);
    // The panel can become higher, for example after it gets a result.
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      const hasFocus = panel.contains(document.activeElement);
      if (hasFocus && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    /** Move the panel with the pointer. */
    function handleMove({ pointerId, clientX, clientY }: PointerEvent): void {
      const held = grip.current;
      if (held?.pointerId !== pointerId || !panelRef.current) return;
      place.current = { x: clientX - held.x, y: clientY - held.y };
      placeInWindow(panelRef.current, place.current);
    }
    /** Leave the panel where it is. */
    function handleEnd({ pointerId }: PointerEvent): void {
      if (grip.current?.pointerId === pointerId) grip.current = null;
    }
    // On `window`, because a fast pointer leaves the title bar.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
    };
  }, []);

  /** Take the title bar. */
  function handleGrip(event: ReactPointerEvent): void {
    if (event.button !== 0 || grip.current || !panelRef.current) return;
    const { left, top } = panelRef.current.getBoundingClientRect();
    grip.current = { pointerId: event.pointerId, x: event.clientX - left, y: event.clientY - top };
  }

  /** Close on Escape. Other keys go on to the page, so that its shortcuts work. */
  function handleKeyDown(event: KeyboardEvent): void {
    // During a drag, Escape cancels only the drag.
    if (event.key !== "Escape" || event.defaultPrevented || isDragging) return;
    event.preventDefault();
    onClose();
  }

  return (
    <div
      ref={panelRef}
      className={["ss-panel", isSmall && "is-small", isDragging && "is-dragging"].filter(Boolean).join(" ")}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <div className="ss-panel-bar">
        <h2 className="ss-panel-title" onPointerDown={handleGrip}>
          {title}
        </h2>
        <button type="button" className="ss-button" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="ss-panel-body">{children}</div>
    </div>
  );
}
