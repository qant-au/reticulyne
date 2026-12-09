// The Signal K source against a recorded run of the Accurona simulator
// (fixtures/simulator-faults.jsonl.gz, made with scripts/record-signalk.mjs on a
// server with security on). Along the 170 s of the recording:
//
//   0 s     the sounder's shallow water alarm (a real one, from the passage),
//           clearing at 11.6 s and sounding again from 13.6 s to 37.6 s
//   25 s    depthSounderSilent: the sounder stops (last heard at 24.6 s)
//   55 s    cleared: the sounder is back
//   75 s    alternatorFailure on the port engine: a warning on its path
//   95 s    cleared
//   110 s   staleSensor on the outside temperature: its timestamp stops moving
//   145 s   cleared

import { join } from 'node:path';
import { createSignalKSource, type SignalKSource } from '../index';
import { loadRecording, ReplayServer } from './replay';

const recording = loadRecording(
  join(__dirname, 'fixtures/simulator-faults.jsonl.gz')
);
// Replaying minutes of a recording takes seconds, more on a loaded machine.
jest.setTimeout(30000);

const LOGIN = { username: 'admin', password: 'sim-test-pass' };

let server: ReplayServer;
let source: SignalKSource;

const open = (options: { username?: string; password?: string } = LOGIN) => {
  server = new ReplayServer(recording, LOGIN);
  source = createSignalKSource({
    url: 'http://boat.test:3000',
    ...options,
    fetch: server.fetch,
    WebSocket: server.WebSocket
  });
  source.start();
};

/** Runs the fake clock on to `seconds` into the recording. */
const at = async (seconds: number) => {
  await jest.advanceTimersByTimeAsync(seconds * 1000 - server.elapsed());
};

const device = (id: string) => {
  const d = source.device(id);
  if (!d) throw new Error(`no device ${id}`);
  return d;
};

beforeEach(() => {
  jest.useFakeTimers({ now: recording.start });
});

afterEach(() => {
  source?.stop();
  jest.useRealTimers();
});

describe('a recorded run of the simulator', () => {
  test('logs in, and finds its two devices by their source labels', async () => {
    open();
    await at(5);
    expect(source.connection).toBe('connected');
    expect(server.logins).toBe(1);
    expect(server.streamUrls[0]).toContain('token=replay-token-1');
    expect(server.streamUrls[0]).toContain('sendCachedValues=false');

    const devices = source.devices();
    expect(
      devices.map((d) => {
        return d.id;
      })
    ).toEqual(['simulator.sounder', 'simulator']);
    const sounder = device('simulator.sounder');
    expect(sounder).toMatchObject({
      label: 'simulator',
      type: 'plugin',
      sourceRefs: ['simulator.sounder']
    });
    expect(sounder.name).toBeUndefined();
    expect(sounder.address).toBeUndefined();
    expect(sounder.manufacturer).toBeUndefined();
    expect(Object.keys(sounder.values)).toEqual(
      expect.arrayContaining([
        'environment.depth.belowTransducer',
        'environment.depth.belowKeel'
      ])
    );
    // the server's own sources are not devices
    expect(source.device('signalk-server')).toBeUndefined();
  });

  test('learns each device interval from its timestamps', async () => {
    open();
    await at(20);
    // one second, give or take the server's jitter
    expect(Math.abs((device('simulator').intervalMs ?? 0) - 1000)).toBeLessThan(
      10
    );
    expect(
      Math.abs((device('simulator.sounder').intervalMs ?? 0) - 1000)
    ).toBeLessThan(10);
    // ten intervals, so just over ten seconds
    expect(device('simulator.sounder').quietAfterMs).toBeGreaterThanOrEqual(
      10000
    );
    expect(device('simulator.sounder').quietAfterMs).toBeLessThan(10100);
  });

  test('the sounder goes quiet, comes back and settles to live', async () => {
    open();
    await at(12);
    expect(device('simulator.sounder').state).toBe('live');

    await at(33);
    // heard 8 s ago: not quiet yet, but its shallow water alarm is on
    expect(device('simulator.sounder').state).toBe('faulting');

    await at(40);
    const quiet = device('simulator.sounder');
    expect(quiet.state).toBe('quiet');
    // last heard when its last update (stamped 23:38:08.754) arrived
    expect(
      (quiet.lastHeard ?? 0) - Date.parse('2026-12-08T23:38:08.754Z')
    ).toBeLessThan(50);
    // the warning the simulator raised is on the sounder's own path
    expect(quiet.notifications['environment.depth.belowTransducer']).toEqual(
      expect.objectContaining({
        state: 'warn',
        message: 'No depth: sounder not sending'
      })
    );
    expect(device('simulator').state).toBe('live');

    await at(57);
    expect(device('simulator.sounder').state).toBe('back');
    await at(67);
    expect(device('simulator.sounder').state).toBe('live');
  });

  test('an alarm on a device path makes that device faulting', async () => {
    open();
    await at(20);
    const shallow = device('simulator.sounder');
    expect(shallow.state).toBe('faulting');
    expect(shallow.faults).toEqual([
      {
        kind: 'notification',
        path: 'environment.depth.belowKeel',
        state: 'alarm',
        message: 'Shallow water'
      }
    ]);

    await at(85);
    const alternator = device('simulator');
    expect(alternator.state).toBe('faulting');
    expect(alternator.faults).toEqual([
      {
        kind: 'notification',
        path: 'propulsion.port.alternatorVoltage',
        state: 'warn',
        message: 'Port engine alternator not charging'
      }
    ]);
    await at(100);
    expect(device('simulator').state).toBe('live');
  });

  test('a value whose timestamp stops moving makes its device faulting', async () => {
    open();
    await at(118);
    // stale for under ten seconds: not yet
    expect(device('simulator').state).toBe('live');
    await at(135);
    const stale = device('simulator');
    expect(stale.state).toBe('faulting');
    expect(stale.faults).toEqual([
      {
        kind: 'stale',
        path: 'environment.outside.temperature',
        timestamp: '2026-12-08T23:39:35.835Z'
      }
    ]);
    await at(150);
    expect(device('simulator').state).toBe('live');
  });
});

