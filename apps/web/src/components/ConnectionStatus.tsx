"use client";

import { useEffect, useState } from "react";
import { STREAM_URL } from "@/lib/config";

type Status = "connecting" | "open" | "closed";

const COLORS: Record<Status, string> = {
  connecting: "text-muted",
  open: "text-up",
  closed: "text-down",
};

export function ConnectionStatus() {
  const [status, setStatus] = useState<Status>("connecting");

  useEffect(() => {
    const socket = new WebSocket(STREAM_URL);
    socket.addEventListener("open", () => setStatus("open"));
    socket.addEventListener("close", () => setStatus("closed"));
    return () => socket.close();
  }, []);

  return (
    <span data-testid="stream-status" className={`text-[13px] ${COLORS[status]}`}>
      ● {status}
    </span>
  );
}
