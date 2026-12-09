# Signal K

Reticulyne can show a boat's NMEA 2000 network live from a [Signal K](https://signalk.org) server:
which devices are on the bus, which node on the diagram each one is, and whether each is sending,
quiet, back or faulting. This page is the guide. The full reference (every option, field and
export) is in the [API reference](api.md#signal-k-source), and what the stream looks like is in
[Signal K simulator data](signal-k-simulator.md).

To see it without a boat, open the **Signal K** example in the examples app (`npm start`, or
port 2223 after `bash restart.sh`). It plays a recorded run of the
[Accurona simulator](signal-k-simulator.md) with no server, looping through its faults: the depth
sounder going silent and coming back, a failed alternator and a stale sensor. **Live server**
connects it to a server you name instead.

## Connecting

The source is a separate entry, `@reticulyne/editor/signalk`, with no dependencies. Create it with
the server's address, start it, and give it to the editor as its `deviceSource`:

```tsx
import Reticulyne from '@reticulyne/editor';
import { createSignalKSource } from '@reticulyne/editor/signalk';

const source = createSignalKSource({ url: 'http://boat.local:3000' });
source.start();

<Reticulyne initialData={scene} deviceSource={source} />;
```

The source is the host's: the editor reads it and never starts or stops it. Call `source.stop()`
when the page is done with it. It reads the server's sources tree and notifications over HTTP and
the delta stream over a WebSocket (`ws:` for an `http:` address, `wss:` for `https:`), and
reconnects by itself after a drop, waiting one second and doubling up to thirty.

`source.connection` says where it is: `connecting`, `connected`, `reconnecting` (the server is
down or out of reach, and it keeps trying), `unauthorized` (see below) or `stopped`.
`source.subscribe(listener)` is called after each change.

**From a browser page,** two things have to allow the connection:

- **The page's Content Security Policy.** Its `connect-src` must allow the server, as
  `http://boat.local:3000 ws://boat.local:3000`. The editor's own Docker image allows only its own
  origin; the examples image allows any server, for the example. A page served by the Signal K
  server itself (a webapp) needs nothing.
- **The server's CORS setting.** A Signal K server answers other origins as its **Security**
  settings say (**Allowed CORS origins**). Add the page's origin there if the server refuses it.

## Logging In

A server with security on refuses a viewer with no token. Give the source a user name and
password, and it logs in (`POST /signalk/v1/auth/login`) when the server refuses its first read,
and again whenever the token stops being accepted. A server with security off is read without
logging in. (So the browser's console shows one 401 on connecting to a server with security on.)

```ts
createSignalKSource({
  url: 'http://boat.local:3000',
  username: 'reticulyne',
  password: '...'
});
```

Or give it a `token` the host already holds, such as a device token approved in the server's
**Security, Access Requests**. Read access is all it needs; it never writes to the server.

With no credentials, or ones the server refuses, the source is `unauthorized` and stops trying,
with the reason in `source.error`, until `start()` is called again. Give the user somewhere to put
a user name and password; the example does this under **Live server**.

## Linking Nodes

A node on the diagram is linked to a device on the bus, and the link is saved with the diagram:
the device's NMEA 2000 NAME where the server gives one, so the link holds when the device moves
to another address, and its Signal K source reference (`can0.43`, `simulator.sounder`)
otherwise.

- **From the inspector.** Select a node: **Device on the bus** shows the device it is linked to,
  with its state, address, when it was last heard and any fault, and **Unlink**. An unlinked node
  has **Link to a device**, listing every device found.
- **By itself.** A node whose props carry a device's identity is linked as soon as that device is
  found: a NAME in `n2kName`, a serial number in `serialNumber`, or a source reference in
  `signalkSource`. A diagram drawn from a boat's records can carry these, and link itself the
  first time it is opened on board.
- **The Devices on the bus button** in the zoom row counts what needs a look: devices no node is
  linked to, and linked nodes whose device is missing or quiet. Its dialog lists both.

## The Starting Diagram

A boat with no diagram yet can start from what the server knows. With the diagram empty, the
**Devices on the bus** dialog offers **Draw a starting layout**: one NMEA 2000 backbone, a
terminator at each end, a power injector in the middle, and a tee for each device with the device
on its drop. Each device is drawn as the catalogue item its paths point to (a depth transducer for
`environment.depth.*`, a wind instrument for `environment.wind.*` and so on), already linked, with
what the server said about it in its props.

The stream says nothing about how the bus is really cabled, so the diagram says it is a starting
layout, in its description and in a note on the drawing. Move the devices to where they are and
delete the note. A device whose paths point to no single item is
drawn as the closest general one (a gateway, mostly) and listed in the dialog with why.

## What Each State Means

Each linked node shows its device's state under it, in the isometric view and the flat one, as a
word and a shape as well as a colour. While the device is quiet or back, its drop to the backbone
shows it too. A pulse runs along the drop when the device sends, at most one every two seconds,
and a few of its values sit under the state (depth, wind speed and angle, engine speed, battery
voltage and so on; never the position).

| State | Shown as | Means |
|---|---|---|
| Live | `● Live` | Sending, with nothing wrong. |
| Faulting | `▲ Faulting` | Sending, but a notification on one of its paths is raised (an alarm, a warning), or one of its values keeps arriving with the same old timestamp (a stale sensor). The inspector says which. |
| Quiet | `○ Quiet`, dashed, on the node and its drop | Not heard for ten of its usual intervals, and at least ten seconds. Its cable, its power or the device itself. |
| Back | `↻ Back`, on the node and its drop | Heard again after being quiet. It reads as back for one quiet threshold, then live, so a device that drops out now and then is noticed. |
| Not heard | `? Not heard`, dashed | The node is linked, but no device on the bus answers to its link. |

Time is the server's: a server whose clock differs from the viewer's does not make devices quiet,
and while the connection is down nothing goes quiet.

None of this is saved with the diagram, put on undo or drawn into an export, and the diagram
stays editable while it is live.

One fault does not show: an instrument whose values freeze while their timestamps carry on reads
as live, because the stream cannot tell it from a calm day. Its values under the node simply stop
moving. See [Gone quiet or faulting](signal-k-simulator.md#gone-quiet-or-faulting).

## Recording a Run

`scripts/record-signalk.mjs` records a server's stream and sources tree to a file, for tests and
for the example to play back. It needs Node 22 or later and nothing else:

```sh
node scripts/record-signalk.mjs --url http://127.0.0.1:3000 \
  --out run.jsonl.gz --seconds 180 \
  --username admin --password secret \
  --paths 'environment.*,propulsion.*,electrical.*,notifications.*'
```

| Option | |
|---|---|
| `--url` | The server. |
| `--out` | The file to write; gzipped when its name ends in `.gz`. |
| `--seconds` | How long to record. |
| `--username`, `--password` | For a server with security on. The token is not written to the file. |
| `--paths` | The self vessel's paths to subscribe to, comma separated, `*` for any part (all by default). Leave out `navigation.position` unless the run needs it. |
| `--sources-every` | How often to read the sources tree, in seconds (5). |

It opens the stream the way the source does, so a recording plays back as the source would have
seen it. Raise faults while it runs (from the simulator's page, or a script against its REST API)
and write down when, so the tests can check for them. Each line of the file is one JSON record:
the start, the login, each sources tree, and each stream message, with `t` the milliseconds since
the start.

The tests replay recordings with `src/signalk/__tests__/replay.ts`, under Jest's fake timers. The
example plays `src/signalk/__tests__/fixtures/simulator-faults.jsonl.gz` in the browser with
`src/examples/SignalK/recordedRun.ts`, moving every timestamp on to now and on again each time
round, so the run loops without anything going quiet at the seam.
