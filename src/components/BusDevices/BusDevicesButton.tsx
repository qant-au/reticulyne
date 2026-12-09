import { useMemo } from 'react';
import { Badge, Box } from '@mui/material';
import DeviceHubIcon from '@mui/icons-material/DeviceHubOutlined';
import { Surface, ToolButton } from 'src/kit';
import { useModelStore } from 'src/stores/modelStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useBusDevices } from 'src/hooks/useBusDevices';
import { busReport } from 'src/devices/link';

// Opens Devices on the bus. Shown only when the editor has a device source;
// its badge counts the devices nobody has linked and the linked nodes not
// heard from.
export const BusDevicesButton = () => {
  const { available, devices } = useBusDevices();
  const items = useModelStore((state) => {
    return state.items;
  });
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const count = useMemo(() => {
    const report = busReport(items, devices);
    return report.unlinked.length + report.unheard.length;
  }, [items, devices]);

  if (!available) return null;
  return (
    <Surface>
      <Box data-testid="bus-devices-button">
        <Badge badgeContent={count} color="warning" overlap="circular" max={99}>
          <ToolButton
            name="Devices on the bus"
            icon={<DeviceHubIcon />}
            hasPopup
            onClick={() => {
              uiStateActions.setDialog('BUS_DEVICES');
            }}
          />
        </Badge>
      </Box>
    </Surface>
  );
};
