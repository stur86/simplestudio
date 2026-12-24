// The picture of the song map. It is a canvas, because a song can have thousands of notes
// and an element for each one makes the page slow.

import { memo, useEffect, useRef } from "react";
import type { JSX } from "react";
import type { Song } from "../song/model.ts";
import type { BarRange } from "./geometry.ts";
import { mapBoxes } from "./mapBoxes.ts";

/** Properties of `MapPicture`. */
export interface MapPictureProps {
  song: Song;
  /** The bars from the left to the right edge. */
  shown: BarRange;
}

/** Show the sections and the notes of all tracks. */
export const MapPicture = memo(function MapPicture({ song, shown }: MapPictureProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // It calls the function for the first size too, once and before the next frame. The
    // picture has a fixed number of pixels, so a new size needs a new picture.
    const observer = new ResizeObserver(() => draw(canvas, song, shown));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [song, shown]);

  // The picture has no text; the View menu is the way in for assistive technology.
  return <canvas ref={canvasRef} className="ss-song-map-picture" aria-hidden="true" />;
});

/** Draw the picture again in the present size of the canvas. */
function draw(canvas: HTMLCanvasElement, song: Song, shown: BarRange): void {
  const context = canvas.getContext("2d");
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!context || width === 0) return;
  // One pixel of the page can be more than one pixel of the screen. A new size also
  // clears the canvas.
  const scale = window.devicePixelRatio;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  context.scale(canvas.width / width, canvas.height / height);
  for (const box of mapBoxes(song, shown, { width, height })) {
    context.globalAlpha = box.opacity;
    context.fillStyle = box.color;
    context.fillRect(box.x, box.y, box.width, box.height);
  }
}
