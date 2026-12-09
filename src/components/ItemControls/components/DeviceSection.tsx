import { Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { PanelSection } from 'src/kit';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useModelStore } from 'src/stores/modelStore';
import { useBusDevices } from 'src/hooks/useBusDevices';
import {
  deviceFor,
  deviceTitle,
  heardAt,
  linkLabel,
  linkTo
} from 'src/devices/link';
import type { DeviceLink } from 'src/core';
import type { ModelItem } from 'src/types';
import type { SignalKDeviceState } from 'src/signalk/types';

const STATE_COLOUR: Record<
  SignalKDeviceState,
  'success' | 'info' | 'default' | 'error'
> = {
  live: 'success',
  back: 'info',
  quiet: 'default',
  faulting: 'error'
};

// The device on the bus this node is: who it is, its state and when it was
// last heard, with Unlink; or, unlinked, a list of the devices the source
// knows to link it to. Shown when the editor has a device source, or the
// node is linked.
export const DeviceSection = ({
  item,
  onChange
}: {
  item: ModelItem;
  onChange: (device: DeviceLink | undefined) => void;
}) => {
  const { available, devices } = useBusDevices();
  const editable = useUiStateStore((state) => {
    return state.editorMode === 'EDITABLE';
  });
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const items = useModelStore((state) => {
    return state.items;
  });

  if (!available && !item.device) return null;
  const device = deviceFor(item.device, devices);
  const linkedBy = (id: string) => {
    return items.find((other) => {
      return (
        other.id !== item.id && deviceFor(other.device, devices)?.id === id
      );
    });
  };

  return (
    <PanelSection title="Device on the bus">
      <Box data-testid="device-section">
        {item.device ? (
          <Stack spacing={1}>
            {device ? (
              <>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center' }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {deviceTitle(device)}
                  </Typography>
                  <Chip
                    size="small"
                    label={device.state}
                    color={STATE_COLOUR[device.state]}
                    data-testid="device-state"
                  />
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {[
                    device.sourceRefs.join(', '),
                    device.address !== undefined
                      ? `address ${device.address}`
                      : undefined,
                    `last heard ${heardAt(device)}`
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
                {device.faults.map((fault) => {
                  return (
                    <Typography
                      key={`${fault.kind}:${fault.path}`}
                      variant="body2"
                      sx={{ color: 'error.main' }}
                    >
                      {fault.kind === 'notification'
                        ? `${fault.state}: ${fault.message ?? fault.path}`
                        : `${fault.path} has not changed since ${fault.timestamp}`}
                    </Typography>
                  );
                })}
              </>
            ) : (
              <Typography variant="body2" data-testid="device-not-on-bus">
                Linked to {linkLabel(item.device)}, which is not on the bus
                {available ? ' now' : ' (no device source)'}.
              </Typography>
            )}
            {editable && (
              <Box>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    uiStateActions.skipAutoLink(item.id);
                    onChange(undefined);
                  }}
                >
                  Unlink
                </Button>
              </Box>
            )}
          </Stack>
        ) : (
          <Stack spacing={1}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Not linked to a device.
            </Typography>
            {editable && (
              <TextField
                select
                size="small"
                label="Link to a device"
                value=""
                disabled={devices.length === 0}
                helperText={
                  devices.length === 0 ? 'No devices found yet.' : undefined
                }
                slotProps={{
                  select: { native: true },
                  inputLabel: { shrink: true }
                }}
                onChange={(e) => {
                  const chosen = devices.find((d) => {
                    return d.id === e.target.value;
                  });
                  if (chosen) onChange(linkTo(chosen));
                }}
              >
                <option value="" disabled>
                  Choose a device
                </option>
                {devices.map((d) => {
                  const other = linkedBy(d.id);
                  return (
                    <option key={d.id} value={d.id}>
                      {deviceTitle(d)}
                      {d.product ? ` (${d.id})` : ''} · {d.state}
                      {other ? ` · linked to ${other.name || other.id}` : ''}
                    </option>
                  );
                })}
              </TextField>
            )}
          </Stack>
        )}
      </Box>
    </PanelSection>
  );
};
