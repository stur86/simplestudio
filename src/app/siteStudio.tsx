// Entry point of the studio on the website. It has a homepage, but no server for agents.

import { canReplace } from "../studio/openSong.ts";
import { createBrowserLibrary } from "./browserLibrary.ts";
import { acceptOfferedSong } from "./offeredSong.ts";
import { startBrowserStudio } from "./startBrowserStudio.ts";

// The reader of the book can bring a song. It must be there before the studio loads its song.
const offeredSong = acceptOfferedSong(localStorage, canReplace);

startBrowserStudio({
  offeredSong,
  library: createBrowserLibrary(localStorage),
  agentUrl: null,
  // Relative, so that the pages also work in a folder of another site.
  goHome: () => location.assign("./"),
});
