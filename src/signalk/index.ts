// @reticulyne/editor/signalk: the devices on a boat's bus, live from a Signal K
// server. No React, no dependencies, and not part of the editor's own bundle.
// See docs/api.md.

export { createSignalKSource } from './source';
export type {
  SignalKSource,
  SignalKSourceOptions,
  SignalKFetch,
  SignalKWebSocket,
  SignalKWebSocketConstructor
} from './source';
export type {
  SignalKConnectionState,
  SignalKDevice,
  SignalKDeviceFault,
  SignalKDeviceState,
  SignalKIdentity,
  SignalKNotification,
  SignalKValue
} from './types';
