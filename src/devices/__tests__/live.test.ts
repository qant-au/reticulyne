// Live state over a recorded run of the simulator
// (src/signalk/__tests__/fixtures/simulator-live.jsonl.gz, made with
// scripts/record-signalk.mjs on a server with security on). Along its 110 s:
//
//   20 s   depthSounderSilent: the sounder stops
//   45 s   cleared: the sounder is back
//   60 s   windInstrumentFrozen: the wind paths keep arriving with fresh
//          timestamps, but their values stop changing
//   90 s   cleared

import { join } from 'node:path';
import { createSignalKSource, type SignalKSource } from 'src/signalk';
import { loadRecording, ReplayServer } from 'src/signalk/__tests__/replay';
import { keyReadings } from '../readings';
import {
  createPulseLimiter,
  dropConnectors,
  nodeCatalogueItem,
  pulseReversed
} from '../live';

const recording = loadRecording(
  join(__dirname, '../../signalk/__tests__/fixtures/simulator-live.jsonl.gz')
);
jest.setTimeout(30000);

let server: ReplayServer;
let source: SignalKSource;

const at = async (seconds: number) => {
  await jest.advanceTimersByTimeAsync(seconds * 1000 - server.elapsed());
};
const device = (id: string) => {
  const d = source.device(id);
  if (!d) throw new Error(`no device ${id}`);
  return d;
};
const texts = (item: string, id: string) => {
  return keyReadings(item, device(id))
    .map((r) => {
      return `${r.label} ${r.text}`;
    })
    .join(', ');
};

beforeEach(() => {
  jest.useFakeTimers({ now: recording.start });
  server = new ReplayServer(recording, {
    username: 'admin',
    password: 'sim-test-pass'
  });
  source = createSignalKSource({
    url: 'http://boat.test:3000',
    username: 'admin',
    password: 'sim-test-pass',
    fetch: server.fetch,
    WebSocket: server.WebSocket
  });
  source.start();
});

afterEach(() => {
  source.stop();
  jest.useRealTimers();
});

describe('key values on the recorded run', () => {
  test('each node shows the values its catalogue item is about', async () => {
    await at(15);
    expect(texts('depth-transducer', 'simulator.sounder')).toMatch(
      /^Depth \d+\.\d m$/
    );
    expect(texts('wind-instrument', 'simulator')).toMatch(
      /^Wind \d+\.\d kn, Angle \d+° (port|stbd)$/
    );
    expect(texts('engine-gateway', 'simulator')).toMatch(
      /^Engine \d[\d,]* rpm, Coolant \d+\.\d °C, Oil \d+ kPa$/
    );
    expect(texts('battery-monitor', 'simulator')).toMatch(
      /^Battery house \d+\.\d V, Battery start \d+\.\d V/
    );
  });

  test('never the position', async () => {
    await at(15);
    expect(texts('gps-receiver', 'simulator')).toMatch(
      /^SOG \d+\.\d kn, COG \d+°$/
    );
    for (const item of [undefined, 'gps-receiver', 'signalk-server']) {
      for (const r of keyReadings(item, device('simulator'))) {
        expect(r.path).not.toMatch(/position/);
      }
    }
    // even from a device that kept it, which the source never does
    const kept = {
      values: {
        'navigation.position': {
          value: { latitude: 25.7, longitude: -80.2 },
          timestamp: '',
          receivedAt: 0
        }
      }
    };
    expect(keyReadings('gps-receiver', kept)).toEqual([]);
  });

  test('a node standing in for a source that sends for several kinds shows one of each', async () => {
    await at(15);
    // the simulator source, drawn as a Signal K server: wind, engine and
    // exhaust come first of the kinds it sends for
    expect(
      keyReadings('signalk-server', device('simulator')).map((r) => {
        return r.label;
      })
    ).toEqual(['Wind', 'Engine', 'Exhaust']);
  });

  test('a frozen wind instrument reads as live, with values that have stopped', async () => {
    await at(10);
    const before = texts('wind-instrument', 'simulator');
    await at(25);
    // moving with the gusts before the fault
    expect(texts('wind-instrument', 'simulator')).not.toBe(before);

    await at(65);
    const frozen = texts('wind-instrument', 'simulator');
    await at(88);
    expect(texts('wind-instrument', 'simulator')).toBe(frozen);
    // the stream gives nothing else to catch it with
    expect(device('simulator').state).toBe('live');

    await at(100);
    expect(texts('wind-instrument', 'simulator')).not.toBe(frozen);
  });
});

describe('pulses', () => {
  test('a busy device pulses at most every two seconds; a quiet one not at all', async () => {
    const limiter = createPulseLimiter();
    const pulses = { sounder: 0, wind: 0 };
    const tick = (from: number, to: number) => {
      const counts = { sounder: 0, wind: 0 };
      return (async () => {
        for (let t = from; t <= to; t += 0.25) {
          await at(t);
          const now = Date.now();
          if (
            limiter.due('sounder', device('simulator.sounder').lastHeard, now)
          )
            counts.sounder += 1;
          if (limiter.due('wind', device('simulator').lastHeard, now))
            counts.wind += 1;
        }
        return counts;
      })();
    };
    const live = await tick(5, 15);
    pulses.sounder = live.sounder;
    pulses.wind = live.wind;
    // the simulator sends every second: about one pulse every two seconds
    expect(pulses.wind).toBeGreaterThanOrEqual(4);
    expect(pulses.wind).toBeLessThanOrEqual(6);
    expect(pulses.sounder).toBeGreaterThanOrEqual(4);
    expect(pulses.sounder).toBeLessThanOrEqual(6);

    // pulse what it sent before it stopped, then nothing while silent
    await tick(15, 24);
    const silent = await tick(25, 44);
    expect(silent.sounder).toBe(0);
    expect(silent.wind).toBeGreaterThanOrEqual(10);
  });
});

describe('drops', () => {
  const connectors = [
    {
      id: 'k1',
      connection: 'c1',
      anchors: [{ ref: { item: 'tee' } }, { ref: { item: 'gps' } }]
    },
    {
      id: 'k2',
      connection: 'c2',
      anchors: [{ ref: { item: 'gps' } }, { ref: { item: 'plotter' } }]
    },
    { id: 'k3', anchors: [{ ref: { item: 'tee' } }, { ref: { item: 'log' } }] }
  ];
  const connections = [
    { id: 'c1', kind: 'nmea-2000' },
    { id: 'c2', kind: 'nmea-0183' }
  ];

  test('a node drop is its NMEA 2000 connector where the diagram says so', () => {
    expect(
      dropConnectors('gps', connectors, connections).map((c) => {
        return c.id;
      })
    ).toEqual(['k1']);
    expect(
      dropConnectors('log', connectors, connections).map((c) => {
        return c.id;
      })
    ).toEqual(['k3']);
  });

  test('a pulse leaves the node, whichever end of the connector it is', () => {
    expect(pulseReversed(connectors[0], 'gps')).toBe(true);
    expect(pulseReversed(connectors[1], 'gps')).toBe(false);
  });

  test('a node is its catalogue item by its link, else by its icon', () => {
    expect(
      nodeCatalogueItem({
        links: [{ source: 'reticulyne', ref: 'wind-instrument' }]
      })
    ).toBe('wind-instrument');
    expect(nodeCatalogueItem({ icon: 'reticulyne-depth-transducer' })).toBe(
      'depth-transducer'
    );
    expect(nodeCatalogueItem({ icon: 'aws-ec2' })).toBeUndefined();
  });
});
