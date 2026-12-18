"use client";

import { useEffect, useState } from "react";
import type { StreamStatus } from "@/lib/price-stream-client";

type ConnectionStatusProps = {
  status: StreamStatus;
};

const PILL_CLASSES = {
  connecting: "bg-divider text-muted",
  open: "bg-live-bg text-up",
  reconnecting: "bg-divider text-muted",
  closed: "bg-down-flash text-down",
};

const DOT_CLASSES = {
  connecting: "bg-muted",
  open: "bg-up-strong",
  reconnecting: "bg-muted",
  closed: "bg-down-strong",
};

export function ConnectionStatus({ status }: ConnectionStatusProps) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (status.state !== "reconnecting") return;
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [status.state]);

  const secondsLeft =
    now === 0 || status.nextAttemptAt === null
      ? null
      : Math.max(0, Math.ceil((status.nextAttemptAt - now) / 1000));

  const labels = {
    connecting: "Connecting…",
    open: "Live",
    reconnecting: secondsLeft === null ? "Reconnecting…" : `Reconnecting in ${secondsLeft} s`,
    closed: "Disconnected",
  };

  return (
    <span
      data-testid="stream-status"
      role="status"
      className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-xs font-semibold ${PILL_CLASSES[status.state]}`}
    >
      <span className={`size-2 rounded-full ${DOT_CLASSES[status.state]}`} aria-hidden="true" />
      {labels[status.state]}
    </span>
  );
}
