// Connects to a Signal K server, reads its delta stream and sources tree, and
// keeps the devices on the bus with their state. See docs/api.md.

import { DeviceTracker, type Delta } from './tracker';
import type { SignalKConnectionState, SignalKDevice } from './types';

/** The parts of the WebSocket API the source uses. */
export interface SignalKWebSocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

export type SignalKWebSocketConstructor = new (url: string) => SignalKWebSocket;

export type SignalKFetch = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface SignalKSourceOptions {
  /** The server's address, such as `http://boat.local:3000`. */
  url: string;
  /** Log in with these when the server has security on. */
  username?: string;
  password?: string;
  /** Or use a token the host already has (a device token, say). */
  token?: string;
  /** A device is quiet after this many of its intervals without news (10). */
  quietAfterIntervals?: number;
  /** ...and never sooner than this, in milliseconds (10,000). */
  quietMinMs?: number;
  /** How often to read the sources tree again, in milliseconds (10,000). */
  sourcesEveryMs?: number;
  /** The first wait before reconnecting, doubling to `reconnectMaxMs` (1,000). */
  reconnectMinMs?: number;
  /** The longest wait between reconnection attempts (30,000). */
  reconnectMaxMs?: number;
  /** Defaults to the global `WebSocket`. */
  WebSocket?: SignalKWebSocketConstructor;
  /** Defaults to the global `fetch`. */
  fetch?: SignalKFetch;
}

export interface SignalKSource {
  /** Connects, and keeps reconnecting after a drop, until `stop()`. */
  start(): void;
  /** Closes the connection; what the source knows is kept. */
  stop(): void;
  readonly connection: SignalKConnectionState;
  /** Why the connection is `unauthorized`, or the last connection error. */
  readonly error: string | undefined;
  /** Every device seen, in the order first seen. */
  devices(): SignalKDevice[];
  device(id: string): SignalKDevice | undefined;
  /** Called after any change to the devices or the connection. */
  subscribe(listener: () => void): () => void;
}

const TICK_MS = 1000;
const SOURCES_PATH = '/signalk/v1/api/sources';
const LOGIN_PATH = '/signalk/v1/auth/login';
const STREAM_PATH = '/signalk/v1/stream';
const NOTIFICATIONS_PATH = '/signalk/v1/api/vessels/self/notifications';

class Unauthorized extends Error {}

/**
 * The stream's clock: the server's time, from the hello and the newest update
 * timestamps, carried forward by the local clock between messages and held
 * while disconnected. Comparing against it rather than the viewer's own clock
 * keeps a server whose clock differs from the browser's from reading as
 * quiet.
 */
class StreamClock {
  private anchor: number | undefined;
  private anchoredAt = 0;
  private held = true;

  now(): number {
    if (this.anchor === undefined) return Date.now();
    return this.held
      ? this.anchor
      : this.anchor + (Date.now() - this.anchoredAt);
  }

  observe(ms: number): void {
    if (Number.isNaN(ms)) return;
    if (this.anchor === undefined || ms > this.now()) {
      this.anchor = ms;
      this.anchoredAt = Date.now();
    }
  }

  hold(): void {
    if (this.anchor !== undefined) this.anchor = this.now();
    this.held = true;
  }

  run(): void {
    if (this.held && this.anchor !== undefined) this.anchoredAt = Date.now();
    this.held = false;
  }
}

const parse = (data: unknown): unknown => {
  if (typeof data !== 'string') return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
};

