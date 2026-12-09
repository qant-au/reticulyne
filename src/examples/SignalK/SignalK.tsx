// "Signal K": a boat's NMEA 2000 bus, live from a Signal K server. With no
// server, it plays a run of the simulator recorded with
// scripts/record-signalk.mjs, looping through the faults raised along it;
// given a server's address, it connects to that instead. Everything here is
// the public API: createSignalKSource from @reticulyne/editor/signalk, and
// the editor's deviceSource prop.
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Box,
  Button,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material';
import Reticulyne, { useReticulyne } from 'src/Reticulyne';
import { createSignalKSource, type SignalKSource } from 'src/signalk';
import runUrl from 'src/signalk/__tests__/fixtures/simulator-faults.jsonl.gz';
import { useExamplesThemeMode } from '../themeModeContext';
import { useExamplesValidationError } from '../openErrorContext';
import {
  loadRun,
  playRun,
  type RecordedRun,
  type RunPlayer
} from './recordedRun';
import { boatScene } from './boat';

// What happens along the recorded run, in seconds.
export const RUN_EVENTS = [
  {
    from: 0,
    text: 'Under way in the Intracoastal Waterway; the sounder sounds a real shallow water alarm at times.'
  },
  {
    from: 25,
    text: 'The depth sounder goes silent: faulting at once (the simulator warns it is not sending), then quiet after ten seconds, on the node and on its drop.'
  },
  {
    from: 55,
    text: 'The sounder is back, and marked as back for ten seconds.'
  },
  {
    from: 75,
    text: 'The port alternator stops charging: a warning on its path, so the simulator source, and every node linked to it, is faulting.'
  },
  { from: 95, text: 'All clear.' },
  {
    from: 110,
    text: 'The outside temperature goes stale: it keeps arriving with the same timestamp, and is faulting after ten seconds.'
  },
  { from: 145, text: 'All clear. The run loops back to the start.' }
];

const JUMPS = [
  { label: 'Sounder silent', from: 22 },
  { label: 'Alternator', from: 72 },
  { label: 'Stale sensor', from: 107 },
  { label: 'Loop', from: 165 }
];

type Mode =
  | { kind: 'run'; from: number; key: number }
  // no url until the user connects
  | { kind: 'live'; url?: string; username?: string; password?: string };

// The recording is fetched once and kept.
let runPromise: Promise<RecordedRun> | undefined;
const recordedRun = () => {
  runPromise ??= loadRun(runUrl).catch((e) => {
    runPromise = undefined;
    throw e;
  });
  return runPromise;
};

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const noSource = () => {
  return () => {};
};

// The source's connection, kept current.
const useConnection = (source: SignalKSource | undefined) => {
  return useSyncExternalStore(source ? source.subscribe : noSource, () => {
    return source
      ? `${source.connection}|${source.error ?? ''}|${source.devices().length}`
      : 'idle||0';
  });
};

const CONNECTION_TEXT: Record<string, string> = {
  idle: 'Not connected.',
  connecting: 'Connecting...',
  connected: 'Connected.',
  reconnecting: 'Connection lost; reconnecting...',
  unauthorized:
    'The server has security on: give a user name and password it accepts.',
  stopped: 'Stopped.'
};

// Fits the boat to the window once it is drawn.
const FitOnLoad = () => {
  const { fitToView } = useReticulyne();
  useEffect(() => {
    fitToView();
  }, [fitToView]);
  return null;
};