describe('a dropped connection', () => {
  test('reconnects with what it knew, and no device reads as quiet or back', async () => {
    open();
    const states: string[] = [];
    source.subscribe(() => {
      if (states.at(-1) !== source.connection) states.push(source.connection);
    });
    await at(70);
    expect(device('simulator.sounder').state).toBe('live');

    server.up = false;
    server.drop();
    await at(73);
    expect(source.connection).toBe('reconnecting');
    // what it knew is kept while it is down
    expect(source.devices()).toHaveLength(2);
    expect(
      device('simulator.sounder').values['environment.depth.belowTransducer']
    ).toBeDefined();
    // the stream's clock stops with the stream: nothing goes quiet meanwhile
    await at(80);
    expect(device('simulator.sounder').state).toBe('live');

    // it retries at 71, 73 and 77 s, then 85 s
    server.up = true;
    await at(90);
    expect(source.connection).toBe('connected');
    expect(states).toEqual([
      'connecting',
      'connected',
      'reconnecting',
      'connected'
    ]);
    // logged in again with the reconnection, and still the same devices
    expect(server.logins).toBe(2);
    expect(
      source.devices().map((d) => {
        return d.id;
      })
    ).toEqual(['simulator.sounder', 'simulator']);
    // 15 s without a message is the stream's gap, not the sounder's
    expect(device('simulator.sounder').state).toBe('live');
    expect(device('simulator').state).toBe('faulting');
  });
});

describe('logging in', () => {
  test('without credentials, a secure server leaves it unauthorized', async () => {
    open({});
    await at(3);
    expect(source.connection).toBe('unauthorized');
    expect(source.error).toMatch(/security on/);
    expect(server.streamUrls).toEqual([]);
  });

  test('a refused login leaves it unauthorized and stops it trying', async () => {
    open({ username: 'admin', password: 'wrong' });
    await at(30);
    expect(source.connection).toBe('unauthorized');
    expect(source.error).toBe('the server refused the login');
    expect(server.logins).toBe(0);
    expect(server.streamUrls).toEqual([]);
  });

  test('an expired token is replaced by logging in again', async () => {
    open();
    await at(5);
    server.token = 'replay-token-2';
    // the next read of the sources tree is refused, and it logs in again
    await at(16);
    expect(server.logins).toBe(2);
    expect(source.connection).toBe('connected');
  });
});
