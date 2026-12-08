// Keeps the devices on the bus from Signal K deltas and the sources tree, and
// works out each one's state. No I/O and no clock of its own: the caller
// passes the stream's time in, so it can be driven by a recording.

import type {
  SignalKDevice,
  SignalKDeviceFault,
  SignalKDeviceState,
  SignalKIdentity,
  SignalKNotification,
  SignalKValue
} from './types';

export interface TrackerOptions {
  /** A device is quiet after this many of its intervals without news. */
  quietAfterIntervals: number;
  /** ...and never sooner than this. */
  quietMinMs: number;
}

/** One update of a Signal K delta, as the server sends it. */
export interface DeltaUpdate {
  $source?: string;
  source?: {
    label?: string;
    type?: string;
    src?: string;
    canName?: string;
    deviceInstance?: number;
  };
  timestamp?: string;
  values?: { path: string; value: unknown }[];
}

export interface Delta {
  context?: string;
  updates?: DeltaUpdate[];
}

/** The vessel's position is never kept (only counted as the device heard). */
const UNKEPT_PATHS = new Set(['navigation.position']);
const NOTIFICATIONS = 'notifications.';
const CAN_NAME = /^[0-9a-f]{16}$/i;
const QUIET_STATES = new Set(['normal', 'nominal']);
const GAPS_KEPT = 20;

interface StoredValue extends SignalKValue {
  /** When this path last arrived again with the same old timestamp. */
  staleAt?: number;
}

interface Tracked {
  id: string;
  refs: Set<string>;
  identity: SignalKIdentity;
  values: Map<string, StoredValue>;
  notifications: Map<string, SignalKNotification>;
  lastHeard?: number;
  lastTimestamp?: number;
  gaps: number[];
  backSince?: number;
  /** When a stale update (and no fresh one) last arrived from it. */
  staleAt?: number;
  state: SignalKDeviceState;
  /** false until evaluate() has given it a state */
  evaluated: boolean;
  faults: SignalKDeviceFault[];
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => {
    return a - b;
  });
  return sorted[Math.floor(sorted.length / 2)];
};

const asAddress = (value: unknown): number | undefined => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 253 ? n : undefined;
};

const asCanName = (value: unknown): string | undefined => {
  return typeof value === 'string' && CAN_NAME.test(value)
    ? value.toLowerCase()
    : undefined;
};

const asText = (value: unknown): string | undefined => {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text ? text : undefined;
};

/** Splits a `$source` into its label and the part after it. */
const splitRef = (
  ref: string,
  label?: string
): { label: string; sub?: string } => {
  if (label && ref.startsWith(`${label}.`)) {
    return { label, sub: ref.slice(label.length + 1) };
  }
  if (label && ref === label) return { label };
  const dot = ref.indexOf('.');
  return dot < 0
    ? { label: ref }
    : { label: ref.slice(0, dot), sub: ref.slice(dot + 1) };
};

/** The identity fields an NMEA 2000 entry of the sources tree carries. */
const identityFromN2k = (n2k: Record<string, unknown>) => {
  const identity: Partial<SignalKIdentity> = {
    name: asCanName(n2k.canName),
    address: asAddress(n2k.src),
    manufacturer: asText(n2k.manufacturerCode),
    product: asText(n2k.modelId),
    productCode:
      typeof n2k.productCode === 'number' ? n2k.productCode : undefined,
    serialNumber: asText(n2k.modelSerialCode),
    softwareVersion: asText(n2k.softwareVersionCode),
    deviceInstance:
      typeof n2k.deviceInstance === 'number' ? n2k.deviceInstance : undefined,
    deviceFunction:
      typeof n2k.deviceFunction === 'string' ||
      typeof n2k.deviceFunction === 'number'
        ? n2k.deviceFunction
        : undefined,
    deviceClass:
      typeof n2k.deviceClass === 'string' || typeof n2k.deviceClass === 'number'
        ? n2k.deviceClass
        : undefined
  };
  return identity;
};

/** The newest timestamp anywhere in a sources-tree entry. */
const newestIn = (node: unknown): number | undefined => {
  let newest: number | undefined;
  const visit = (value: unknown, key?: string) => {
    if (typeof value === 'string' && key !== undefined) {
      if (key === 'timestamp' || /^\d+$|^undefined$/.test(key)) {
        const ms = Date.parse(value);
        if (!Number.isNaN(ms) && (newest === undefined || ms > newest)) {
          newest = ms;
        }
      }
      return;
    }
    if (!value || typeof value !== 'object') return;
    for (const [k, v] of Object.entries(value)) {
      if (k === 'unknownPGNs') continue;
      visit(v, k);
    }
  };
  visit(node);
  return newest;
};

