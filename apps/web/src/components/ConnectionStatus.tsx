"use client";

import { useEffect, useState } from "react";
import type { StreamStatus } from "@/lib/price-stream-client";
import { DOT_CLASSES, PILL_CLASSES } from "@/constants/connection-status.styles";

type ConnectionStatusProps = {
  status: StreamStatus;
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
