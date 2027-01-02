// How to let an AI agent work on the song.

import { useState } from "react";
import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";

export interface AgentControl {
  enabled: boolean;
  setEnabled(value: boolean): Promise<void>;
}

/** Properties of `AgentDialog`. */
export interface AgentDialogProps {
  /** Address for agents. */
  agentUrl: string;
  control?: AgentControl;
  onClose: () => void;
}

/** Show the address for agents, and the commands for two usual ones. */
export function AgentDialog({ agentUrl, control, onClose }: AgentDialogProps): JSX.Element {
  const [enabled, setEnabled] = useState(control?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    if (!control || busy) return;
    setBusy(true);
    setError("");
    try {
      await control.setEnabled(!enabled);
      setEnabled(control.enabled);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Connect an agent" onClose={onClose}>
      <p className="ss-dialog-text">
        An AI agent on this computer can read and change the open song. You see each change at
        once, and can undo it.
      </p>
      {control && (
        <>
          <p className="ss-dialog-text" role="status">
            {enabled ? "MCP is running on this computer." : "MCP is off. Access lasts until you stop it or quit."}
          </p>
          <button className="ss-button" type="button" onClick={toggle} disabled={busy}>
            {enabled ? "Stop server" : "Run server"}
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      {enabled && (
        <>
          <p className="ss-dialog-text">The agent needs this MCP address:</p>
          <pre className="ss-agent-dialog-code">{agentUrl}</pre>
          <p className="ss-dialog-text">Claude Code:</p>
          <pre className="ss-agent-dialog-code">
            claude mcp add --transport http simple-studio {agentUrl}
          </pre>
          <p className="ss-dialog-text">Codex:</p>
          <pre className="ss-agent-dialog-code">codex mcp add simple-studio --url {agentUrl}</pre>
          {!control && <p className="ss-dialog-text">Keep this page open while the agent works.</p>}
        </>
      )}
    </Dialog>
  );
}
