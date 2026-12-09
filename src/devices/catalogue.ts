// Which catalogue item a device on the bus is, from the paths it sends: the
// mapping in docs/signal-k-simulator.md. Pure; no I/O.

import type { SignalKDevice } from 'src/signalk/types';

// Path patterns, most specific first, and the catalogue item each says the
// sender is. A path that matches none (the boat's state, tides, installation
// data) says nothing about the sender.
const RULES: [RegExp, string][] = [
  [/^environment\.depth\./, 'depth-transducer'],
  [
    /^navigation\.(speedOverGround|courseOverGround\w*|datetime|gnss\.)/,
    'gps-receiver'
  ],
  [
    /^navigation\.(headingTrue|headingMagnetic|magneticVariation|rateOfTurn)$/,
    'heading-sensor'
  ],
  [/^navigation\.attitude$/, 'attitude-sensor'],
  [/^steering\.rudderAngle$/, 'rudder-sensor'],
  [/^navigation\.(speedThroughWater\w*|leewayAngle|log|trip\.)/, 'speed-log'],
  [/^environment\.wind\./, 'wind-instrument'],
  [/^environment\.(outside\.|water\.temperature$)/, 'weather-station'],
  [/^propulsion\.[^.]+\.exhaustTemperature$/, 'exhaust-temperature-sensor'],
  [/^propulsion\.[^.]+\.fuel\./, 'fuel-flow-sensor'],
  [
    /^(propulsion\.generator[^.]*\.|electrical\.ac\.generator)/,
    'marine-generator'
  ],
  [/^propulsion\.[^.]*[Tt]hruster\./, 'thruster'],
  [/^propulsion\.[^.]+\./, 'engine-gateway'],
  [/^electrical\.batteries\./, 'battery-monitor'],
  [/^electrical\.(chargers|inverters)\./, 'inverter-charger'],
  [/^tanks\./, 'tank-sender'],
  [/^electrical\.switches\./, 'digital-switching-module'],
  [/^navigation\.anchor\.rodeCounterLength$/, 'chain-counter'],
  [/^steering\.autopilot\./, 'autopilot']
];

/** The item for one path, if the path says what its sender is. */
export const itemForPath = (path: string): string | undefined => {
  return RULES.find(([pattern]) => {
    return pattern.test(path);
  })?.[1];
};

// Items the catalogue has with no NMEA 2000 port: CAN devices that reach the
// bus through a gateway, so they cannot take a drop of their own.
const OFF_BUS = new Set(['thruster', 'inverter-charger']);

// The closest general items: a box on the bus, and a source inside the
// Signal K server itself (a plugin, say).
const BUS_GENERAL = 'n2k-gateway';
const SERVER_GENERAL = 'signalk-server';

export interface CatalogueMatch {
  /** The catalogue item to draw the device as. */
  item: string;
  /** false when no item matches and `item` is the closest general one */
  matched: boolean;
  /** Why it is not matched. */
  reason?: string;
  /** The items its paths point to, when there is more than one. */
  candidates?: string[];
}

const general = (device: Pick<SignalKDevice, 'type'>) => {
  return device.type === undefined || device.type === 'NMEA2000'
    ? BUS_GENERAL
    : SERVER_GENERAL;
};

/** The catalogue item a device is drawn as. */
export const catalogueItemFor = (
  device: Pick<SignalKDevice, 'type' | 'values'>
): CatalogueMatch => {
  const paths = Object.keys(device.values);
  const items = [
    ...new Set(
      paths.flatMap((path) => {
        const item = itemForPath(path);
        return item ? [item] : [];
      })
    )
  ];
  if (items.length === 1 && !OFF_BUS.has(items[0])) {
    return { item: items[0], matched: true };
  }
  if (items.length === 1) {
    return {
      item: BUS_GENERAL,
      matched: false,
      reason: `the catalogue's ${items[0]} has no NMEA 2000 port, so it is drawn as the gateway it reaches the bus through`,
      candidates: items
    };
  }
  if (items.length > 1) {
    return {
      item: general(device),
      matched: false,
      reason: `one source sends for ${items.length} kinds of device (${items.join(', ')})`,
      candidates: items
    };
  }
  if (
    paths.some((path) => {
      return path.startsWith('environment.inside.');
    })
  ) {
    return {
      item: 'weather-station',
      matched: false,
      reason:
        'the catalogue has no inside temperature or humidity sensor; the weather station is the closest'
    };
  }
  return {
    item: general(device),
    matched: false,
    reason: paths.length
      ? 'nothing it sends matches a catalogue item'
      : 'it has sent nothing to match on'
  };
};
