// The few values shown with a node while it is live, picked by the node's
// catalogue item: a depth transducer shows depth, a wind instrument wind speed
// and angle, an engine gateway engine speed. Pure; no I/O. The vessel's
// position is never shown, and the source never keeps it either.

import type { SignalKDevice } from 'src/signalk/types';
import { catalogueItemFor } from './catalogue';

/** One value shown with a node. */
export interface Reading {
  /** What it is: `Depth`, `Wind`, `Engine port`. */
  label: string;
  /** The value with its unit, for people: `4.2 m`, `7.5 kn`, `38° port`. */
  text: string;
  /** The Signal K path it is read from. */
  path: string;
}

/** At most this many values sit with a node. */
export const MAX_READINGS = 3;

const NEVER_SHOWN = /^navigation\.position(\.|$)/;

type Format = (value: unknown) => string | undefined;

const num = (value: unknown) => {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
};

const fixed = (digits: number, unit: string, scale = 1, offset = 0): Format => {
  return (value) => {
    const n = num(value);
    if (n === undefined) return undefined;
    return `${(n * scale + offset).toLocaleString('en', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    })} ${unit}`;
  };
};

const RAD = 180 / Math.PI;
const metres = fixed(1, 'm');
const knots = fixed(1, 'kn', 1.943844);
const celsius = fixed(1, '°C', 1, -273.15);
const volts = fixed(1, 'V');
const amps = fixed(1, 'A');
const percent = fixed(0, '%', 100);
const rpm = fixed(0, 'rpm', 60);
const hectopascals = fixed(0, 'hPa', 0.01);
const kilopascals = fixed(0, 'kPa', 0.001);
const litresPerHour = fixed(1, 'L/h', 3_600_000);
const degrees: Format = (value) => {
  const n = num(value);
  if (n === undefined) return undefined;
  return `${Math.round((((n * RAD) % 360) + 360) % 360)}°`;
};
// An angle off the bow, starboard positive: `38° stbd`, `12° port`.
const sideAngle: Format = (value) => {
  const n = num(value);
  if (n === undefined) return undefined;
  const deg = Math.round(n * RAD);
  if (deg === 0) return '0°';
  return `${Math.abs(deg)}° ${deg > 0 ? 'stbd' : 'port'}`;
};
const roll: Format = (value) => {
  return sideAngle((value as { roll?: unknown } | null)?.roll);
};
const text: Format = (value) => {
  return typeof value === 'string' && value ? value : undefined;
};

interface Spec {
  label: string;
  /**
   * Paths to read, the first that the device sends winning; `*` stands for
   * one path segment (an engine, a battery bank), and the segment it stands
   * for joins the label when there is more than one.
   */
  paths: string[];
  format: Format;
}

const spec = (label: string, paths: string[], format: Format): Spec => {
  return { label, paths, format };
};

