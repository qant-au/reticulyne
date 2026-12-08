// The shapes @reticulyne/editor/signalk gives a host. See docs/api.md.

/**
 * A device's state, as docs/signal-k-simulator.md defines them:
 *
 * - `live`: heard within its quiet threshold, with nothing wrong;
 * - `quiet`: not heard for longer than its quiet threshold;
 * - `back`: heard again after being quiet, for one threshold's length;
 * - `faulting`: heard, but with a notification on one of its paths that is
 *   not normal, or a value whose timestamp has stopped moving.
 */
export type SignalKDeviceState = 'live' | 'quiet' | 'back' | 'faulting';

/**
 * The connection to the server:
 *
 * - `idle` before `start()`, `stopped` after `stop()`;
 * - `connecting` for the first attempt, `reconnecting` after a drop;
 * - `connected` while the stream is open;
 * - `unauthorized` when the server has security on and no login works (no
 *   credentials, or the server refused them); the source stops trying.
 */
export type SignalKConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'unauthorized'
  | 'stopped';

/** The latest value of one path from one device. */
export interface SignalKValue {
  value: unknown;
  /** The update's own timestamp, as the server sent it. */
  timestamp: string;
  /** When it arrived, on the stream's clock (milliseconds since 1970). */
  receivedAt: number;
}

/** A notification about one of a device's paths. */
export interface SignalKNotification {
  /** `normal`, `nominal`, `alert`, `warn`, `alarm` or `emergency`. */
  state: string;
  message?: string;
  method?: string[];
  timestamp: string;
}

/** Why a device is faulting. */
export type SignalKDeviceFault =
  | {
      kind: 'notification';
      /** The device's path the notification is about. */
      path: string;
      state: string;
      message?: string;
    }
  | {
      /** The path keeps arriving, but its timestamp has stopped moving. */
      kind: 'stale';
      path: string;
      timestamp: string;
    };

/**
 * Who a device is. NMEA 2000 devices carry what the server learned from their
 * address claim and product information; any other source has its label alone.
 */
export interface SignalKIdentity {
  /** The source label: the server's connection (provider) id, or a plugin's. */
  label: string;
  /** The source type the server gives: `NMEA2000`, `NMEA0183`, `plugin`... */
  type?: string;
  /** The NMEA 2000 bus address it was last heard at. */
  address?: number;
  /** The NMEA 2000 NAME (CAN Name), 16 hex digits in lower case. */
  name?: string;
  manufacturer?: string;
  /** The product's model id. */
  product?: string;
  productCode?: number;
  serialNumber?: string;
  softwareVersion?: string;
  deviceInstance?: number;
  deviceFunction?: string | number;
  deviceClass?: string | number;
}

export interface SignalKDevice extends SignalKIdentity {
  /**
   * Stable for as long as the source runs: an address change, a NAME learned
   * later or a reconnection keeps it.
   */
  id: string;
  /** Every `$source` the device has appeared as, such as `can0.35`. */
  sourceRefs: string[];
  state: SignalKDeviceState;
  /** Why it is faulting; a quiet device can carry these too. */
  faults: SignalKDeviceFault[];
  /** When it was last heard with a current value, on the stream's clock. */
  lastHeard?: number;
  /** The interval it sends at, learned from its own timestamps. */
  intervalMs?: number;
  /** How long a gap makes it quiet: ten intervals, at least ten seconds. */
  quietAfterMs: number;
  /** Its latest value on each path. The vessel's position is never kept. */
  values: Record<string, SignalKValue>;
  /** Notifications about its paths, by path. */
  notifications: Record<string, SignalKNotification>;
}
