// Entry point of the studio on the website. It has a homepage, but no server for agents.

import { canReplace } from "../studio/useSongFiles.tsx";
import { acceptOfferedSong } from "./offeredSong.ts";
import { startStudio } from "./startStudio.tsx";

// The reader of the book can bring a song. It must be there before the studio loads its song.
acceptOfferedSong(localStorage, canReplace);

startStudio({
  agentUrl: null,
  // Relative, so that the pages also work in a folder of another site.
  goHome: () => location.assign("./"),
});
