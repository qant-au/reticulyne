import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useUiStateStore } from 'src/stores/uiStateStore';
import type { DeviceSource } from 'src/devices/types';
import type { SignalKDevice } from 'src/signalk/types';

const NONE: SignalKDevice[] = [];

// A source hands out a fresh copy of its devices on every call, so what the
// editor watches is a count of each source's changes, and it reads the list
// again on each one.
const changes = new WeakMap<DeviceSource, number>();

/**
 * The devices on the bus, from the `deviceSource` prop, kept current; an
 * empty list without one. `available` says whether there is a source.
 */
export const useBusDevices = () => {
  const source = useUiStateStore((state) => {
    return state.deviceSource;
  });
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!source) return () => {};
      return source.subscribe(() => {
        changes.set(source, (changes.get(source) ?? 0) + 1);
        onChange();
      });
    },
    [source]
  );
  const version = useSyncExternalStore(subscribe, () => {
    return source ? (changes.get(source) ?? 0) : 0;
  });
  const devices = useMemo(() => {
    return source && version >= 0 ? source.devices() : NONE;
  }, [source, version]);
  return { available: Boolean(source), devices };
};
