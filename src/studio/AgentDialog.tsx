// How to let an AI agent work on the song.

import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `AgentDialog`. */
export interface AgentDialogProps {
  /** Address for agents. */
  agentUrl: string;
  onClose: () => void;
}

/** Show the address for agents, and the commands for two usual ones. */
export function AgentDialog({ agentUrl, onClose }: AgentDialogProps): JSX.Element {
  return (
    <Dialog title="Connect an agent" onClose={onClose}>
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
    </Dialog>
  );
}
