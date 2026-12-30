import { useEffect, useRef, useSyncExternalStore } from 'react';
import { api, getAuthToken } from '@/services/api';

type SyncListener = (eventName: string, data: any) => void;

/** The server sends a heartbeat every 15 s. A proxy can hold a dead stream open, so silence means it is lost. */
const SILENCE_LIMIT = 45000;

/** Without a live stream, how often to ask whether anything changed. */
const POLL_EVERY = 10000;
/** However it hears about changes, a page refreshes itself at least this often. */
const REFRESH_EVERY = 60000;

const EVENTS = ['inventory:updated', 'order:updated', 'notification:created', 'branch:updated'];

/**
 * One live connection per browser tab, shared by every component. (Browsers allow only six connections per
 * server, so one per component would freeze the app once a second tab was opened.)
 */
const listeners = new Set<SyncListener>();
const statusListeners = new Set<() => void>();
let connected = true; // assume the best until the first attempt answers, so pages don't flash "offline"
let stop: (() => void) | null = null;
let activeToken: string | null = null;

function emit(name: string, data: any = {}) {
  for (const listener of [...listeners]) listener(name, data);
}

function setConnected(next: boolean) {
  if (connected === next) return;
  connected = next;
  statusListeners.forEach((l) => l());
}

function start(): () => void {
  let es: EventSource | null = null;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;
  let hasConnectedOnce = false;
  let lastSync = Date.now();
  let lastHeard = Date.now();
  let lastPoll = Date.now();
  let version: number | undefined;
  let isStale = false;

  const revalidate = () => {
    lastSync = Date.now();
    isStale = false;
    emit('focus:revalidate');
  };

  const checkHealth = async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error();
      const health = await res.json();
      polling = health?.realtime === 'polling';
      if (version !== undefined && health.version !== version) isStale = true;
      version = health.version;
      return true;
    } catch {
      return false;
    }
  };

  const connect = async () => {
    const reachable = await checkHealth();
    if (closed) return;
    if (!reachable) {
      setConnected(false);
      retryTimer = setTimeout(connect, 4000);
      return;
    }
    if (polling) {
      setConnected(true);
      if (hasConnectedOnce) revalidate();
      hasConnectedOnce = true;
      return;
    }

    let ticket: string;
    try {
      ({ ticket } = await api.getStreamTicket());
    } catch {
      return dropped();
    }
    if (closed) return;
    lastHeard = Date.now();
    es = new EventSource(`/api/hq/events?ticket=${ticket}`);
    es.addEventListener('heartbeat', () => (lastHeard = Date.now()));
    es.addEventListener('connected', () => {
      setConnected(true);
      // Catch up on anything missed while disconnected
      if (hasConnectedOnce) revalidate();
      hasConnectedOnce = true;
    });
    for (const name of EVENTS) {
      es.addEventListener(name, (e) => {
        lastHeard = Date.now();
        try {
          emit(name, JSON.parse((e as MessageEvent).data));
        } catch {
          emit(name);
        }
      });
    }
    es.onerror = dropped;
  };

  const dropped = () => {
    es?.close();
    es = null;
    if (closed) return;
    setConnected(false);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, 4000);
  };

  connect();

  // Without a live stream, polling is the only source of updates; with one it is just a safety net
  const pollTimer = setInterval(async () => {
    if (es && Date.now() - lastHeard > SILENCE_LIMIT) return dropped();
    if (document.visibilityState !== 'visible') return;
    const due = Date.now() - lastSync >= REFRESH_EVERY;
    if (!polling) return due ? revalidate() : undefined;
    if (Date.now() - lastPoll < POLL_EVERY) return;
    lastPoll = Date.now();
    const ok = await checkHealth();
    if (closed) return;
    setConnected(ok);
    if (ok && (isStale || due)) revalidate();
  }, 5000);

  const onVisible = () => document.visibilityState === 'visible' && revalidate();
  const onOffline = () => setConnected(false);
  const onOnline = () => {
    es?.close();
    clearTimeout(retryTimer);
    connect();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  return () => {
    closed = true;
    clearTimeout(retryTimer);
    clearInterval(pollTimer);
    es?.close();
    setConnected(true);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

/** Open, replace or close the shared connection to match who is signed in and whether anyone is listening. */
function syncConnection() {
  const token = listeners.size ? getAuthToken() : null;
  if (token === activeToken) return;
  stop?.();
  stop = token ? start() : null;
  activeToken = token;
}

const subscribeStatus = (l: () => void) => {
  statusListeners.add(l);
  return () => statusListeners.delete(l);
};

/** Pass `enabled: false` where the caller has nothing to listen for (e.g. signed out). */
export function useRealtime(onEvent: SyncListener, enabled = true) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    const listener: SyncListener = (name, data) => callbackRef.current(name, data);
    listeners.add(listener);
    syncConnection();
    return () => {
      listeners.delete(listener);
      // Wait a tick: moving between pages unsubscribes one and immediately subscribes the next
      setTimeout(syncConnection, 0);
    };
  }, [enabled]);

  return { connected: useSyncExternalStore(subscribeStatus, () => connected) };
}