export const SignalK = () => {
  const { themeMode } = useExamplesThemeMode();
  const onValidationError = useExamplesValidationError();
  const [scene] = useState(boatScene);
  const [mode, setMode] = useState<Mode>({ kind: 'run', from: 0, key: 0 });
  const [source, setSource] = useState<SignalKSource>();
  const [player, setPlayer] = useState<RunPlayer>();
  const [loadError, setLoadError] = useState<string>();
  const [form, setForm] = useState({
    url: 'http://localhost:3000',
    username: '',
    password: ''
  });

  useEffect(() => {
    let stopped = false;
    let created: SignalKSource | undefined;
    const begin = (next: SignalKSource, nextPlayer?: RunPlayer) => {
      if (stopped) return;
      created = next;
      next.start();
      setPlayer(nextPlayer);
      setSource(next);
    };
    if (mode.kind === 'run') {
      recordedRun()
        .then((run) => {
          const p = playRun(run, mode.from * 1000);
          begin(
            createSignalKSource({
              url: 'http://recorded-run.invalid',
              fetch: p.fetch,
              WebSocket: p.WebSocket
            }),
            p
          );
        })
        .catch((e: unknown) => {
          if (!stopped)
            setLoadError(e instanceof Error ? e.message : String(e));
        });
    } else if (mode.url) {
      begin(
        createSignalKSource({
          url: mode.url,
          username: mode.username || undefined,
          password: mode.password || undefined
        })
      );
    }
    return () => {
      stopped = true;
      created?.stop();
    };
  }, [mode]);

  const [connection, error, count] = useConnection(source).split('|');

  // Where the recorded run is, twice a second.
  const [position, setPosition] = useState(0);
  useEffect(() => {
    if (!player) return undefined;
    const timer = window.setInterval(() => {
      setPosition(player.position());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [player]);
  const event = [...RUN_EVENTS].reverse().find((e) => {
    return position / 1000 >= e.from;
  });

  return (
    <Box sx={{ position: 'relative', width: '100%', height: '100%' }}>
      <Reticulyne
        key={mode.kind === 'run' ? 'run' : `live:${mode.url ?? ''}`}
        initialData={scene}
        deviceSource={source}
        themeMode={themeMode}
        onValidationError={onValidationError}
      >
        <FitOnLoad />
      </Reticulyne>
      <Box
        data-testid="signalk-panel"
        sx={(t) => {
          return {
            position: 'absolute',
            // on a phone, under the toolbar, clear of the examples button
            top: { xs: 96, sm: 16 },
            right: 16,
            left: { xs: 16, sm: 'auto' },
            width: { sm: 380 },
            p: 1.5,
            bgcolor:
              t.palette.mode === 'dark'
                ? 'rgba(30,33,40,0.95)'
                : 'rgba(255,255,255,0.95)',
            color: 'text.primary',
            borderRadius: 1,
            boxShadow: 2
          };
        }}
      >
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
              Signal K
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={mode.kind}
              onChange={(_e, kind: Mode['kind'] | null) => {
                if (kind === 'run')
                  setMode({ kind: 'run', from: 0, key: Date.now() });
                if (kind === 'live') {
                  // shows the form; nothing connects until Connect
                  setMode({ kind: 'live' });
                  setSource(undefined);
                  setPlayer(undefined);
                }
              }}
            >
              <ToggleButton value="run">Recorded run</ToggleButton>
              <ToggleButton value="live">Live server</ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          {mode.kind === 'run' ? (
            <>
              <Typography
                variant="caption"
                component="div"
                data-testid="signalk-run-position"
              >
                The simulator, recorded: {clock(position)} of {clock(170000)},
                looping. No server needed.
              </Typography>
              <Typography
                variant="caption"
                component="div"
                data-testid="signalk-run-event"
              >
                {event?.text}
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
                {JUMPS.map((jump) => {
                  return (
                    <Button
                      key={jump.label}
                      size="small"
                      variant="outlined"
                      onClick={() => {
                        setMode({
                          kind: 'run',
                          from: jump.from,
                          key: Date.now()
                        });
                      }}
                    >
                      {jump.label}
                    </Button>
                  );
                })}
              </Stack>
            </>
          ) : (
            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                setMode({
                  kind: 'live',
                  url: form.url.trim(),
                  username: form.username,
                  password: form.password
                });
              }}
            >
              <Stack spacing={1}>
                <TextField
                  size="small"
                  label="Server address"
                  value={form.url}
                  onChange={(e) => {
                    setForm({ ...form, url: e.target.value });
                  }}
                />
                <Stack direction="row" spacing={1}>
                  <TextField
                    size="small"
                    label="User (if security is on)"
                    autoComplete="username"
                    value={form.username}
                    onChange={(e) => {
                      setForm({ ...form, username: e.target.value });
                    }}
                  />
                  <TextField
                    size="small"
                    type="password"
                    label="Password"
                    autoComplete="current-password"
                    value={form.password}
                    onChange={(e) => {
                      setForm({ ...form, password: e.target.value });
                    }}
                  />
                </Stack>
                <Button type="submit" size="small" variant="contained">
                  Connect
                </Button>
              </Stack>
            </Box>
          )}

          <Typography
            variant="caption"
            component="div"
            data-testid="signalk-connection"
            data-connection={connection}
          >
            {loadError ??
              (!source && mode.kind === 'live'
                ? "Give the server's address, and Connect."
                : undefined) ??
              `${CONNECTION_TEXT[connection] ?? connection} ${count} device${count === '1' ? '' : 's'} found.${error && connection !== 'connected' ? ` ${error}` : ''}`}
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
};
