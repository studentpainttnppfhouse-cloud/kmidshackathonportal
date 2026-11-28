"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { hasChanges, type ChangeSet } from "@/lib/email/view";

export type LiveStatus = "live" | "polling" | "offline";

const POLL_MS = 10_000;
const RETRY_STREAM_MS = 30_000;
const DEBOUNCE_MS = 500;

/**
 * Keeps an Email page fresh. Tries a Server-Sent Events stream first. If that
 * fails, it asks `/api/email/changes` every 10 seconds, and tries the stream
 * again now and then. New mail and delivery changes call `router.refresh()`.
 */
export function useEmailLive(options: { refresh?: boolean; onChange?: (c: ChangeSet) => void } = {}): {
  status: LiveStatus;
  lastSync: Date | null;
} {
  const { refresh = true, onChange } = options;
  const router = useRouter();
  const [status, setStatus] = useState<LiveStatus>("polling");
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const changed = useCallback(
    (c: ChangeSet) => {
      setLastSync(new Date());
      if (!hasChanges(c)) return;
      onChangeRef.current?.(c);
      if (!refresh) return;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => router.refresh(), DEBOUNCE_MS);
    },
    [refresh, router],
  );

  useEffect(() => {
    let stopped = false;
    let source: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cursor = new Date().toISOString();

    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    const pollOnce = async () => {
      try {
        const res = await fetch(`/api/email/changes?since=${encodeURIComponent(cursor)}`, { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as ChangeSet;
        if (stopped) return;
        cursor = data.now;
        setStatus("polling");
        changed(data);
      } catch {
        if (!stopped) setStatus("offline");
      }
    };

    const startPolling = () => {
      if (pollTimer || stopped) return;
      void pollOnce();
      pollTimer = setInterval(() => void pollOnce(), POLL_MS);
    };

    const connect = () => {
      if (stopped) return;
      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      const es = new EventSource(`/api/email/stream?since=${encodeURIComponent(cursor)}`);
      source = es;
      es.onopen = () => {
        if (stopped) return;
        stopPolling();
        setStatus("live");
        setLastSync(new Date());
      };
      es.addEventListener("change", (event) => {
        try {
          const data = JSON.parse((event as MessageEvent<string>).data) as ChangeSet;
          cursor = data.now;
          changed(data);
        } catch {
          // Ignore a malformed event.
        }
      });
      es.addEventListener("bye", () => {
        es.close();
        source = null;
        connect();
      });
      es.onerror = () => {
        es.close();
        source = null;
        if (stopped) return;
        setStatus("offline");
        startPolling();
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(connect, RETRY_STREAM_MS);
      };
    };

    connect();

    const onVisible = () => {
      if (document.visibilityState === "visible" && !source && !stopped) void pollOnce();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      source?.close();
      stopPolling();
      if (retryTimer) clearTimeout(retryTimer);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [changed]);

  return { status, lastSync };
}

/** The small pill in the workspace header. */
export function LiveStatusPill() {
  const { status } = useEmailLive();
  const text = status === "live" ? "Live" : status === "polling" ? "Updating every 10 s" : "Offline, retrying";
  const tone =
    status === "live" ? "bg-ok-soft text-ok-strong" : status === "polling" ? "bg-info-soft text-info-strong" : "bg-warn-soft text-warn-strong";
  return (
    <span className={`hs-pill ${tone}`} role="status" aria-live="polite" title="Mail and delivery status update on their own.">
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${status === "live" ? "bg-ok" : status === "polling" ? "bg-info" : "bg-warn"}`} />
      {text}
    </span>
  );
}
