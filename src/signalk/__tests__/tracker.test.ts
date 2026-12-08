// Device identity, in the shapes a stock Signal K Server gives NMEA 2000
// devices: the sources tree keeps each device under its address with what
// its address claim (PGN 60928) and product information (PGN 126996) said,
// and each delta's source carries the address and, once claimed, the NAME.

import { DeviceTracker, type DeltaUpdate } from '../tracker';

const NAME = 'c0788c00e7e04312';
const OTHER = 'c0788c00e7e09999';
const T0 = Date.parse('2026-12-09T00:00:00Z');

const tree = (address: string, name: string, extra = {}) => {
  return {
    defaults: {},
    can0: {
      label: 'can0',
      type: 'NMEA2000',
      [address]: {
        n2k: {
          src: address,
          canName: name,
          uniqueNumber: 1234567,
          manufacturerCode: 'Garmin',
          deviceInstance: 0,
          deviceFunction: 'Ownship Attitude',
          deviceClass: 'Navigation',
          productCode: 1460,
          modelId: 'GPS 24xd',
          softwareVersionCode: '3.70',
          modelSerialCode: '7J1234567',
          pgns: { '129025': new Date(T0).toISOString() },
          ...extra
        }
      }
    }
  };
};

const update = (
  address: string,
  at: number,
  name?: string,
  values: { path: string; value: unknown }[] = [
    { path: 'navigation.speedOverGround', value: 3.1 }
  ]
): DeltaUpdate => {
  return {
    $source: `can0.${address}`,
    source: {
      label: 'can0',
      type: 'NMEA2000',
      src: address,
      ...(name ? { canName: name } : {})
    },
    timestamp: new Date(at).toISOString(),
    values
  };
};

const tracker = () => {
  return new DeviceTracker({ quietAfterIntervals: 10, quietMinMs: 10000 });
};

test('an NMEA 2000 device carries its NAME, address, manufacturer and product', () => {
  const t = tracker();
  t.ingestSources(tree('43', NAME));
  t.ingestDelta({ updates: [update('43', T0, NAME)] }, T0);
  t.evaluate(T0);
  expect(t.list()).toEqual([
    expect.objectContaining({
      id: 'can0.43',
      label: 'can0',
      type: 'NMEA2000',
      address: 43,
      name: NAME,
      manufacturer: 'Garmin',
      product: 'GPS 24xd',
      productCode: 1460,
      serialNumber: '7J1234567',
      softwareVersion: '3.70',
      deviceInstance: 0,
      deviceFunction: 'Ownship Attitude',
      deviceClass: 'Navigation',
      state: 'live'
    })
  ]);
});

test('a device keeps its identity when its address changes', () => {
  const t = tracker();
  t.ingestSources(tree('43', NAME));
  t.ingestDelta({ updates: [update('43', T0, NAME)] }, T0);
  // it claims address 51: the tree lists it there, and its data comes from there
  t.ingestSources(tree('51', NAME));
  t.ingestDelta({ updates: [update('51', T0 + 1000, NAME)] }, T0 + 1000);
  t.evaluate(T0 + 1000);
  const devices = t.list();
  expect(devices).toHaveLength(1);
  expect(devices[0]).toMatchObject({
    id: 'can0.43',
    address: 51,
    name: NAME,
    manufacturer: 'Garmin',
    sourceRefs: ['can0.43', 'can0.51'],
    state: 'live'
  });
});

test('an address taken by another device makes a new device', () => {
  const t = tracker();
  t.ingestSources(tree('43', NAME));
  t.ingestDelta({ updates: [update('43', T0, NAME)] }, T0);
  t.ingestDelta({ updates: [update('51', T0 + 1000, NAME)] }, T0 + 1000);
  // a second device claims 43
  t.ingestDelta({ updates: [update('43', T0 + 2000, OTHER)] }, T0 + 2000);
  const devices = t.list();
  expect(
    devices.map((d) => {
      return [d.id, d.name, d.address];
    })
  ).toEqual([
    ['can0.43', NAME, 51],
    ['can0.43#2', OTHER, 43]
  ]);
});

