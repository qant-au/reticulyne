// Plays a run recorded with scripts/record-signalk.mjs back as a Signal K
// server in the browser, for the Signal K example: the sources tree and the
// notifications over the source's fetch, and the delta stream over its
// WebSocket, at the times they were recorded, looping. Every timestamp is
// moved on to now, and on by the run's length each time round, so the
// stream's clock runs on through the loop as a real server's would.

import type {
  SignalKFetch,
  SignalKWebSocket,
  SignalKWebSocketConstructor
} from 'src/signalk/source';

interface Line {
  kind: string;
  t?: number;
  at?: string;
  data?: Record<string, unknown>;
}

interface Update {
  timestamp?: string;
  $source?: string;
  values?: { path: string; value: unknown }[];
}

export interface RecordedRun {
  /** When it was recorded, in milliseconds since 1970. */
  start: number;
  /** Its length in milliseconds. */
  length: number;
  hello: Record<string, unknown>;
  /** The stream's messages, oldest first. */
  messages: { t: number; data: { updates?: Update[] } }[];
  /** The sources tree as the server gave it, over time. */
  sources: { t: number; data: unknown }[];
}

const isHello = (data: Record<string, unknown> | undefined) => {
  return Boolean(data && 'self' in data && !('updates' in data));
};

/** Reads a recording from its text, one JSON record a line. */
export const parseRun = (text: string): RecordedRun => {
  const lines = text
    .trim()
    .split('\n')
    .map((line) => {
      return JSON.parse(line) as Line;
    });
  const start = lines.find((l) => {
    return l.kind === 'start';
  });
  if (!start?.at) throw new Error('The recording has no start line.');
  const hello = lines.find((l) => {
    return l.kind === 'message' && isHello(l.data);
  });
  const last = lines[lines.length - 1];
  return {
    start: Date.parse(start.at),
    length: last.t ?? 0,
    hello: hello?.data ?? { self: 'vessels.self' },
    messages: lines
      .filter((l) => {
        return l.kind === 'message' && !isHello(l.data);
      })
      .map((l) => {
        return { t: l.t ?? 0, data: l.data as { updates?: Update[] } };
      }),
    sources: lines
      .filter((l) => {
        return l.kind === 'sources';
      })
      .map((l) => {
        return { t: l.t ?? 0, data: l.data };
      })
  };
};

/** Reads a gzipped recording, as `scripts/record-signalk.mjs` writes it. */
export const loadRun = async (url: string): Promise<RecordedRun> => {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`The recording did not load (${res.status}).`);
  }
  const text = await new Response(
    res.body.pipeThrough(new DecompressionStream('gzip'))
  ).text();
  return parseRun(text);
};

const shift = (iso: string | undefined, by: number) => {
  if (!iso) return iso;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? iso : new Date(ms + by).toISOString();
};

export interface RunPlayer {
  fetch: SignalKFetch;
  WebSocket: SignalKWebSocketConstructor;
  /** Where the run is now, in milliseconds from its start. */
  position(): number;
  /** How many times it has gone round. */
  loops(): number;
}

/**
 * A server that plays `run` from `fromMs` into it, looping. Only one stream
 * is open at a time, as with the source.
 */
export const playRun = (run: RecordedRun, fromMs = 0): RunPlayer => {
  const length = Math.max(run.length, 1);
  // when the run's start would have been, had it been playing all along
  const began = Date.now() - fromMs;
  const elapsed = () => {
    return Date.now() - began;
  };
  const position = () => {
    return elapsed() % length;
  };
  const loops = () => {
    return Math.floor(elapsed() / length);
  };
  // how far a time in the recording is moved on, in the current loop
  const offset = (loop: number) => {
    return began + loop * length - run.start;
  };

  const sourcesNow = () => {
    let tree: unknown = {};
    for (const s of run.sources) {
      if (s.t > position()) break;
      tree = s.data;
    }
    return tree;
  };

  // The notifications tree as the REST API would give it now: each
  // notification's latest value from the stream so far this time round.
  const notificationsNow = () => {
    const tree: Record<string, unknown> = {};
    const by = offset(loops());
    for (const m of run.messages) {
      if (m.t > position()) break;
      for (const u of m.data.updates ?? []) {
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
            timestamp: shift(u.timestamp, by)
          };
        }
      }
    }
    return tree;
  };

  const fetchRun: SignalKFetch = async (url) => {
    const path = new URL(url).pathname;
    const body = path.endsWith('/sources')
      ? sourcesNow()
      : path.endsWith('/notifications')
        ? notificationsNow()
        : {};
    return {
      ok: true,
      status: 200,
      json: async () => {
        return body;
      }
    };
  };

  class RunSocket implements SignalKWebSocket {
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    private open = false;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private loop = 0;
    private next = 0;

    constructor() {
      this.timer = setTimeout(() => {
        this.open = true;
        this.onopen?.({});
        this.deliver({
          ...run.hello,
          timestamp: new Date().toISOString()
        });
        // carry on from where the run is now
        this.loop = loops();
        const now = position();
        this.next = run.messages.findIndex((m) => {
          return m.t >= now;
        });
        if (this.next < 0) {
          this.next = 0;
          this.loop += 1;
        }
        this.schedule();
      }, 0);
    }

    private deliver(data: unknown) {
      if (this.open) this.onmessage?.({ data: JSON.stringify(data) });
    }

    private schedule() {
      if (!this.open || run.messages.length === 0) return;
      const m = run.messages[this.next];
      const due = began + this.loop * length + m.t;
      this.timer = setTimeout(
        () => {
          const by = offset(this.loop);
          this.deliver({
            ...m.data,
            updates: (m.data.updates ?? []).map((u) => {
              return { ...u, timestamp: shift(u.timestamp, by) };
            })
          });
          this.next += 1;
          if (this.next >= run.messages.length) {
            this.next = 0;
            this.loop += 1;
          }
          this.schedule();
        },
        Math.max(0, due - Date.now())
      );
    }

    send(): void {}

    close(): void {
      if (this.timer) clearTimeout(this.timer);
      if (!this.open) return;
      this.open = false;
      setTimeout(() => {
        this.onclose?.({ code: 1000 });
      }, 0);
    }
  }

  return {
    fetch: fetchRun,
    WebSocket: RunSocket as unknown as SignalKWebSocketConstructor,
    position,
    loops
  };
};
