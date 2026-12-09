import { useSyncExternalStore } from 'react';
import { useUiStateStore } from 'src/stores/uiStateStore';
import type { DeviceSource } from 'src/devices/types';
import type { SignalKDevice } from 'src/signalk/types';

const NONE: SignalKDevice[] = [];

interface Store {
  devices: SignalKDevice[];
  subscribe: (onChange: () => void) => () => void;
  read: () => SignalKDevice[];
}

// One store per source, shared by every node, drop and dialog that watches
// it: a source hands out a fresh copy of its devices on each call, so the
// list is read once per change rather than once per watcher.
const stores = new WeakMap<DeviceSource, Store>();

const storeFor = (source: DeviceSource): Store => {
  const found = stores.get(source);
  if (found) return found;
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | undefined;
  const store: Store = {
    devices: source.devices(),
    subscribe: (onChange) => {
      listeners.add(onChange);
      if (!unsubscribe) {
        store.devices = source.devices();
        unsubscribe = source.subscribe(() => {
          store.devices = source.devices();
          for (const listener of [...listeners]) listener();
        });
      }
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) {
          unsubscribe?.();
          unsubscribe = undefined;
        }
      };
    },
    read: () => {
      return store.devices;
    }
  };
  stores.set(source, store);
  return store;
};

const noSubscribe = () => {
  return () => {};
};
const noDevices = () => {
  return NONE;
};

/**
 * The devices on the bus, from the `deviceSource` prop, kept current; an
 * empty list without one. `available` says whether there is a source.
 */
export const useBusDevices = () => {
  const source = useUiStateStore((state) => {
    return state.deviceSource;
  });
  const store = source ? storeFor(source) : undefined;
  const devices = useSyncExternalStore(
    store?.subscribe ?? noSubscribe,
    store?.read ?? noDevices
  );
  return { available: Boolean(source), devices };
};