test('a device seen by address before its NAME is folded into the named one', () => {
  const t = tracker();
  t.ingestDelta({ updates: [update('43', T0, NAME)] }, T0);
  // it moves to 60 and is heard there before its address claim is seen again
  t.ingestDelta(
    {
      updates: [
        update('60', T0 + 1000, undefined, [
          { path: 'navigation.courseOverGroundTrue', value: 1.2 }
        ])
      ]
    },
    T0 + 1000
  );
  expect(t.list()).toHaveLength(2);
  t.ingestSources(tree('60', NAME));
  const devices = t.list();
  expect(devices).toHaveLength(1);
  expect(devices[0]).toMatchObject({ id: 'can0.43', address: 60 });
  expect(Object.keys(devices[0].values).sort()).toEqual([
    'navigation.courseOverGroundTrue',
    'navigation.speedOverGround'
  ]);
});

test('a source named by its NAME (useCanName) is the same device', () => {
  const t = tracker();
  t.ingestSources(tree('43', NAME));
  t.ingestDelta(
    {
      updates: [
        {
          $source: `can0.${NAME}`,
          source: { label: 'can0', type: 'NMEA2000', src: '43', canName: NAME },
          timestamp: new Date(T0).toISOString(),
          values: [{ path: 'navigation.speedOverGround', value: 3.1 }]
        }
      ]
    },
    T0
  );
  expect(t.list()).toHaveLength(1);
  expect(t.list()[0].sourceRefs).toEqual(['can0.43', `can0.${NAME}`]);
});

test('a source with no NMEA 2000 identity is known by its label', () => {
  const t = tracker();
  t.ingestDelta(
    {
      updates: [
        {
          $source: 'my-plugin',
          source: { label: 'my-plugin', type: 'plugin' },
          timestamp: new Date(T0).toISOString(),
          values: [{ path: 'tanks.fuel.0.currentLevel', value: 0.5 }]
        },
        {
          // the server's own sources carry no source object, and are not devices
          $source: 'course-provider',
          timestamp: new Date(T0).toISOString(),
          values: [{ path: 'navigation.course.calcValues.distance', value: 9 }]
        }
      ]
    },
    T0
  );
  expect(
    t.list().map((d) => {
      return [d.id, d.label, d.name];
    })
  ).toEqual([['my-plugin', 'my-plugin', undefined]]);
});

test('the vessel position counts as heard but is never kept', () => {
  const t = tracker();
  t.ingestDelta(
    {
      updates: [
        update('43', T0, NAME, [
          {
            path: 'navigation.position',
            value: { latitude: 25.7, longitude: -80.1 }
          },
          { path: 'navigation.speedOverGround', value: 3.1 }
        ])
      ]
    },
    T0
  );
  t.evaluate(T0);
  const [gps] = t.list();
  expect(gps.state).toBe('live');
  expect(Object.keys(gps.values)).toEqual(['navigation.speedOverGround']);
});

test('a device in the sources tree but never heard is quiet', () => {
  const t = tracker();
  t.ingestSources(tree('43', NAME));
  t.evaluate(T0 + 60000);
  expect(t.list()[0]).toMatchObject({ state: 'quiet', lastHeard: T0 });
});

test('a value set long ago is not stale; the same old timestamp again is', () => {
  const t = tracker();
  const old = T0 - 3600000;
  const send = (at: number) => {
    t.ingestDelta(
      {
        updates: [
          update('43', T0 + at, NAME),
          update('43', old, NAME, [{ path: 'design.airHeight', value: 12 }])
        ]
      },
      T0 + at
    );
  };
  send(0);
  t.evaluate(T0);
  expect(t.list()[0]).toMatchObject({ state: 'live', faults: [] });
  send(1000);
  t.evaluate(T0 + 1000);
  expect(t.list()[0]).toMatchObject({
    state: 'faulting',
    faults: [
      {
        kind: 'stale',
        path: 'design.airHeight',
        timestamp: new Date(old).toISOString()
      }
    ]
  });
});
