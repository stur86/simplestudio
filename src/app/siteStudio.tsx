// Entry point of the studio on the website. It has a homepage, but no server for agents.

import { startStudio } from "./startStudio.tsx";

startStudio({
  agentUrl: null,
  // Relative, so that the pages also work in a folder of another site.
  goHome: () => location.assign("./"),
});
