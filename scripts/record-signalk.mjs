#!/usr/bin/env node
// Records a Signal K server's delta stream and sources tree to a file, for the
// tests to replay (src/signalk/__tests__/replay.ts). Node 22 or later; no
// dependencies.
//
//   node scripts/record-signalk.mjs --url http://127.0.0.1:3000 \
//     --out recording.jsonl.gz --seconds 180 \
//     [--username admin --password secret] [--paths 'environment.*,notifications.*'] \
//     [--sources-every 5]
//
// Each line is one JSON record, in the order it happened, with `t` the
// milliseconds since the recording started:
//
//   {"kind":"start","at":"<ISO time>","url":...,"paths":[...]}
//   {"t":0,"kind":"login","status":200}       when it logged in (no token kept)
//   {"t":5,"kind":"sources","data":{...}}     the sources tree, every few seconds
//   {"t":9,"kind":"open"}                      the stream opened
//   {"t":12,"kind":"message","data":{...}}    every stream message: the hello, deltas
//   {"t":180000,"kind":"close"}
//
// The stream is opened as @reticulyne/editor/signalk opens it (no cached values),
// subscribed to the self vessel's paths given (all of them by default). The file is
// gzipped when its name ends in .gz.

import { createWriteStream } from 'node:fs';
import { createGzip } from 'node:zlib';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:3000' },
    out: { type: 'string' },
    seconds: { type: 'string', default: '60' },
    username: { type: 'string' },
    password: { type: 'string' },
    paths: { type: 'string', default: '*' },
    'sources-every': { type: 'string', default: '5' }
  }
});

if (!args.out) {
  console.error('--out <file> is required');
  process.exit(2);
}

const base = args.url.replace(/\/+$/, '');
const paths = args.paths.split(',').map((p) => {
  return p.trim();
});
const started = Date.now();
const file = createWriteStream(args.out);
const out = args.out.endsWith('.gz') ? createGzip() : file;
if (out !== file) out.pipe(file);

const write = (record) => {
  out.write(`${JSON.stringify(record)}\n`);
};
const t = () => {
  return Date.now() - started;
};

write({
  kind: 'start',
  at: new Date(started).toISOString(),
  url: base,
  paths
});

let token;
if (args.username !== undefined) {
  const res = await fetch(`${base}/signalk/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: args.username, password: args.password })
  });
  write({ t: t(), kind: 'login', status: res.status });
  if (!res.ok) {
    console.error(`login failed: HTTP ${res.status}`);
    process.exit(1);
  }
  token = (await res.json()).token;
}

const headers = token ? { Authorization: `Bearer ${token}` } : {};
let sourcesCount = 0;
const readSources = async () => {
  const res = await fetch(`${base}/signalk/v1/api/sources`, { headers });
  if (res.ok) {
    write({ t: t(), kind: 'sources', data: await res.json() });
    sourcesCount += 1;
  } else {
    write({ t: t(), kind: 'sources', status: res.status });
  }
};
await readSources();
const sourcesTimer = setInterval(() => {
  readSources().catch((e) => {
    console.error(`sources: ${e.message}`);
  });
}, Number(args['sources-every']) * 1000);

const query = ['subscribe=none', 'sendCachedValues=false'];
if (token) query.push(`token=${encodeURIComponent(token)}`);
const ws = new WebSocket(
  `${base.replace(/^http/, 'ws')}/signalk/v1/stream?${query.join('&')}`
);
let messages = 0;
ws.onopen = () => {
  write({ t: t(), kind: 'open' });
  ws.send(
    JSON.stringify({
      context: 'vessels.self',
      subscribe: paths.map((path) => {
        return { path, policy: 'instant' };
      })
    })
  );
};
ws.onmessage = (event) => {
  write({ t: t(), kind: 'message', data: JSON.parse(event.data) });
  messages += 1;
};
ws.onclose = () => {
  write({ t: t(), kind: 'close' });
};
ws.onerror = (event) => {
  console.error(`stream error: ${event.message ?? 'unknown'}`);
};

setTimeout(() => {
  clearInterval(sourcesTimer);
  ws.onclose = null;
  ws.close();
  write({ t: t(), kind: 'close' });
  out.end();
  file.on('finish', () => {
    console.log(
      `${args.out}: ${messages} messages and ${sourcesCount} sources trees in ${args.seconds} s`
    );
  });
}, Number(args.seconds) * 1000);
