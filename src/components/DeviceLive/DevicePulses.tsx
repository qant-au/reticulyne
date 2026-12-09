import { useEffect, useState } from 'react';
import { useModelStore } from 'src/stores/modelStore';
import { useScene } from 'src/hooks/useScene';
import { useBusDevices } from 'src/hooks/useBusDevices';
import { deviceFor } from 'src/devices/link';
import {
  PULSE_MS,
  createPulseLimiter,
  dropConnectors,
  pulseReversed
} from 'src/devices/live';

// Sends a pulse along a linked node's drop to the backbone, away from the
// node, when its device is heard: through the editor's pulse overlay, which
// is never saved, never undone and never exported. At most one pulse per drop
// every two seconds, so a busy device reads as activity rather than noise.
// Renders nothing.
export const DevicePulses = () => {
  const { devices } = useBusDevices();
  const modelItems = useModelStore((state) => {
    return state.items;
  });
  const { visibleView, connections, pulseConnector } = useScene();
  const [limiter] = useState(createPulseLimiter);

  useEffect(() => {
    if (devices.length === 0) return;
    const now = Date.now();
    const connectors = visibleView.connectors ?? [];
    const onView = new Set(
      visibleView.items.map((i) => {
        return i.id;
      })
    );
    for (const item of modelItems) {
      if (!item.device || !onView.has(item.id)) continue;
      const device = deviceFor(item.device, devices);
      // a quiet device has sent nothing to show
      if (!device || device.state === 'quiet') continue;
      for (const drop of dropConnectors(item.id, connectors, connections)) {
        if (limiter.due(`${item.id}:${drop.id}`, device.lastHeard, now)) {
          pulseConnector(drop.id, {
            durationMs: PULSE_MS,
            reverse: pulseReversed(drop, item.id)
          });
        }
      }
    }
  }, [devices, modelItems, visibleView, connections, pulseConnector, limiter]);

  return null;
};