export const createSignalKSource = (
  options: SignalKSourceOptions
): SignalKSource => {
  const base = options.url.replace(/\/+$/, '');
  const WebSocketImpl =
    options.WebSocket ??
    (globalThis as unknown as { WebSocket?: SignalKWebSocketConstructor })
      .WebSocket;
  const fetchImpl =
    options.fetch ??
    (globalThis as unknown as { fetch?: SignalKFetch }).fetch?.bind(globalThis);
  const sourcesEveryMs = options.sourcesEveryMs ?? 10000;
  const reconnectMinMs = options.reconnectMinMs ?? 1000;
  const reconnectMaxMs = options.reconnectMaxMs ?? 30000;
  const tracker = new DeviceTracker({
    quietAfterIntervals: options.quietAfterIntervals ?? 10,
    quietMinMs: options.quietMinMs ?? 10000
  });
  const clock = new StreamClock();
  const listeners = new Set<() => void>();

  let token = options.token;
  let connection: SignalKConnectionState = 'idle';
  let error: string | undefined;
  let running = false;
  let socket: SignalKWebSocket | undefined;
  let everConnected = false;
  let graceDue = false;
  let attempt = 0;
  let generation = 0;
  let tick: ReturnType<typeof setInterval> | undefined;
  let sourcesTimer: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let emitQueued = false;
  // assigned below; scheduleRetry calls it
  let connect: () => Promise<void> = async () => {};

  const emit = () => {
    if (emitQueued) return;
    emitQueued = true;
    queueMicrotask(() => {
      emitQueued = false;
      for (const listener of [...listeners]) listener();
    });
  };

  const setConnection = (next: SignalKConnectionState, why?: string) => {
    if (next === connection && why === error) return;
    connection = next;
    error = why;
    emit();
  };

  const headers = (): Record<string, string> => {
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const login = async () => {
    if (!fetchImpl) throw new Error('no fetch available');
    if (options.username === undefined || options.password === undefined) {
      throw new Unauthorized('the server has security on: log in to read it');
    }
    const res = await fetchImpl(`${base}${LOGIN_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: options.username,
        password: options.password
      })
    });
    if (res.status === 401 || res.status === 403) {
      throw new Unauthorized('the server refused the login');
    }
    if (!res.ok) throw new Error(`login failed: HTTP ${res.status}`);
    const body = (await res.json()) as { token?: unknown };
    if (typeof body?.token !== 'string') {
      throw new Error('login answered without a token');
    }
    token = body.token;
  };

  const readSources = async (mayLogin = true): Promise<void> => {
    if (!fetchImpl) throw new Error('no fetch available');
    const res = await fetchImpl(`${base}${SOURCES_PATH}`, {
      headers: headers()
    });
    if (res.status === 401 || res.status === 403) {
      if (!mayLogin) throw new Unauthorized('the server refused the login');
      token = undefined;
      await login();
      return readSources(false);
    }
    if (!res.ok) throw new Error(`sources: HTTP ${res.status}`);
    const changed = tracker.ingestSources(await res.json());
    tracker.evaluate(clock.now());
    if (changed) emit();
  };

  /**
   * The stream opens without cached values, so an alarm raised (or cleared)
   * while it was down, or before it opened, is read from the REST tree.
   */
  const readNotifications = async () => {
    if (!fetchImpl) return;
    const res = await fetchImpl(`${base}${NOTIFICATIONS_PATH}`, {
      headers: headers()
    });
    if (!res.ok) return;
    if (tracker.ingestNotifications(await res.json())) {
      tracker.evaluate(clock.now());
      emit();
    }
  };

  const stopTimers = () => {
    if (tick) clearInterval(tick);
    if (sourcesTimer) clearInterval(sourcesTimer);
    tick = undefined;
    sourcesTimer = undefined;
  };

  const scheduleRetry = (why: string) => {
    if (!running) return;
    const wait = Math.min(reconnectMaxMs, reconnectMinMs * 2 ** attempt);
    attempt += 1;
    setConnection('reconnecting', why);
    retry = setTimeout(() => {
      retry = undefined;
      void connect();
    }, wait);
  };

  const onMessage = (data: unknown) => {
    const message = parse(data) as
      (Delta & { self?: string; timestamp?: string }) | undefined;
    if (!message || typeof message !== 'object') return;
    if (typeof message.timestamp === 'string') {
      clock.observe(Date.parse(message.timestamp));
    }
    for (const update of message.updates ?? []) {
      if (typeof update.timestamp === 'string') {
        clock.observe(Date.parse(update.timestamp));
      }
    }
    if (graceDue) {
      graceDue = false;
      tracker.grace(clock.now());
    }
    if (message.updates && tracker.ingestDelta(message, clock.now())) {
      tracker.evaluate(clock.now());
      emit();
    }
  };

  connect = async () => {
    if (!running) return;
    const mine = ++generation;
    setConnection(everConnected ? 'reconnecting' : 'connecting', error);
    try {
      await readSources();
    } catch (e) {
      if (mine !== generation || !running) return;
      if (e instanceof Unauthorized) {
        running = false;
        setConnection('unauthorized', e.message);
        return;
      }
      scheduleRetry(e instanceof Error ? e.message : String(e));
      return;
    }
    if (mine !== generation || !running) return;
    if (!WebSocketImpl) {
      running = false;
      setConnection('stopped', 'no WebSocket available');
      return;
    }
    const query = ['subscribe=none', 'sendCachedValues=false'];
    if (token) query.push(`token=${encodeURIComponent(token)}`);
    const ws = new WebSocketImpl(
      `${base.replace(/^http/, 'ws')}${STREAM_PATH}?${query.join('&')}`
    );
    socket = ws;
    ws.onopen = () => {
      if (socket !== ws) return;
      attempt = 0;
      graceDue = everConnected;
      everConnected = true;
      clock.run();
      ws.send(
        JSON.stringify({
          context: 'vessels.self',
          subscribe: [{ path: '*', policy: 'instant' }]
        })
      );
      setConnection('connected');
      readNotifications().catch(() => {
        // the stream carries any change from here on
      });
      tick = setInterval(() => {
        if (tracker.evaluate(clock.now())) emit();
      }, TICK_MS);
      sourcesTimer = setInterval(() => {
        readSources().catch((e: unknown) => {
          if (e instanceof Unauthorized) {
            running = false;
            stopTimers();
            ws.close();
            setConnection('unauthorized', e.message);
          }
        });
      }, sourcesEveryMs);
    };
    ws.onmessage = (event) => {
      if (socket === ws) onMessage(event.data);
    };
    ws.onerror = () => {
      // a close follows
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = undefined;
      stopTimers();
      clock.hold();
      // the token may have expired: read the sources (and log in) afresh
      if (options.username !== undefined) token = undefined;
      scheduleRetry('the connection closed');
    };
  };

  return {
    start() {
      if (running) return;
      running = true;
      attempt = 0;
      void connect();
    },
    stop() {
      running = false;
      generation += 1;
      if (retry) clearTimeout(retry);
      retry = undefined;
      stopTimers();
      clock.hold();
      const ws = socket;
      socket = undefined;
      ws?.close();
      setConnection('stopped');
    },
    get connection() {
      return connection;
    },
    get error() {
      return error;
    },
    devices() {
      return tracker.list();
    },
    device(id: string) {
      return tracker.get(id);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
};
