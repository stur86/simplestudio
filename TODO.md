# Later work

## Draw the song map and the closed tracks on a canvas

Now each note is an HTML element, and each visible note has two: one in its track and one in
the song map (`src/editor/SongMap.tsx`, `src/editor/TrackStrip.tsx`). With 8 tracks of 2,048
notes and all 256 bars visible, the page has about 35,000 elements. Playback is smooth, but a
drag in the open track then takes about 24 ms for each frame, and 17 ms is smooth.

- Draw the notes of the song map, and of each closed track, as one canvas picture.
- The open track keeps its elements, because the user edits single notes there.
- A closed track also marks the notes that a section would replace (`markedNoteKeys`).
- Draw again when the song, the visible bars, the size, the screen scale or the light/dark
  theme changes.
- A normal song does not need this.
