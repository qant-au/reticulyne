import { useEffect } from 'react';
import { useModelStore } from 'src/stores/modelStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useScene } from 'src/hooks/useScene';
import { useBusDevices } from 'src/hooks/useBusDevices';
import { autoLinks } from 'src/devices/link';

// Links each node that already carries a device's identity in its props (a
// NAME, a serial number or a Signal K source) to that device, as devices are
// found. A node the user unlinked this session is left alone. Renders
// nothing.
export const DeviceAutoLink = () => {
  const { devices } = useBusDevices();
  const items = useModelStore((state) => {
    return state.items;
  });
  const editable = useUiStateStore((state) => {
    return state.editorMode === 'EDITABLE';
  });
  const skips = useUiStateStore((state) => {
    return state.autoLinkSkips;
  });
  const { updateModelItem } = useScene();

  useEffect(() => {
    if (!editable || devices.length === 0) return;
    const links = autoLinks(items, devices, new Set(skips));
    for (const link of links) {
      updateModelItem(link.node, { device: link.device });
    }
  }, [editable, devices, items, skips, updateModelItem]);

  return null;
};
