import type { SignalKDevice } from 'src/signalk/types';

/**
 * Where the editor reads the devices on the bus from: a Signal K source
 * (`createSignalKSource` from `@reticulyne/editor/signalk`), or anything
 * with the same two methods.
 */
export interface DeviceSource {
  devices(): SignalKDevice[];
  subscribe(listener: () => void): () => void;
}
