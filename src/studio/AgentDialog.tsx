// How to let an AI agent work on the song.

import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `AgentDialog`. */
export interface AgentDialogProps {
  /** Address for agents; null if they cannot use this page. */
  agentUrl: string | null;
  onClose: () => void;
}

/** Show the address for agents, and the commands for two usual ones. */
export function AgentDialog({ agentUrl, onClose }: AgentDialogProps): JSX.Element {
  return (
    <Dialog title="Connect an agent" onClose={onClose}>
      {agentUrl === null ? (
        <p className="ss-dialog-text">
          An agent can use Simple Studio only if it runs on your own computer. Start it there, and
          open it with an address that begins with http://localhost.
        </p>
      ) : (
        <>
          <p className="ss-dialog-text">
            An AI agent on this computer can read and change the open song. You see each change at
            once, and can undo it. The agent needs this MCP address:
          </p>
          <pre className="ss-agent-dialog-code">{agentUrl}</pre>
          <p className="ss-dialog-text">Claude Code:</p>
          <pre className="ss-agent-dialog-code">
            claude mcp add --transport http simple-studio {agentUrl}
          </pre>
          <p className="ss-dialog-text">Codex:</p>
          <pre className="ss-agent-dialog-code">codex mcp add simple-studio --url {agentUrl}</pre>
          <p className="ss-dialog-text">Keep this page open while the agent works.</p>
        </>
      )}
    </Dialog>
  );
}