export class DeviceTracker {
  private readonly options: TrackerOptions;
  private readonly devices = new Map<string, Tracked>();
  /** `$source` to device id */
  private readonly byRef = new Map<string, string>();
  /** NMEA 2000 NAME to device id */
  private readonly byName = new Map<string, string>();
  /** path to the id of the device that last sent it */
  private readonly owners = new Map<string, string>();
  /** labels the sources tree gives a type, so their sources are devices */
  private readonly typedLabels = new Map<string, string>();

  constructor(options: TrackerOptions) {
    this.options = options;
  }

  quietAfterMs(device: Tracked): number {
    const interval = device.gaps.length ? median(device.gaps) : 0;
    return Math.max(
      this.options.quietMinMs,
      this.options.quietAfterIntervals * interval
    );
  }

  /** Takes in one delta that arrived at `receivedAt` on the stream's clock. */
  ingestDelta(delta: Delta, receivedAt: number): boolean {
    let changed = false;
    for (const update of delta.updates ?? []) {
      if (!update.values?.length) continue;
      const device = this.deviceFor(update);
      if (!device) continue;
      changed = true;
      const parsed = update.timestamp ? Date.parse(update.timestamp) : NaN;
      const ts = Number.isNaN(parsed) ? receivedAt : parsed;
      const timestamp = update.timestamp ?? new Date(ts).toISOString();
      const fresh = receivedAt - ts <= this.quietAfterMs(device);
      let stale = false;
      for (const { path, value } of update.values) {
        if (path.startsWith(NOTIFICATIONS)) {
          this.notify(
            device,
            path.slice(NOTIFICATIONS.length),
            value,
            timestamp
          );
          continue;
        }
        if (UNKEPT_PATHS.has(path)) continue;
        this.claim(path, device);
        const stored: StoredValue = { value, timestamp, receivedAt };
        // Old once is a value set long ago (the server sends some on
        // subscribe); old again, with the same timestamp, is a stale sensor.
        if (!fresh && device.values.get(path)?.timestamp === timestamp) {
          stored.staleAt = receivedAt;
          stale = true;
        }
        device.values.set(path, stored);
      }
      if (fresh) {
        this.heard(device.id, ts, receivedAt);
      } else if (stale) {
        device.staleAt = receivedAt;
      }
    }
    return changed;
  }

  /**
   * Takes in the self vessel's notifications as the REST API gives them
   * (`/signalk/v1/api/vessels/self/notifications`): those raised or cleared
   * while the stream was down, or before it opened.
   */
  ingestNotifications(tree: unknown): boolean {
    let changed = false;
    const visit = (node: unknown, path: string[]) => {
      if (!node || typeof node !== 'object') return;
      const leaf = node as Record<string, unknown>;
      const value = leaf.value as Record<string, unknown> | null | undefined;
      if (value && typeof value === 'object' && 'state' in value) {
        const ref = asText(leaf.$source);
        const sender = ref ? this.find(ref) : undefined;
        const timestamp = asText(leaf.timestamp) ?? new Date(0).toISOString();
        changed =
          this.notify(sender, path.join('.'), value, timestamp) || changed;
        return;
      }
      for (const [key, child] of Object.entries(leaf)) {
        if (key !== 'meta') visit(child, [...path, key]);
      }
    };
    visit(tree, []);
    return changed;
  }

