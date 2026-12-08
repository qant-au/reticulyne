// Plays a recording made by scripts/record-signalk.mjs back as a Signal K
// server: a fetch for the sources tree and the login, and a WebSocket that
// sends the recorded messages at the times they were recorded. Driven by
// Jest's fake timers, with the clock set to the recording's start.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type {
  SignalKFetch,
  SignalKWebSocket,
  SignalKWebSocketConstructor
} from '../source';

export interface RecordLine {
  kind: 'start' | 'login' | 'sources' | 'open' | 'message' | 'close';
  t?: number;
  at?: string;
  status?: number;
  data?: Record<string, unknown>;
}

export interface Recording {
  /** When the recording started, in milliseconds since 1970. */
  start: number;
  lines: RecordLine[];
}

export const loadRecording = (file: string): Recording => {
  const raw = readFileSync(file);
  const text = file.endsWith('.gz')
    ? gunzipSync(raw).toString('utf8')
    : raw.toString('utf8');
  const lines = text
    .trim()
    .split('\n')
    .map((line) => {
      return JSON.parse(line) as RecordLine;
    });
  const start = lines.find((l) => {
    return l.kind === 'start';
  });
  if (!start?.at) throw new Error(`${file} has no start line`);
  return { start: Date.parse(start.at), lines };
};

const isHello = (data: Record<string, unknown> | undefined) => {
  return Boolean(data && 'self' in data && !('updates' in data));
};

export interface ReplayOptions {
  /** Security on: these log in, and nothing else is served without the token. */
  username?: string;
  password?: string;
}

class ReplaySocket implements SignalKWebSocket {
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly url: string;
  isOpen = false;
  private readonly server: ReplayServer;

  constructor(server: ReplayServer, url: string) {
    this.server = server;
    this.url = url;
    setTimeout(() => {
      if (this.server.accept(this)) {
        this.isOpen = true;
        this.onopen?.({});
        this.deliver(this.server.hello());
      } else {
        this.onerror?.({});
        this.onclose?.({ code: 1006 });
      }
    }, 0);
  }

  deliver(data: unknown): void {
    if (this.isOpen) this.onmessage?.({ data: JSON.stringify(data) });
  }

  send(data: string): void {
    this.server.subscriptions.push(JSON.parse(data));
  }

  close(): void {
    this.serverClose();
  }

  serverClose(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.server.forget(this);
    setTimeout(() => {
      this.onclose?.({ code: 1006 });
    }, 0);
  }
}

export class ReplayServer {
  readonly recording: Recording;
  readonly options: ReplayOptions;
  /** false: every request and connection fails, as with the server down */
  up = true;
  /** the token a login hands out; change it to make the current one expire */
  token = 'replay-token-1';
  logins = 0;
  /** every stream URL a client opened */
  readonly streamUrls: string[] = [];
  /** subscriptions the clients sent */
  readonly subscriptions: unknown[] = [];
  private socket: ReplaySocket | undefined;

  constructor(recording: Recording, options: ReplayOptions = {}) {
    this.recording = recording;
    this.options = options;
    for (const line of recording.lines) {
      if (line.kind !== 'message' || isHello(line.data)) continue;
      setTimeout(() => {
        this.socket?.deliver(line.data);
      }, line.t ?? 0);
    }
  }

  get secure(): boolean {
    return this.options.username !== undefined;
  }

  get open(): boolean {
    return Boolean(this.socket?.isOpen);
  }

  /** Milliseconds into the recording, on the fake clock. */
  elapsed(): number {
    return Date.now() - this.recording.start;
  }

  /** The server drops the connection. */
  drop(): void {
    this.socket?.serverClose();
  }

  private sourcesNow(): unknown {
    let tree: unknown = {};
    for (const line of this.recording.lines) {
      if ((line.t ?? 0) > this.elapsed()) break;
      if (line.kind === 'sources' && line.data) tree = line.data;
    }
    return tree;
  }

  /** The notifications tree as the REST API would give it now. */
  private notificationsNow(): unknown {
    const tree: Record<string, unknown> = {};
    for (const line of this.recording.lines) {
      if ((line.t ?? 0) > this.elapsed()) break;
      if (line.kind !== 'message') continue;
      const updates = (line.data?.updates ?? []) as {
        $source?: string;
        timestamp?: string;
        values?: { path: string; value: unknown }[];
      }[];
      for (const u of updates) {
        for (const v of u.values ?? []) {
          if (!v.path.startsWith('notifications.')) continue;
          const keys = v.path.slice('notifications.'.length).split('.');
          let node = tree;
          for (const key of keys.slice(0, -1)) {
            node[key] = (node[key] ?? {}) as Record<string, unknown>;
            node = node[key] as Record<string, unknown>;
          }
          node[keys[keys.length - 1]] = {
            value: v.value,
            $source: u.$source,
            timestamp: u.timestamp
          };
        }
      }
    }
    return tree;
  }

  readonly fetch: SignalKFetch = async (url, init) => {
    if (!this.up) throw new TypeError('fetch failed');
    const reply = (status: number, body: unknown = {}) => {
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => {
          return body;
        }
      };
    };
    const path = new URL(url).pathname;
    if (path === '/signalk/v1/auth/login' && init?.method === 'POST') {
      const body = JSON.parse(init.body ?? '{}');
      if (
        this.secure &&
        body.username === this.options.username &&
        body.password === this.options.password
      ) {
        this.logins += 1;
        return reply(200, { token: this.token, timeToLive: 3600 });
      }
      return reply(401, { message: 'Invalid username/password' });
    }
    const auth = init?.headers?.Authorization;
    if (path === '/signalk/v1/api/sources') {
      if (this.secure && auth !== `Bearer ${this.token}`) return reply(401);
      return reply(200, this.sourcesNow());
    }
    if (path === '/signalk/v1/api/vessels/self/notifications') {
      if (this.secure && auth !== `Bearer ${this.token}`) return reply(401);
      return reply(200, this.notificationsNow());
    }
    return reply(404);
  };

  readonly WebSocket: SignalKWebSocketConstructor = (() => {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const server = this;
    return class extends ReplaySocket {
      constructor(url: string) {
        super(server, url);
      }
    };
  })();

  /** @internal */
  accept(socket: ReplaySocket): boolean {
    this.streamUrls.push(socket.url);
    const token = new URL(socket.url).searchParams.get('token');
    if (!this.up || (this.secure && token !== this.token)) return false;
    this.socket?.serverClose();
    this.socket = socket;
    return true;
  }

  /** @internal */
  forget(socket: ReplaySocket): void {
    if (this.socket === socket) this.socket = undefined;
  }

  /** @internal */
  hello(): Record<string, unknown> {
    const recorded = this.recording.lines.find((l) => {
      return l.kind === 'message' && isHello(l.data);
    });
    return { ...recorded?.data, timestamp: new Date().toISOString() };
  }
}
