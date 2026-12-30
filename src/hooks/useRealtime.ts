import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '@/services/api';

type SyncListener = (eventName: string, data: any) => void;

export function useRealtime(onEvent: SyncListener, deps: any[] = []) {
  const [connected, setConnected] = useState<boolean>(navigator.onLine);
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;

    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: any = null;
    let pollTimer: any = null;
    let hasConnectedOnce = false;

    const connectSSE = () => {
      if (closed) return;
      es = new EventSource(`/api/hq/events?token=${encodeURIComponent(token)}`);

      es.addEventListener('connected', () => {
        setConnected(true);
        if (hasConnectedOnce) {
          callbackRef.current('focus:revalidate', {});
        }
        hasConnectedOnce = true;
      });

      const forward = (evtName: string) => (e: MessageEvent) => {
        try {
          callbackRef.current(evtName, JSON.parse(e.data));
        } catch {
          callbackRef.current(evtName, {});
        }
      };

      es.addEventListener('inventory:updated', forward('inventory:updated'));
      es.addEventListener('order:updated', forward('order:updated'));
      es.addEventListener('notification:created', forward('notification:created'));
      es.addEventListener('branch:updated', forward('branch:updated'));

      es.onerror = () => {
        setConnected(navigator.onLine);
        es?.close();
        if (!closed) {
          retryTimer = setTimeout(connectSSE, 5000);
        }
      };
    };

    const startSync = async () => {
      let mode: 'sse' | 'polling' = 'sse';
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          const data = await res.json();
          if (data?.realtime === 'polling') mode = 'polling';
        }
      } catch {
        // Fallback cleanly to SSE/polling
      }
      if (closed) return;

      if (mode === 'sse') {
        connectSSE();
      } else {
        setConnected(navigator.onLine);
      }

      const intervalMs = mode === 'polling' ? 5000 : 12000;
      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          callbackRef.current('focus:revalidate', {});
        }
      }, intervalMs);
    };

    startSync();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        callbackRef.current('focus:revalidate', {});
      }
    };
    const handleOnline = () => {
      setConnected(true);
      callbackRef.current('focus:revalidate', {});
    };
    const handleOffline = () => setConnected(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(pollTimer);
      es?.close();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, deps);

  return { connected };
}
