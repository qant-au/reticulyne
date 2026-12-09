// The Signal K example's boat: the simulator's instruments on an NMEA 2000
// backbone, drawn as the starting layout draws a bus, with one node for each
// kind of instrument. The simulator sends for all of them under one source,
// `simulator` (the sounder alone has its own, `simulator.sounder`), so each
// node is linked to one of those two, and shows the values its catalogue
// item is about.

import type { Scene } from 'src/core';
import { startingLayout } from 'src/devices/starting';
import type { SignalKDevice } from 'src/signalk/types';

const instrument = (id: string, path: string): SignalKDevice => {
  return {
    id,
    label: 'simulator',
    sourceRefs: [id],
    state: 'live',
    faults: [],
    quietAfterMs: 10000,
    values: { [path]: { value: 0, timestamp: '', receivedAt: 0 } },
    notifications: {}
  };
};

// Each instrument, by the source the simulator sends it under.
const INSTRUMENTS: [SignalKDevice, string][] = [
  [
    instrument('simulator.sounder', 'environment.depth.belowTransducer'),
    'simulator.sounder'
  ],
  [instrument('wind', 'environment.wind.speedApparent'), 'simulator'],
  [instrument('engine', 'propulsion.port.revolutions'), 'simulator'],
  [instrument('battery', 'electrical.batteries.start.voltage'), 'simulator'],
  [instrument('weather', 'environment.outside.temperature'), 'simulator']
];

export const boatScene = (): Scene => {
  const { scene } = startingLayout(
    INSTRUMENTS.map(([device]) => {
      return device;
    }),
    { id: 'signalk-example', title: 'Coquina, NMEA 2000' }
  );
  const sourceOf = new Map(
    INSTRUMENTS.map(([device, source]) => {
      return [device.id, source];
    })
  );
  return {
    ...scene,
    objects: scene.objects.map((object) => {
      const link = object.device;
      if (!link || !('source' in link)) return object;
      const source = sourceOf.get(link.source) ?? link.source;
      return {
        ...object,
        device: { source },
        props: { ...object.props, signalkSource: source }
      };
    })
  };
};
