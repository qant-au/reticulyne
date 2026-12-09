// The Signal K example's player: the recorded simulator run played back as a
// server, looping, under the Signal K source.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createSignalKSource, type SignalKSource } from 'src/signalk';
import { parseRun, playRun, type RunPlayer } from '../SignalK/recordedRun';
import { boatScene } from '../SignalK/boat';
import { validateScene } from 'src/core';
import { topologyWarnings } from 'src/catalogue';

const run = parseRun(
  gunzipSync(
    readFileSync(
      join(
        __dirname,
        '../../signalk/__tests__/fixtures/simulator-faults.jsonl.gz'
      )
    )
  ).toString('utf8')
);
jest.setTimeout(60000);

let player: RunPlayer;
let source: SignalKSource;
const begin = (fromMs = 0) => {
  player = playRun(run, fromMs);
  source = createSignalKSource({
    url: 'http://recorded-run.invalid',
    fetch: player.fetch,
    WebSocket: player.WebSocket
  });
  source.start();
};
const at = async (seconds: number) => {
  const target = seconds * 1000;
  const now = player.loops() * run.length + player.position();
  await jest.advanceTimersByTimeAsync(target - now);
};
const state = (id: string) => {
  return source.device(id)?.state;
};

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse('2027-01-01T00:00:00Z') });
});
afterEach(() => {
  source?.stop();
  jest.useRealTimers();
});

test('reads the recording', () => {
  expect(run.length).toBeGreaterThanOrEqual(170000);
  expect(run.messages.length).toBeGreaterThan(1000);
  expect(run.sources.length).toBeGreaterThan(0);
});

test('plays it as a server, now, and the sounder goes quiet and comes back', async () => {
  begin();
  await at(10);
  expect(source.connection).toBe('connected');
  expect(state('simulator.sounder')).toBeDefined();
  expect(state('simulator')).toBe('live');
  // stamped now, not when it was recorded
  const heard = source.device('simulator')!.lastHeard!;
  expect(Math.abs(heard - Date.now())).toBeLessThan(2000);

  await at(40);
  expect(state('simulator.sounder')).toBe('quiet');
  await at(57);
  expect(state('simulator.sounder')).toBe('back');
  await at(85);
  expect(state('simulator')).toBe('faulting');
});

test('loops with its clock running on, so nothing reads as quiet at the seam', async () => {
  begin(160000);
  await at(168);
  expect(state('simulator')).toBe('live');
  for (const t of [172, 176, 182, 190]) {
    await at(t);
    expect(player.loops()).toBe(1);
    expect(state('simulator')).toBe('live');
    expect(state('simulator.sounder')).not.toBe('quiet');
  }
  const heard = source.device('simulator')!.lastHeard!;
  expect(Math.abs(heard - Date.now())).toBeLessThan(2000);
});

test('a jump into the run starts from there', async () => {
  begin(22000);
  await at(36);
  expect(state('simulator.sounder')).toBe('quiet');
});

test('the boat is a valid scene, wired as a bus, linked to the two sources', () => {
  const scene = boatScene();
  expect(validateScene(scene).ok).toBe(true);
  expect(topologyWarnings(scene.objects, scene.connections ?? [])).toEqual([]);
  const links = scene.objects.flatMap((o) => {
    return o.device ? [[o.element, o.device]] : [];
  });
  expect(links).toEqual([
    ['depth-transducer', { source: 'simulator.sounder' }],
    ['wind-instrument', { source: 'simulator' }],
    ['engine-gateway', { source: 'simulator' }],
    ['battery-monitor', { source: 'simulator' }],
    ['weather-station', { source: 'simulator' }]
  ]);
});
