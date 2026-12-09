// A starting diagram for a boat with none yet, drawn from the devices a
// Signal K server knows about: each device as its catalogue item, on an NMEA
// 2000 backbone of tees with a drop each, a terminator at both ends and a
// power injector. The data says nothing about how the bus is cabled, so the
// diagram says it is a starting layout.

import {
  SCENE_FORMAT,
  SCENE_VERSION,
  type Connection,
  type Connector,
  type DiagramPlacement,
  type Scene,
  type SceneObject
} from 'src/core';
import { ITEMS } from 'src/catalogue/items';
import { itemToSceneObject } from 'src/catalogue/place';
import { BUILTIN_PACK } from 'src/icons/builtin';
import type { SignalKDevice } from 'src/signalk/types';
import { catalogueItemFor } from './catalogue';
import { linkTo } from './link';

export interface StartingDevice {
  /** The device's id in the source. */
  device: string;
  /** The scene object drawn for it. */
  object: string;
  /** The catalogue item it is drawn as. */
  item: string;
}

export interface UnmatchedDevice extends StartingDevice {
  /** Why no catalogue item matches it. */
  reason: string;
}

export interface StartingLayout {
  scene: Scene;
  devices: StartingDevice[];
  /** The devices drawn as the closest general item, with why. */
  unmatched: UnmatchedDevice[];
}

export const STARTING_LAYOUT_NOTE =
  'Starting layout: the devices found on the bus. How the bus is cabled is not known.';

const TEE_SPACING = 3;
const DROP_LENGTH = 3;

const item = (id: string) => {
  const found = ITEMS.find((i) => {
    return i.id === id;
  });
  if (!found) throw new Error(`no catalogue item ${id}`);
  return found;
};

const busPort = (object: SceneObject, role?: string) => {
  const port = object.ports?.find((p) => {
    return (
      p.kind === 'nmea-2000' &&
      (role ? p.props?.role === role : p.props?.role !== 'backbone')
    );
  });
  if (!port) throw new Error(`${object.id} has no NMEA 2000 port`);
  return port.id;
};

const deviceName = (
  device: SignalKDevice,
  itemName: string,
  matched: boolean
) => {
  if (device.product) {
    return device.manufacturer && !device.product.includes(device.manufacturer)
      ? `${device.manufacturer} ${device.product}`
      : device.product;
  }
  return matched ? itemName : `${itemName} (${device.id})`;
};

// What the server said about the device, as props: the inspector shows them
// as a table, and the identity ones are what linking reads (src/devices/link.ts).
const deviceProps = (device: SignalKDevice) => {
  const props: Record<string, string | number> = {
    signalkSource: device.sourceRefs.join(', ')
  };
  if (device.name) props.n2kName = device.name;
  if (device.address !== undefined) props.address = device.address;
  if (device.manufacturer) props.manufacturer = device.manufacturer;
  if (device.product) props.product = device.product;
  if (device.serialNumber) props.serialNumber = device.serialNumber;
  return props;
};

/** Draws a starting diagram from the devices found. */
export const startingLayout = (
  devices: SignalKDevice[],
  options: { id?: string; title?: string } = {}
): StartingLayout => {
  const objects: SceneObject[] = [];
  const connections: Connection[] = [];
  const placements: DiagramPlacement[] = [];
  const connectors: Connector[] = [];
  const drawn: StartingDevice[] = [];
  const unmatched: UnmatchedDevice[] = [];

  const place = (object: SceneObject, x: number, y: number) => {
    objects.push(object);
    placements.push({ object: object.id, tile: { x, y } });
  };
  const connect = (
    from: SceneObject,
    fromPort: string,
    to: SceneObject,
    toPort: string,
    name: string
  ) => {
    const id = `c${connections.length + 1}`;
    connections.push({
      id,
      from: from.id,
      fromPort,
      to: to.id,
      toPort,
      kind: 'nmea-2000',
      name
    });
    connectors.push({
      id: `k${connectors.length + 1}`,
      connection: id,
      anchors: [
        { id: `${id}-a`, ref: { object: from.id } },
        { id: `${id}-b`, ref: { object: to.id } }
      ]
    });
  };

  // What hangs off the backbone, in order: the devices, with the power
  // injector in the middle.
  const named = new Map<string, number>();
  const drops: { object: SceneObject; device?: SignalKDevice }[] = devices.map(
    (device, i) => {
      const match = catalogueItemFor(device);
      const catalogueItem = item(match.item);
      const object = itemToSceneObject(catalogueItem, `device-${i + 1}`);
      let name = deviceName(device, catalogueItem.name, match.matched);
      const seen = (named.get(name) ?? 0) + 1;
      named.set(name, seen);
      if (seen > 1) name = `${name} ${seen}`;
      object.name = name.slice(0, 100);
      object.props = { ...object.props, ...deviceProps(device) };
      if (match.reason) {
        object.description =
          `No catalogue item matches: ${match.reason}.`.slice(0, 1000);
      }
      object.device = linkTo(device);
      drawn.push({ device: device.id, object: object.id, item: match.item });
      if (!match.matched) {
        unmatched.push({
          device: device.id,
          object: object.id,
          item: match.item,
          reason: match.reason ?? ''
        });
      }
      return { object, device };
    }
  );
  const injector = itemToSceneObject(
    item('n2k-power-injector'),
    'power-injector'
  );
  drops.splice(Math.ceil(drops.length / 2), 0, { object: injector });

  // The backbone: a terminator, a tee per drop, a terminator.
  const start = itemToSceneObject(item('n2k-terminator-male'), 'terminator-1');
  const end = itemToSceneObject(item('n2k-terminator-female'), 'terminator-2');
  place(start, 0, 0);
  let previous = start;
  let previousPort = busPort(start, 'backbone');
  drops.forEach((drop, i) => {
    const x = (i + 1) * TEE_SPACING;
    const tee = itemToSceneObject(item('n2k-tee'), `tee-${i + 1}`);
    tee.name = `Tee ${i + 1}`;
    place(tee, x, 0);
    connect(previous, previousPort, tee, 'in', 'Backbone');
    place(drop.object, x, DROP_LENGTH);
    connect(tee, 'drop', drop.object, busPort(drop.object), 'Drop');
    previous = tee;
    previousPort = 'out';
  });
  place(end, (drops.length + 1) * TEE_SPACING, 0);
  connect(previous, previousPort, end, busPort(end, 'backbone'), 'Backbone');

  const iconIds = new Set(
    objects.flatMap((o) => {
      return o.icon ? [o.icon] : [];
    })
  );
  const title = options.title ?? 'Starting layout';
  return {
    scene: {
      format: SCENE_FORMAT,
      version: SCENE_VERSION,
      id: options.id ?? 'starting-layout',
      title,
      description: STARTING_LAYOUT_NOTE,
      objects,
      connections,
      icons: BUILTIN_PACK.icons.filter((icon) => {
        return iconIds.has(icon.id);
      }),
      views: [
        {
          id: 'bus',
          kind: 'iso',
          name: title,
          description: STARTING_LAYOUT_NOTE,
          placements,
          connectors,
          textBoxes: [
            {
              id: 'note',
              tile: { x: 0, y: -2 },
              content: STARTING_LAYOUT_NOTE.slice(0, 100),
              fontSize: 0.25
            }
          ]
        }
      ]
    },
    devices: drawn,
    unmatched
  };
};
