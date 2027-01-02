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
      <div className="ss-agent-dialog">
        <p className="ss-dialog-text">
          Local AI agents can read and edit this song. You can undo their changes.
        </p>
        <div className="ss-agent-server">
          <div className="ss-agent-status" role="status">
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
              {enabled ? (
                <>
                  <circle cx="10" cy="10" r="9" fill="var(--good)" />
                  <path d="M5.5 10l3 3 6-6" stroke="var(--surface)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </>
              ) : (
                <circle cx="10" cy="10" r="5" fill="var(--dim)" />
              )}
            </svg>
            {enabled ? "MCP server running" : "MCP server off"}
          </div>
          {control && (
            <button className={enabled ? "ss-button ss-agent-toggle" : "ss-button ss-agent-toggle is-start"} type="button" onClick={toggle} disabled={busy}>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                {enabled ? <rect x="1" y="1" width="10" height="10" rx="1" /> : <path d="M2 0.5 11 6 2 11.5Z" />}
              </svg>
              {enabled ? "Stop server" : "Run server"}
            </button>
          )}
        </div>
        {error && <p className="ss-dialog-text" role="alert">{error}</p>}
        {enabled && (
          <>
            <Command label="MCP address" text={agentUrl} />
            <Command label="Claude Code" text={`claude mcp add --transport http simple-studio ${agentUrl}`} />
            <Command label="Codex" text={`codex mcp add simple-studio --url ${agentUrl}`} />
          </>
        )}
        <p className="ss-dialog-text ss-agent-note">
          {control ? "Access ends when you stop the server or quit Simple Studio." : "Keep this page open while the agent works."}
        </p>
      </div>
    </Dialog>
  );
}

function Command({ label, text }: { label: string; text: string }): JSX.Element {
  return (
    <div>
      <strong>{label}</strong>
      <pre className="ss-agent-dialog-code">{text}</pre>
    </div>
  );
}
