import { guardClose } from "./desktop/close.ts";
import { SizeHint, Webview } from "webview-bun";

// The native event loop blocks Bun. Keep the window on the main thread (required
// by macOS) and serve the studio and MCP requests from a worker.
const server = new Worker(new URL("./desktopServer.ts", import.meta.url));
server.onerror = (event) => {
  console.error(event.message);
  process.exitCode = 1;
};
server.addEventListener("close", (event) => {
  if ((event as CloseEvent).code) process.exitCode = 1;
});
server.onmessage = ({ data: url }) => {
  try {
    const window = new Webview(false, { width: 1280, height: 800, hint: SizeHint.NONE });
    window.title = "Simple Studio";
    const release = guardClose(window, new URL(url).hash.slice(1));
    try {
      window.navigate(url);
      window.run(); // Also destroys the webview.
    } finally {
      release();
    }
  } finally {
    server.terminate();
  }
};
