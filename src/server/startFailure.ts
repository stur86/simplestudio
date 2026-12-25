// Tells why the program cannot start, in words that help the user.

/** The port that the server uses if the user gives no other one. */
const USUAL_PORT = "3000";

/** Make the text for an error at the start. */
export function startFailureText(error: unknown, env: Record<string, string | undefined>, isWindows: boolean): string {
  if ((error as { code?: unknown } | null)?.code !== "EADDRINUSE") {
    return `Simple Studio cannot start.\n${error instanceof Error ? error.message : String(error)}`;
  }
  // These are the names that Bun reads, in its order.
  const port = env.BUN_PORT || env.PORT || env.NODE_PORT || USUAL_PORT;
  const other = Number(port) === 3001 ? 3002 : 3001;
  const command = isWindows
    ? `in PowerShell: $env:PORT=${other}; .\\simple-studio.exe`
    : `in a terminal: PORT=${other} ./simple-studio`;
  return [
    `Simple Studio cannot start, because another program uses port ${port}.`,
    "",
    `- Simple Studio may already run in another window. To see it, open http://localhost:${port}/`,
    "- If not, close the program that uses the port, and start Simple Studio again.",
    `- Or use another port, ${command}`,
    "  The browser keeps a separate song for each port.",
  ].join("\n");
}

/**
 * Tell the user why the program cannot start, and stop it. After a double click on Windows, the
 * window closes with the program, so wait until the user has read the text.
 */
export function stopAtStart(error: unknown): never {
  const isWindows = process.platform === "win32";
  console.error(startFailureText(error, process.env, isWindows));
  if (isWindows && process.stdin.isTTY) prompt("\nPress Enter to close this window.");
  process.exit(1);
}
