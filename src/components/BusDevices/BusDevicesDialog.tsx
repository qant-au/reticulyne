import { useMemo, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { AppDialog } from 'src/kit';
import { useModelStore } from 'src/stores/modelStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useBusDevices } from 'src/hooks/useBusDevices';
import { useInitialDataManager } from 'src/hooks/useInitialDataManager';
import { useDiagramUtils } from 'src/hooks/useDiagramUtils';
import { useScene } from 'src/hooks/useScene';
import { busReport, deviceTitle, heardAt, linkLabel } from 'src/devices/link';
import { catalogueItemFor } from 'src/devices/catalogue';
import { startingLayout, type UnmatchedDevice } from 'src/devices/starting';
import { ITEMS } from 'src/catalogue/items';

const itemName = (id: string) => {
  return (
    ITEMS.find((i) => {
      return i.id === id;
    })?.name ?? id
  );
};

// Devices on the bus: the devices nobody has linked to a node, and the
// linked nodes whose device is not on the bus or has gone quiet, each with
// Select. A diagram with nothing on it can instead be drawn as a starting
// layout of the bus.
export const BusDevicesDialog = ({ onClose }: { onClose: () => void }) => {
  const { devices } = useBusDevices();
  const items = useModelStore((state) => {
    return state.items;
  });
  const editable = useUiStateStore((state) => {
    return state.editorMode === 'EDITABLE';
  });
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const modelActions = useModelStore((state) => {
    return state.actions;
  });
  const { currentView } = useScene();
  const { centerOnTile } = useDiagramUtils();
  const { load } = useInitialDataManager();
  const [drawn, setDrawn] = useState<UnmatchedDevice[] | null>(null);

  const report = useMemo(() => {
    return busReport(items, devices);
  }, [items, devices]);

  const select = (id: string) => {
    const tile = currentView.items.find((v) => {
      return v.id === id;
    })?.tile;
    uiStateActions.setSelection([{ type: 'ITEM', id }]);
    if (tile) centerOnTile(tile);
    onClose();
  };

  const drawStartingLayout = () => {
    const { title } = modelActions.get();
    const layout = startingLayout(devices, {
      title: title && title !== 'Untitled' ? title : undefined
    });
    uiStateActions.resetUiState();
    load(layout.scene);
    uiStateActions.get().onDiagramReplaced?.();
    setDrawn(layout.unmatched);
  };

  const empty = items.length === 0;

  return (
    <AppDialog
      open
      onClose={onClose}
      title="Devices on the bus"
      maxWidth="sm"
      actions={
        <Button variant="text" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Stack spacing={2} data-testid="bus-devices-dialog">
        {drawn && (
          <Alert severity="info" data-testid="starting-layout-drawn">
            <Typography variant="body2">
              Drawn as a starting layout: every device on its own drop of one
              backbone, with a terminator at each end and a power injector. How
              the bus is really cabled is not known, so move things to match the
              boat.
            </Typography>
            {drawn.length > 0 && (
              <>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  No catalogue item matches{' '}
                  {drawn.length === 1 ? 'this device' : 'these devices'}, so{' '}
                  {drawn.length === 1 ? 'it is' : 'they are'} drawn as the
                  closest general item:
                </Typography>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {drawn.map((u) => {
                    return (
                      <li key={u.device}>
                        <Typography variant="body2">
                          {u.device}, drawn as {itemName(u.item)}: {u.reason}.
                        </Typography>
                      </li>
                    );
                  })}
                </Box>
              </>
            )}
          </Alert>
        )}

        {devices.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            No devices found yet.
          </Typography>
        )}

        {empty && editable && devices.length > 0 && (
          <Box>
            <Typography variant="body2" sx={{ mb: 1 }}>
              This diagram is empty. Draw a starting layout from the{' '}
              {devices.length} {devices.length === 1 ? 'device' : 'devices'}{' '}
              found?
            </Typography>
            <Button variant="contained" onClick={drawStartingLayout}>
              Draw a starting layout
            </Button>
          </Box>
        )}

        {report.unlinked.length > 0 && (
          <Box data-testid="bus-unlinked">
            <Typography variant="subtitle2">
              Not linked to a node ({report.unlinked.length})
            </Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {report.unlinked.map((d) => {
                return (
                  <li key={d.id}>
                    <Typography variant="body2">
                      {deviceTitle(d)}
                      {d.product ? ` (${d.id})` : ''}: {d.state}, last heard{' '}
                      {heardAt(d)}; a {itemName(catalogueItemFor(d).item)}
                    </Typography>
                  </li>
                );
              })}
            </Box>
          </Box>
        )}

        {report.unheard.length > 0 && (
          <Box data-testid="bus-unheard">
            <Typography variant="subtitle2">
              Linked but not heard ({report.unheard.length})
            </Typography>
            <Stack spacing={0.5} sx={{ mt: 0.5 }}>
              {report.unheard.map(({ node, device }) => {
                return (
                  <Stack
                    key={node.id}
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center' }}
                  >
                    <Typography variant="body2" sx={{ flex: 1 }}>
                      {node.name || node.id}:{' '}
                      {device
                        ? `quiet since ${heardAt(device)}`
                        : `${node.device ? linkLabel(node.device) : ''} is not on the bus`}
                    </Typography>
                    <Button
                      size="small"
                      onClick={() => {
                        select(node.id);
                      }}
                    >
                      Select
                    </Button>
                  </Stack>
                );
              })}
            </Stack>
          </Box>
        )}

        {devices.length > 0 &&
          report.unlinked.length === 0 &&
          report.unheard.length === 0 &&
          !drawn && (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Every device is linked to a node, and every linked node has been
              heard.
            </Typography>
          )}
      </Stack>
    </AppDialog>
  );
};
