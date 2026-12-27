"use client";

import { useState } from "react";
import { retryConfirmation, completeSession } from "./daily-actions";

type Props = { kind: "retry"; id: string } | { kind: "complete"; id: string; revision: number };

export function SessionAction(props: Props) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    if (busy) return;
    const question = props.kind === "complete" ? "Mark this session as attended and completed?" : "Queue another confirmation email? If the first email arrived, the client may receive a second copy.";
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      setMessage(await (props.kind === "retry" ? retryConfirmation(props.id) : completeSession(props.id, props.revision)));
    } catch {
      setMessage("Unable to update this session. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  return <div><button type="button" className="admin-text-link" disabled={busy} onClick={run}>
    {busy ? "Saving…" : props.kind === "retry" ? "Retry confirmation" : "Mark completed"}
  </button><span className="daily-feedback" role="status">{message}</span></div>;
}