/** Each catalogue item's values, most telling first. */
export const READINGS: Record<string, Spec[]> = {
  'depth-transducer': [
    spec(
      'Depth',
      [
        'environment.depth.belowTransducer',
        'environment.depth.belowKeel',
        'environment.depth.belowSurface'
      ],
      metres
    )
  ],
  'wind-instrument': [
    spec(
      'Wind',
      ['environment.wind.speedApparent', 'environment.wind.speedTrue'],
      knots
    ),
    spec(
      'Angle',
      ['environment.wind.angleApparent', 'environment.wind.angleTrueWater'],
      sideAngle
    )
  ],
  'gps-receiver': [
    spec('SOG', ['navigation.speedOverGround'], knots),
    spec('COG', ['navigation.courseOverGroundTrue'], degrees)
  ],
  'heading-sensor': [
    spec(
      'Heading',
      ['navigation.headingMagnetic', 'navigation.headingTrue'],
      degrees
    )
  ],
  'attitude-sensor': [spec('Roll', ['navigation.attitude'], roll)],
  'rudder-sensor': [spec('Rudder', ['steering.rudderAngle'], sideAngle)],
  'speed-log': [spec('STW', ['navigation.speedThroughWater'], knots)],
  'weather-station': [
    spec('Air', ['environment.outside.temperature'], celsius),
    spec('Pressure', ['environment.outside.pressure'], hectopascals),
    spec('Water', ['environment.water.temperature'], celsius)
  ],
  'exhaust-temperature-sensor': [
    spec('Exhaust', ['propulsion.*.exhaustTemperature'], celsius)
  ],
  'fuel-flow-sensor': [spec('Fuel', ['propulsion.*.fuel.rate'], litresPerHour)],
  'marine-generator': [
    spec('Generator', ['propulsion.generator*.revolutions'], rpm)
  ],
  'engine-gateway': [
    spec('Engine', ['propulsion.*.revolutions'], rpm),
    spec('Coolant', ['propulsion.*.coolantTemperature'], celsius),
    spec('Oil', ['propulsion.*.oilPressure'], kilopascals)
  ],
  'battery-monitor': [
    spec('Battery', ['electrical.batteries.*.voltage'], volts),
    spec('Current', ['electrical.batteries.*.current'], amps),
    spec('Charge', ['electrical.batteries.*.capacity.stateOfCharge'], percent)
  ],
  'inverter-charger': [
    spec('Charger', ['electrical.chargers.*.chargingMode'], text),
    spec('Voltage', ['electrical.chargers.*.voltage'], volts)
  ],
  'tank-sender': [spec('Level', ['tanks.*.*.currentLevel'], percent)],
  'chain-counter': [
    spec('Rode', ['navigation.anchor.rodeCounterLength'], metres)
  ],
  autopilot: [
    spec('Pilot', ['steering.autopilot.state'], text),
    spec(
      'Target',
      [
        'steering.autopilot.target.headingMagnetic',
        'steering.autopilot.target.headingTrue'
      ],
      degrees
    )
  ]
};

const matcher = (pattern: string) => {
  const parts = pattern.split('.').map((part) => {
    return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '([^.]+)');
  });
  return new RegExp(`^${parts.join('\\.')}$`);
};

const readSpec = (s: Spec, device: Pick<SignalKDevice, 'values'>) => {
  const paths = Object.keys(device.values)
    .filter((path) => {
      return !NEVER_SHOWN.test(path);
    })
    .sort();
  for (const pattern of s.paths) {
    const re = matcher(pattern);
    const found = paths.flatMap((path) => {
      const m = re.exec(path);
      return m ? [{ path, which: m.slice(1).join(' ') }] : [];
    });
    if (found.length === 0) continue;
    return found.flatMap(({ path, which }): Reading[] => {
      const shown = s.format(device.values[path].value);
      if (shown === undefined) return [];
      return [
        {
          label: found.length > 1 && which ? `${s.label} ${which}` : s.label,
          text: shown,
          path
        }
      ];
    });
  }
  return [];
};

/**
 * The values to show with a node drawn as `item`, from its device, at most
 * `MAX_READINGS`. An item with no values of its own (a gateway, a Signal K
 * server standing in for a source that sends for several kinds of device)
 * shows those of the items the device's paths point to.
 */
export const keyReadings = (
  item: string | undefined,
  device: Pick<SignalKDevice, 'values' | 'type'>
): Reading[] => {
  const items =
    item && READINGS[item]
      ? [item]
      : (catalogueItemFor(device).candidates ?? [
          catalogueItemFor(device).item
        ]);
  // Each item's values in its own order, then taken in turns, so a source
  // that sends for several kinds of device shows one of each first.
  const perItem = items.map((it) => {
    return (READINGS[it] ?? []).flatMap((s) => {
      return readSpec(s, device);
    });
  });
  const out: Reading[] = [];
  for (let turn = 0; out.length < MAX_READINGS; turn += 1) {
    const round = perItem.flatMap((readings) => {
      return readings[turn] ? [readings[turn]] : [];
    });
    if (round.length === 0) break;
    out.push(...round.slice(0, MAX_READINGS - out.length));
  }
  return out;
};
