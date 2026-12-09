// What the diagram shows of a linked device while it is live: its state on
// the node (and, quiet or back, on its drop to the backbone), a few values,
// and a pulse along the drop when it sends. Pure; the editor draws these in
// its indicator slots and pulse overlay, so none of it is saved, undone or
// exported.

import type { SignalKDevice, SignalKDeviceState } from 'src/signalk/types';

/** A linked node's state: its device's, or `unheard` when it is not on the bus. */
export type LiveState = SignalKDeviceState | 'unheard';

export interface LiveLook {
  /** The word shown, so the state reads without colour. */
  label: string;
  /** A shape that differs for each state, for the same reason. */
  symbol: string;
  /** The theme palette the badge is tinted from. */
  tone: 'success' | 'info' | 'warning' | 'error' | 'grey';
}

export const LIVE_LOOK: Record<LiveState, LiveLook> = {
  live: { label: 'Live', symbol: '●', tone: 'success' },
  back: { label: 'Back', symbol: '↻', tone: 'info' },
  quiet: { label: 'Quiet', symbol: '○', tone: 'warning' },
  faulting: { label: 'Faulting', symbol: '▲', tone: 'error' },
  unheard: { label: 'Not heard', symbol: '?', tone: 'grey' }
};

export const liveState = (device: SignalKDevice | undefined): LiveState => {
  return device ? device.state : 'unheard';
};

/** The states a drop to the backbone shows; it says nothing otherwise. */
export const DROP_STATES: ReadonlySet<LiveState> = new Set(['quiet', 'back']);

interface ItemRef {
  links?: { source: string; ref?: string }[];
  icon?: string;
}

/**
 * The catalogue item a node is drawn as: the one it was placed from (its
 * `reticulyne` link), else the one its icon is drawn from.
 */
export const nodeCatalogueItem = (item: ItemRef): string | undefined => {
  const link = item.links?.find((l) => {
    return l.source === 'reticulyne' && l.ref;
  });
  if (link) return link.ref;
  return item.icon?.startsWith('reticulyne-')
    ? item.icon.slice('reticulyne-'.length)
    : undefined;
};

interface ConnectorRef {
  id: string;
  connection?: string;
  anchors: { ref: { item?: string } }[];
}

interface ConnectionRef {
  id: string;
  kind?: string;
}

/**
 * A node's drop to the backbone, as drawn: the connectors on the view with an
 * end on the node, and of those, the NMEA 2000 ones where the diagram says
 * what each one carries.
 */
export const dropConnectors = (
  nodeId: string,
  connectors: ConnectorRef[],
  connections: ConnectionRef[] = []
): ConnectorRef[] => {
  const onNode = connectors.filter((c) => {
    return c.anchors.some((a) => {
      return a.ref.item === nodeId;
    });
  });
  const kinds = new Map(
    connections.map((c) => {
      return [c.id, c.kind];
    })
  );
  const bus = onNode.filter((c) => {
    return (
      c.connection !== undefined && kinds.get(c.connection) === 'nmea-2000'
    );
  });
  return bus.length > 0 ? bus : onNode;
};

/**
 * Whether a pulse from the node runs end to start: a connector is drawn from
 * its first end to its last, so one ending on the node runs backwards.
 */
export const pulseReversed = (connector: ConnectorRef, nodeId: string) => {
  const last = connector.anchors[connector.anchors.length - 1];
  return last?.ref.item === nodeId;
};

/** At most one pulse per drop in this long, however often the device sends. */
export const PULSE_GAP_MS = 2000;
/** How long a pulse takes to run along its drop. */
export const PULSE_MS = 900;

/**
 * Decides which drops pulse: a device heard since its drop last pulsed, and
 * not sooner than `gapMs` after that pulse. So a device sending ten times a
 * second pulses every two seconds (activity, not noise), and one that sends
 * every five seconds pulses each time it does.
 */
export const createPulseLimiter = (gapMs = PULSE_GAP_MS) => {
  const last = new Map<string, { at: number; heard: number }>();
  return {
    /** `heard`: when the drop's device was last heard. */
    due(key: string, heard: number | undefined, now: number): boolean {
      if (heard === undefined) return false;
      const prev = last.get(key);
      if (prev && (heard <= prev.heard || now - prev.at < gapMs)) {
        return false;
      }
      last.set(key, { at: now, heard });
      return true;
    },
    forget(key: string) {
      last.delete(key);
    }
  };
};
