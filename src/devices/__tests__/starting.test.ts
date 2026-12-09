// The starting diagram, drawn from the recorded run of the Accurona simulator
// (src/signalk/__tests__/fixtures) and from devices shaped as a real NMEA 2000
// bus gives them.

import { join } from 'node:path';
import { validateScene, type SceneObject } from 'src/core';
import { topologyWarnings } from 'src/catalogue';
import { createSignalKSource } from 'src/signalk';
import type { SignalKDevice } from 'src/signalk/types';
import { loadRecording, ReplayServer } from 'src/signalk/__tests__/replay';
import { STARTING_LAYOUT_NOTE, startingLayout } from '../starting';

const recording = loadRecording(
  join(__dirname, '../../signalk/__tests__/fixtures/simulator-faults.jsonl.gz')
);

// Replaying minutes of a recording takes seconds, more on a loaded machine.
jest.setTimeout(30000);

const devicesAt = async (seconds: number) => {
  jest.useFakeTimers({ now: recording.start });
  const server = new ReplayServer(recording, {
    username: 'admin',
    password: 'sim-test-pass'
  });
  const source = createSignalKSource({
    url: 'http://boat.test:3000',
    username: 'admin',
    password: 'sim-test-pass',
    fetch: server.fetch,
    WebSocket: server.WebSocket
  });
  source.start();
  await jest.advanceTimersByTimeAsync(seconds * 1000);
  const devices = source.devices();
  source.stop();
  jest.useRealTimers();
  return devices;
};

const byElement = (objects: SceneObject[]) => {
  return objects.map((o) => {
    return o.links?.find((l) => {
      return l.source === 'reticulyne';
    })?.ref;
  });
};

describe('on the recorded simulator run', () => {
  test('draws both devices on a terminated, powered backbone', async () => {
    const devices = await devicesAt(20);
    const { scene, devices: drawn, unmatched } = startingLayout(devices);

    expect(validateScene(scene).ok).toBe(true);
    // the bus is wired as the catalogue says it may be
    expect(topologyWarnings(scene.objects, scene.connections ?? [])).toEqual(
      []
    );
    expect(byElement(scene.objects)).toEqual([
      'n2k-terminator-male',
      'n2k-tee',
      'depth-transducer',
      'n2k-tee',
      'n2k-power-injector',
      'n2k-tee',
      'signalk-server',
      'n2k-terminator-female'
    ]);

    // the sounder is its own source: a depth transducer, linked by source
    const sounder = scene.objects.find((o) => {
      return o.id === drawn[0].object;
    });
    expect(drawn[0]).toEqual({
      device: 'simulator.sounder',
      object: 'device-1',
      item: 'depth-transducer'
    });
    expect(sounder).toMatchObject({
      name: 'Depth Transducer',
      device: { source: 'simulator.sounder' }
    });

    // everything else shares one source, so no one item fits it
    expect(unmatched).toEqual([
      {
        device: 'simulator',
        object: 'device-2',
        item: 'signalk-server',
        reason: expect.stringContaining(
          'one source sends for 6 kinds of device'
        )
      }
    ]);
    for (const item of [
      'battery-monitor',
      'wind-instrument',
      'weather-station',
      'exhaust-temperature-sensor',
      'fuel-flow-sensor',
      'engine-gateway'
    ]) {
      expect(unmatched[0].reason).toContain(item);
    }
    expect(
      scene.objects.find((o) => {
        return o.id === 'device-2';
      })
    ).toMatchObject({
      name: 'Signal K Server (simulator)',
      device: { source: 'simulator' },
      description: expect.stringContaining('No catalogue item matches'),
      props: expect.objectContaining({ signalkSource: 'simulator' })
    });
  });

  test('says it is a starting layout', async () => {
    const { scene } = startingLayout(await devicesAt(5));
    const [view] = scene.views ?? [];
    expect(scene.description).toBe(STARTING_LAYOUT_NOTE);
    expect(view.kind !== 'plan' && view.textBoxes?.[0].content).toMatch(
      /^Starting layout/
    );
  });
});

const n2kDevice = (
  id: string,
  paths: string[],
  identity: Partial<SignalKDevice> = {}
): SignalKDevice => {
  return {
    id,
    label: 'can0',
    type: 'NMEA2000',
    sourceRefs: [id],
    state: 'live',
    faults: [],
    quietAfterMs: 10000,
    notifications: {},
    values: Object.fromEntries(
      paths.map((path) => {
        return [path, { value: 1, timestamp: '', receivedAt: 0 }];
      })
    ),
    ...identity
  };
};

describe('on a real bus', () => {
  const bus = [
    n2kDevice(
      'can0.43',
      ['navigation.speedOverGround', 'navigation.gnss.satellites'],
      {
        name: 'c0788c00e7e04312',
        address: 43,
        manufacturer: 'Garmin',
        product: 'GPS 24xd'
      }
    ),
    n2kDevice('can0.12', ['environment.wind.speedApparent']),
    n2kDevice('can0.20', ['electrical.batteries.house.voltage']),
    n2kDevice('can0.21', ['electrical.batteries.start.voltage']),
    n2kDevice('can0.60', ['propulsion.bowThruster.state']),
    n2kDevice('can0.70', ['environment.inside.saloon.temperature']),
    n2kDevice('can0.80', [])
  ];

  test('each device is its catalogue item, linked by NAME where it has one', () => {
    const { scene, devices, unmatched } = startingLayout(bus);
    expect(validateScene(scene).ok).toBe(true);
    expect(topologyWarnings(scene.objects, scene.connections ?? [])).toEqual(
      []
    );
    expect(
      devices.map((d) => {
        return d.item;
      })
    ).toEqual([
      'gps-receiver',
      'wind-instrument',
      'battery-monitor',
      'battery-monitor',
      'n2k-gateway',
      'weather-station',
      'n2k-gateway'
    ]);
    const objects = new Map(
      scene.objects.map((o) => {
        return [o.id, o];
      })
    );
    expect(objects.get('device-1')).toMatchObject({
      name: 'Garmin GPS 24xd',
      device: { name: 'c0788c00e7e04312' },
      props: expect.objectContaining({
        signalkSource: 'can0.43',
        n2kName: 'c0788c00e7e04312',
        address: 43,
        manufacturer: 'Garmin',
        product: 'GPS 24xd'
      })
    });
    // a matched device says nothing on the canvas
    expect(objects.get('device-1')?.description).toBeUndefined();
    expect(objects.get('device-2')?.device).toEqual({ source: 'can0.12' });
    // two of one item are told apart
    expect(objects.get('device-3')?.name).toBe('Battery Monitor');
    expect(objects.get('device-4')?.name).toBe('Battery Monitor 2');
    expect(
      unmatched.map((u) => {
        return [u.device, u.item];
      })
    ).toEqual([
      ['can0.60', 'n2k-gateway'],
      ['can0.70', 'weather-station'],
      ['can0.80', 'n2k-gateway']
    ]);
    expect(unmatched[0].reason).toMatch(/thruster has no NMEA 2000 port/);
    expect(unmatched[1].reason).toMatch(/no inside temperature/);
    expect(unmatched[2].reason).toMatch(/sent nothing/);
  });

  test('a bus with no devices still has its backbone', () => {
    const { scene } = startingLayout([]);
    expect(validateScene(scene).ok).toBe(true);
    expect(topologyWarnings(scene.objects, scene.connections ?? [])).toEqual(
      []
    );
    expect(byElement(scene.objects)).toEqual([
      'n2k-terminator-male',
      'n2k-tee',
      'n2k-power-injector',
      'n2k-terminator-female'
    ]);
  });
});
