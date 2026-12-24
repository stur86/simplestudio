// The error for a call that an agent must correct.

/** Raised when a tool cannot do what an agent wants. The agent reads the message. */
export class ToolError extends Error {
  /** @param message - A sentence that tells what is wrong, and if possible what to do. */
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}
