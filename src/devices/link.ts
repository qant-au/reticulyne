// Linking a diagram's nodes to the devices on the bus. Pure; no I/O.

import type { DeviceLink } from 'src/core';
import type { SignalKDevice } from 'src/signalk/types';

type Linkable = Pick<SignalKDevice, 'id' | 'name' | 'sourceRefs'>;

/** What a link to this device saves: its NAME, else its source reference. */
export const linkTo = (device: Linkable): DeviceLink => {
  return device.name ? { name: device.name } : { source: device.id };
};

/** Whether a link names this device. */
export const linkMatches = (link: DeviceLink, device: Linkable): boolean => {
  if ('name' in link) return device.name === link.name;
  return device.id === link.source || device.sourceRefs.includes(link.source);
};

/** The device a link names, among those on the bus now. */
export const deviceFor = <D extends Linkable>(
  link: DeviceLink | undefined,
  devices: D[]
): D | undefined => {
  if (!link) return undefined;
  return devices.find((d) => {
    return linkMatches(link, d);
  });
};

/** How a link reads, for a list or a tooltip. */
export const linkLabel = (link: DeviceLink): string => {
  return 'name' in link ? `NAME ${link.name}` : link.source;
};

// The node props that carry a device's identity, by what they hold.
const NAME_KEYS = ['n2kname', 'canname', 'nmea2000name'];
const SERIAL_KEYS = ['serialnumber', 'serial'];
const SOURCE_KEYS = ['signalksource'];

type Props = Record<string, string | number | boolean> | undefined;

const propValues = (props: Props, keys: string[]) => {
  return Object.entries(props ?? {})
    .filter(([key]) => {
      return keys.includes(key.toLowerCase());
    })
    .map(([, value]) => {
      return String(value).trim();
    })
    .filter(Boolean);
};

/**
 * The device a node's props say it is: a NAME (`n2kName`, `canName` or
 * `nmea2000Name`), a serial number (`serialNumber` or `serial`) or a Signal K
 * source (`signalkSource`), matching exactly one device.
 */
export const deviceFromProps = <
  D extends Linkable & Pick<SignalKDevice, 'serialNumber'>
>(
  props: Props,
  devices: D[]
): D | undefined => {
  const only = (found: D[]) => {
    return found.length === 1 ? found[0] : undefined;
  };
  for (const name of propValues(props, NAME_KEYS)) {
    const found = only(
      devices.filter((d) => {
        return d.name === name.toLowerCase();
      })
    );
    if (found) return found;
  }
  for (const serial of propValues(props, SERIAL_KEYS)) {
    const found = only(
      devices.filter((d) => {
        return d.serialNumber === serial;
      })
    );
    if (found) return found;
  }
  for (const source of propValues(props, SOURCE_KEYS)) {
    const found = only(
      devices.filter((d) => {
        return linkMatches({ source }, d);
      })
    );
    if (found) return found;
  }
  return undefined;
};

export interface LinkedNode {
  id: string;
  name: string;
  device?: DeviceLink;
  props?: Props;
}

/**
 * The links to make automatically: each node with no link whose props name
 * exactly one device, which no other node links to, gets that device.
 * `skip` holds nodes the user unlinked, which are left alone.
 */
export const autoLinks = <
  D extends Linkable & Pick<SignalKDevice, 'serialNumber'>
>(
  nodes: LinkedNode[],
  devices: D[],
  skip: ReadonlySet<string> = new Set()
): { node: string; device: DeviceLink }[] => {
  const taken = new Set(
    nodes.flatMap((n) => {
      const d = deviceFor(n.device, devices);
      return d ? [d.id] : [];
    })
  );
  const links: { node: string; device: DeviceLink }[] = [];
  for (const node of nodes) {
    if (node.device || skip.has(node.id)) continue;
    const device = deviceFromProps(node.props, devices);
    if (!device || taken.has(device.id)) continue;
    taken.add(device.id);
    links.push({ node: node.id, device: linkTo(device) });
  }
  return links;
};

export interface BusReport<D> {
  /** Devices no node links to. */
  unlinked: D[];
  /** Linked nodes whose device is not on the bus, or has gone quiet. */
  unheard: { node: LinkedNode; device?: D }[];
}

/** The devices nobody has linked, and the linked nodes not heard from. */
export const busReport = <D extends Linkable & Pick<SignalKDevice, 'state'>>(
  nodes: LinkedNode[],
  devices: D[]
): BusReport<D> => {
  const linked = new Set<string>();
  const unheard: { node: LinkedNode; device?: D }[] = [];
  for (const node of nodes) {
    if (!node.device) continue;
    const device = deviceFor(node.device, devices);
    if (device) linked.add(device.id);
    if (!device || device.state === 'quiet') unheard.push({ node, device });
  }
  return {
    unlinked: devices.filter((d) => {
      return !linked.has(d.id);
    }),
    unheard
  };
};

/** A device's name for a list: its product (and maker), else its source. */
export const deviceTitle = (
  device: Pick<SignalKDevice, 'id' | 'product' | 'manufacturer'>
): string => {
  if (!device.product) return device.id;
  return device.manufacturer && !device.product.includes(device.manufacturer)
    ? `${device.manufacturer} ${device.product}`
    : device.product;
};

/** When a device was last heard, as a time of day, or 'never'. */
export const heardAt = (device: Pick<SignalKDevice, 'lastHeard'>): string => {
  return device.lastHeard === undefined
    ? 'never'
    : new Date(device.lastHeard).toLocaleTimeString();
};
