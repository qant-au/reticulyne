import { memo, useMemo } from 'react';
import { Box, useTheme } from '@mui/material';
import type { Connector, ModelItem, View } from 'src/types';
import { useModelStore } from 'src/stores/modelStore';
import { useBusDevices } from 'src/hooks/useBusDevices';
import { useProjection } from 'src/hooks/useProjection';
import { getProjectedTileSize } from 'src/utils';
import { deviceFor, deviceTitle, heardAt } from 'src/devices/link';
import {
  DROP_STATES,
  dropConnectors,
  LIVE_LOOK,
  liveState,
  nodeCatalogueItem,
  type LiveState
} from 'src/devices/live';
import { keyReadings } from 'src/devices/readings';
import type {
  ConnectorIndicatorComponent,
  NodeIndicatorComponent
} from 'src/types/reticulyneProps';

// A linked node's device, live: its state as a word and a shape (so it reads
// without colour), and a few values under the node. Drawn in the node's
// indicator slot, so the diagram stays editable under it (it takes no
// pointer) and no export draws it.

const useTone = (state: LiveState) => {
  const theme = useTheme();
  const { tone } = LIVE_LOOK[state];
  return tone === 'grey'
    ? theme.palette.text.secondary
    : theme.palette[tone].main;
};

const Badge = ({
  state,
  testId,
  title
}: {
  state: LiveState;
  testId: string;
  title: string;
}) => {
  const theme = useTheme();
  const colour = useTone(state);
  const look = LIVE_LOOK[state];
  return (
    <Box
      data-testid={testId}
      data-state={state}
      title={title}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        px: '5px',
        height: 16,
        borderRadius: '8px',
        fontFamily: theme.typography.fontFamily,
        fontSize: 10,
        fontWeight: 600,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        color: colour,
        bgcolor: theme.palette.background.paper,
        border: `1px ${state === 'quiet' || state === 'unheard' ? 'dashed' : 'solid'} ${colour}`
      }}
    >
      <span aria-hidden>{look.symbol}</span>
      {look.label}
    </Box>
  );
};

export const DeviceNodeIndicator = memo(({ item }: { item: ModelItem }) => {
  const { devices } = useBusDevices();
  const projection = useProjection();
  const theme = useTheme();
  const link = item.device;
  const device = link ? deviceFor(link, devices) : undefined;
  const readings = useMemo(() => {
    return device ? keyReadings(nodeCatalogueItem(item), device) : [];
  }, [device, item]);
  if (!link) return null;
  const state = liveState(device);
  const tile = getProjectedTileSize(projection);
  const who = device ? deviceTitle(device) : 'its device';
  return (
    <Box
      data-testid={`device-live-${item.id}`}
      data-state={state}
      sx={{
        position: 'absolute',
        pointerEvents: 'none',
        transform: 'translateX(-50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '2px'
      }}
      // under the node: an isometric node stands on its tile's bottom
      // vertex, a flat one on the tile's centre
      style={{ top: projection === 'schematic' ? tile.height / 2 + 4 : 4 }}
    >
      <Badge
        state={state}
        testId="device-live-state"
        title={`${who}: ${LIVE_LOOK[state].label}, last heard ${device ? heardAt(device) : 'never'}`}
      />
      {readings.length > 0 && (
        <Box
          data-testid="device-readings"
          sx={{
            px: '4px',
            borderRadius: '4px',
            fontFamily: theme.typography.fontFamily,
            fontSize: 10,
            lineHeight: '13px',
            whiteSpace: 'nowrap',
            color: theme.palette.text.primary,
            bgcolor: theme.palette.background.paper,
            opacity: state === 'quiet' ? 0.6 : 1
          }}
        >
          {readings.map((r) => {
            return (
              <div key={r.path} data-path={r.path}>
                {r.label} {r.text}
              </div>
            );
          })}
        </Box>
      )}
    </Box>
  );
});
DeviceNodeIndicator.displayName = 'DeviceNodeIndicator';

interface DropProps {
  connector: Connector;
  view: View;
}

const NO_CONNECTIONS: { id: string; kind?: string }[] = [];

/**
 * On a linked node's drop to the backbone, its device's state when quiet or
 * back; nothing otherwise, and nothing on any other connector.
 */
export const DeviceDropIndicator = memo(({ connector, view }: DropProps) => {
  const { devices } = useBusDevices();
  const items = useModelStore((state) => {
    return state.items;
  });
  const connections = useModelStore((state) => {
    return state.connections ?? NO_CONNECTIONS;
  });
  const linked = useMemo(() => {
    return connector.anchors.flatMap((a) => {
      const item = a.ref.item
        ? items.find((i) => {
            return i.id === a.ref.item && i.device;
          })
        : undefined;
      if (!item) return [];
      const drops = dropConnectors(item.id, view.connectors ?? [], connections);
      return drops.some((d) => {
        return d.id === connector.id;
      })
        ? [item]
        : [];
    })[0];
  }, [connector, view, items, connections]);
  const device = linked?.device ? deviceFor(linked.device, devices) : undefined;
  const state = liveState(device);
  if (!device || !DROP_STATES.has(state)) return null;
  return (
    <Box
      sx={{
        position: 'absolute',
        pointerEvents: 'none',
        transform: 'translate(-50%, -50%)'
      }}
    >
      <Badge
        state={state}
        testId={`device-drop-${connector.id}`}
        title={`${deviceTitle(device)}: ${LIVE_LOOK[state].label}, last heard ${heardAt(device)}`}
      />
    </Box>
  );
});
DeviceDropIndicator.displayName = 'DeviceDropIndicator';

/**
 * The node indicator the editor draws with a device source: the host's own,
 * if any, and the node's device live. Through the same slot, so nothing new is
 * saved, undone or exported.
 */
export const withDeviceNodeIndicator = (
  host: NodeIndicatorComponent | undefined
): NodeIndicatorComponent => {
  return function DeviceNodeSlot(args) {
    return (
      <>
        {host?.(args)}
        <DeviceNodeIndicator item={args.item} />
      </>
    );
  };
};

/** As `withDeviceNodeIndicator`, for a linked node's drop. */
export const withDeviceDropIndicator = (
  host: ConnectorIndicatorComponent | undefined
): ConnectorIndicatorComponent => {
  return function DeviceDropSlot(args) {
    return (
      <>
        {host?.(args)}
        <DeviceDropIndicator connector={args.connector} view={args.view} />
      </>
    );
  };
};