  /** Takes in the sources tree (`/signalk/v1/api/sources`). */
  ingestSources(tree: unknown): boolean {
    if (!tree || typeof tree !== 'object') return false;
    let changed = false;
    for (const [label, node] of Object.entries(tree)) {
      if (!node || typeof node !== 'object') continue;
      const labelNode = node as Record<string, unknown>;
      const type = asText(labelNode.type);
      if (!type) continue;
      this.typedLabels.set(label, type);
      for (const [sub, entry] of Object.entries(labelNode)) {
        if (sub === 'label' || sub === 'type') continue;
        if (!entry || typeof entry !== 'object') continue;
        const n2k = ((entry as Record<string, unknown>).n2k ?? {}) as Record<
          string,
          unknown
        >;
        const identity = identityFromN2k(n2k);
        const ref = `${label}.${sub}`;
        const device = this.resolve(
          ref,
          label,
          type,
          identity.name ?? asCanName(sub),
          identity.address ?? asAddress(sub)
        );
        changed = this.assign(device.id, identity) || changed;
        if (device.lastHeard === undefined) {
          const newest = newestIn(entry);
          if (newest !== undefined) {
            device.lastHeard = newest;
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  /**
   * After a reconnection: devices that were not quiet get a fresh quiet
   * window from `now`, since the time the stream was down says nothing
   * about them.
   */
  grace(now: number): void {
    for (const device of this.devices.values()) {
      if (device.state !== 'quiet' && device.lastHeard !== undefined) {
        device.lastHeard = Math.max(device.lastHeard, now);
      }
    }
  }

  /** Works out every device's state at `now`; true when any changed. */
  evaluate(now: number): boolean {
    let changed = false;
    for (const device of this.devices.values()) {
      const quietAfter = this.quietAfterMs(device);
      const faults: SignalKDeviceFault[] = [];
      for (const [path, n] of device.notifications) {
        if (!QUIET_STATES.has(n.state)) {
          faults.push({
            kind: 'notification',
            path,
            state: n.state,
            message: n.message
          });
        }
      }
      for (const [path, v] of device.values) {
        if (v.staleAt !== undefined && now - v.staleAt <= quietAfter) {
          faults.push({ kind: 'stale', path, timestamp: v.timestamp });
        }
      }
      const heard =
        device.lastHeard !== undefined && now - device.lastHeard <= quietAfter;
      let state: SignalKDeviceState;
      if (!heard) {
        const staleOnly =
          device.staleAt !== undefined && now - device.staleAt <= quietAfter;
        state = staleOnly ? 'faulting' : 'quiet';
      } else if (faults.length) {
        state = 'faulting';
      } else if (
        device.backSince !== undefined &&
        now - device.backSince <= quietAfter
      ) {
        state = 'back';
      } else {
        state = 'live';
      }
      if (state === 'quiet') device.backSince = undefined;
      if (
        !device.evaluated ||
        state !== device.state ||
        JSON.stringify(faults) !== JSON.stringify(device.faults)
      ) {
        device.state = state;
        device.evaluated = true;
        device.faults = faults;
        changed = true;
      }
    }
    return changed;
  }

  list(): SignalKDevice[] {
    return [...this.devices.values()].map((d) => {
      return this.snapshot(d);
    });
  }

  get(id: string): SignalKDevice | undefined {
    const device = this.devices.get(id);
    return device ? this.snapshot(device) : undefined;
  }

  private snapshot(d: Tracked): SignalKDevice {
    const values: Record<string, SignalKValue> = {};
    for (const [path, v] of d.values) {
      values[path] = {
        value: v.value,
        timestamp: v.timestamp,
        receivedAt: v.receivedAt
      };
    }
    const notifications: Record<string, SignalKNotification> = {};
    for (const [path, n] of d.notifications) notifications[path] = { ...n };
    return {
      ...d.identity,
      id: d.id,
      sourceRefs: [...d.refs],
      state: d.state,
      faults: d.faults.map((f) => {
        return { ...f };
      }),
      lastHeard: d.lastHeard,
      intervalMs: d.gaps.length ? median(d.gaps) : undefined,
      quietAfterMs: this.quietAfterMs(d),
      values,
      notifications
    };
  }

  /** The device an update comes from, or none for the server's own sources. */
  private deviceFor(update: DeltaUpdate): Tracked | undefined {
    const source = update.source;
    const ref =
      update.$source ??
      (source?.label
        ? source.src
          ? `${source.label}.${source.src}`
          : source.label
        : undefined);
    if (!ref) return undefined;
    const { label, sub } = splitRef(ref, source?.label);
    const type = asText(source?.type) ?? this.typedLabels.get(label);
    if (!type && !this.byRef.has(ref)) return undefined;
    const device = this.resolve(
      ref,
      label,
      type,
      asCanName(source?.canName) ?? asCanName(sub),
      asAddress(source?.src) ?? asAddress(sub)
    );
    if (typeof source?.deviceInstance === 'number') {
      device.identity.deviceInstance = source.deviceInstance;
    }
    return device;
  }

  /**
   * Finds or makes the device behind a `$source`. The NAME wins: a NAME seen
   * before keeps its device whatever address it now has, and an address that
   * turns up with a different NAME belongs to a different device.
   */
  private resolve(
    ref: string,
    label: string,
    type: string | undefined,
    name: string | undefined,
    address: number | undefined
  ): Tracked {
    let device = this.find(ref);
    if (name) {
      const named = this.devices.get(this.byName.get(name) ?? '');
      if (named && device && named !== device) {
        if (device.identity.name && device.identity.name !== name) {
          // the address now belongs to another device
          device.refs.delete(ref);
        } else {
          this.merge(device.id, named.id);
        }
        device = named;
      } else if (named) {
        device = named;
      } else if (device?.identity.name && device.identity.name !== name) {
        device.refs.delete(ref);
        device = undefined;
      }
    }
    if (!device) device = this.create(ref, label);
    device.refs.add(ref);
    this.byRef.set(ref, device.id);
    if (name && !device.identity.name) {
      device.identity.name = name;
      this.byName.set(name, device.id);
    }
    if (type) device.identity.type = type;
    if (address !== undefined) device.identity.address = address;
    return device;
  }

  private find(ref: string): Tracked | undefined {
    const id = this.byRef.get(ref);
    return id === undefined ? undefined : this.devices.get(id);
  }

  private create(ref: string, label: string): Tracked {
    let id = ref;
    for (let n = 2; this.devices.has(id); n += 1) id = `${ref}#${n}`;
    const device: Tracked = {
      id,
      refs: new Set(),
      identity: { label },
      values: new Map(),
      notifications: new Map(),
      gaps: [],
      state: 'quiet',
      evaluated: false,
      faults: []
    };
    this.devices.set(id, device);
    return device;
  }

  /** Folds a device seen only by address into the named one it turned out to be. */
  private merge(fromId: string, intoId: string): void {
    const from = this.devices.get(fromId) as Tracked;
    const into = this.devices.get(intoId) as Tracked;
    for (const ref of from.refs) {
      into.refs.add(ref);
      this.byRef.set(ref, into.id);
    }
    for (const [path, v] of from.values) {
      const existing = into.values.get(path);
      if (!existing || existing.receivedAt <= v.receivedAt) {
        into.values.set(path, v);
      }
    }
    for (const [path, n] of from.notifications) into.notifications.set(path, n);
    for (const [path, id] of this.owners) {
      if (id === from.id) this.owners.set(path, into.id);
    }
    into.gaps.push(...from.gaps);
    into.gaps.splice(0, Math.max(0, into.gaps.length - GAPS_KEPT));
    if (
      from.lastHeard !== undefined &&
      (into.lastHeard === undefined || from.lastHeard > into.lastHeard)
    ) {
      into.lastHeard = from.lastHeard;
      into.lastTimestamp = from.lastTimestamp;
    }
    this.devices.delete(from.id);
  }

  /** Copies the identity fields the server gives, keeping what it leaves out. */
  private assign(id: string, identity: Partial<SignalKIdentity>): boolean {
    const device = this.devices.get(id) as Tracked;
    let changed = false;
    for (const [key, value] of Object.entries(identity)) {
      if (value === undefined || key === 'name') continue;
      const k = key as keyof SignalKIdentity;
      if (device.identity[k] !== value) {
        (device.identity as unknown as Record<string, unknown>)[k] = value;
        changed = true;
      }
    }
    return changed;
  }

  private claim(path: string, device: Tracked): void {
    const previous = this.owners.get(path);
    if (previous === device.id) return;
    this.owners.set(path, device.id);
    // a notification that came before anyone sent its path moves to the sender
    for (const other of this.devices.values()) {
      const n = other.notifications.get(path);
      if (other !== device && n && other.id !== previous) {
        other.notifications.delete(path);
        device.notifications.set(path, n);
      }
    }
  }

  /** A notification belongs to the device that sends the path it is about. */
  private notify(
    sender: Tracked | undefined,
    path: string,
    value: unknown,
    timestamp: string
  ): boolean {
    const owner = this.devices.get(this.owners.get(path) ?? '') ?? sender;
    if (!owner) return false;
    // an older reading (the REST tree read beside the stream) never wins
    const known = owner.notifications.get(path);
    if (known && Date.parse(known.timestamp) > Date.parse(timestamp)) {
      return false;
    }
    if (!value || typeof value !== 'object') {
      return owner.notifications.delete(path);
    }
    const n = value as Record<string, unknown>;
    owner.notifications.set(path, {
      state: asText(n.state) ?? 'normal',
      message: asText(n.message),
      method: Array.isArray(n.method)
        ? n.method.filter((m): m is string => {
            return typeof m === 'string';
          })
        : undefined,
      timestamp
    });
    return true;
  }

  private heard(id: string, ts: number, receivedAt: number): void {
    const device = this.devices.get(id) as Tracked;
    if (device.lastTimestamp !== undefined && ts > device.lastTimestamp) {
      device.gaps.push(ts - device.lastTimestamp);
      if (device.gaps.length > GAPS_KEPT) device.gaps.shift();
    }
    if (device.lastTimestamp === undefined || ts > device.lastTimestamp) {
      device.lastTimestamp = ts;
    }
    const quietAfter = this.quietAfterMs(device);
    const wasQuiet =
      (device.evaluated && device.state === 'quiet') ||
      (device.lastHeard !== undefined &&
        receivedAt - device.lastHeard > quietAfter);
    if (wasQuiet && device.lastHeard !== undefined) {
      device.backSince = receivedAt;
    }
    device.staleAt = undefined;
    if (device.lastHeard === undefined || receivedAt > device.lastHeard) {
      device.lastHeard = receivedAt;
    }
  }
}
