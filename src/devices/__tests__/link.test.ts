import type { SignalKDevice } from 'src/signalk/types';
import {
  autoLinks,
  busReport,
  deviceFor,
  linkTo,
  type LinkedNode
} from '../link';

const device = (
  id: string,
  identity: Partial<SignalKDevice> = {}
): SignalKDevice => {
  return {
    id,
    label: id.split('.')[0],
    sourceRefs: [id],
    state: 'live',
    faults: [],
    quietAfterMs: 10000,
    notifications: {},
    values: {},
    ...identity
  };
};

const gps = device('can0.43', {
  name: 'c0788c00e7e04312',
  serialNumber: '7J1234567',
  sourceRefs: ['can0.43', 'can0.51']
});
const wind = device('can0.12', { serialNumber: 'W-1' });
const sounder = device('simulator.sounder', { state: 'quiet' });
const bus = [gps, wind, sounder];

test('a link is saved by NAME where there is one, else by source', () => {
  expect(linkTo(gps)).toEqual({ name: 'c0788c00e7e04312' });
  expect(linkTo(sounder)).toEqual({ source: 'simulator.sounder' });
});

test('a link finds its device by NAME, or by any of its source references', () => {
  expect(deviceFor({ name: 'c0788c00e7e04312' }, bus)).toBe(gps);
  expect(deviceFor({ source: 'can0.51' }, bus)).toBe(gps);
  expect(deviceFor({ source: 'can0.99' }, bus)).toBeUndefined();
});

describe('linking automatically', () => {
  const node = (id: string, props?: LinkedNode['props'], linked?: boolean) => {
    return {
      id,
      name: id,
      props,
      ...(linked ? { device: { source: 'can0.12' } } : {})
    };
  };

  test('a node whose props carry a device identity is linked to it', () => {
    expect(
      autoLinks(
        [
          node('a', { canName: 'C0788C00E7E04312' }),
          node('b', { serialNumber: 'W-1' }),
          node('c', { signalkSource: 'simulator.sounder' }),
          node('d', { ip: '10.0.0.1' })
        ],
        bus
      )
    ).toEqual([
      { node: 'a', device: { name: 'c0788c00e7e04312' } },
      { node: 'b', device: { source: 'can0.12' } },
      { node: 'c', device: { source: 'simulator.sounder' } }
    ]);
  });

  test('a linked node, a node the user unlinked, and a device already linked are left', () => {
    expect(
      autoLinks(
        [
          node('linked', { serial: 'W-1' }, true),
          node('again', { serial: 'W-1' }),
          node('unlinked', { n2kName: 'c0788c00e7e04312' })
        ],
        bus,
        new Set(['unlinked'])
      )
    ).toEqual([]);
  });

  test('an identity two devices share links neither', () => {
    const twin = device('can0.13', { serialNumber: 'W-1' });
    expect(autoLinks([node('b', { serial: 'W-1' })], [wind, twin])).toEqual([]);
  });
});

test('the report lists devices nobody linked and linked nodes not heard', () => {
  const nodes: LinkedNode[] = [
    { id: 'n1', name: 'GPS', device: { name: 'c0788c00e7e04312' } },
    { id: 'n2', name: 'Depth', device: { source: 'simulator.sounder' } },
    { id: 'n3', name: 'Radar', device: { source: 'can0.99' } },
    { id: 'n4', name: 'Chart table' }
  ];
  const report = busReport(nodes, bus);
  expect(
    report.unlinked.map((d) => {
      return d.id;
    })
  ).toEqual(['can0.12']);
  expect(
    report.unheard.map((u) => {
      return [u.node.id, u.device?.id];
    })
  ).toEqual([
    ['n2', 'simulator.sounder'],
    ['n3', undefined]
  ]);
});
