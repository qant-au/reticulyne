/**
 * @jest-environment jsdom
 */
// Linked devices live on the diagram, over a recorded run of the simulator
// (src/signalk/__tests__/fixtures/simulator-live.jsonl.gz), in the isometric
// view and the flat one. Along the recording:
//
//   20 s   the depth sounder goes silent;  45 s  it is back (the run is
//          120 minutes into the passage, in deep water, so no shallow alarm)
//   60 s   the wind instrument freezes;    90 s  it moves again

import { join } from 'node:path';
import { useEffect } from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import Reticulyne, { useReticulyne } from '../Reticulyne';
import { useHistoryStore } from 'src/stores/historyStore';
import { createSignalKSource, type SignalKSource } from 'src/signalk';
import type { SignalKDevice } from 'src/signalk/types';
import { loadRecording, ReplayServer } from 'src/signalk/__tests__/replay';
import { startingLayout } from 'src/devices/starting';
import type { DiagramView, Scene } from 'src/core';

const recording = loadRecording(
  join(__dirname, '../signalk/__tests__/fixtures/simulator-live.jsonl.gz')
);
jest.setTimeout(60000);

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver =
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = () => {};
  }
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => {
        return {
          matches: false,
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => {
            return false;
          }
        };
      }
    });
  }
});

// A sounder on one drop and a wind instrument on another, linked to the
// simulator's two sources, drawn as the starting layout draws them. The flat
// view is the same drawing.
const boat = (): Scene => {
  const device = (id: string, paths: string[]) => {
    return {
      id,
      label: 'simulator',
      sourceRefs: [id],
      state: 'live',
      faults: [],
      quietAfterMs: 10000,
      values: Object.fromEntries(
        paths.map((p) => {
          return [p, { value: 1, timestamp: '', receivedAt: 0 }];
        })
      ),
      notifications: {}
    } as SignalKDevice;
  };
  const { scene } = startingLayout([
    device('simulator.sounder', ['environment.depth.belowTransducer']),
    device('simulator', ['environment.wind.speedApparent'])
  ]);
  // without its note: jsdom cannot measure text
  const iso = { ...(scene.views![0] as DiagramView), textBoxes: [] };
  return {
    ...scene,
    views: [iso, { ...iso, id: 'flat', kind: 'schematic', name: 'Flat' }]
  };
};

const dropOf = (scene: Scene, object: string) => {
  return (scene.views![0] as DiagramView).connectors!.find((c) => {
    return c.anchors.some((a) => {
      return 'object' in a.ref && a.ref.object === object;
    });
  })!.id;
};

type Api = ReturnType<typeof useReticulyne> & {
  flushHistory: () => void;
  canUndo: () => boolean;
};

const Probe = ({ onReady }: { onReady: (api: Api) => void }) => {
  const api = useReticulyne();
  const history = useHistoryStore((state) => {
    return state.actions;
  });
  useEffect(() => {
    onReady({
      ...api,
      flushHistory: history.flushPending,
      canUndo: history.canUndo
    });
  }, [api, history, onReady]);
  return null;
};

let server: ReplayServer;
let source: SignalKSource;

const at = async (seconds: number) => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(seconds * 1000 - server.elapsed());
  });
};

const node = (id: string) => {
  return screen.getByTestId(`device-live-${id}`);
};
const readings = (id: string) => {
  return within(node(id)).getByTestId('device-readings').textContent;
};
const drop = (connector: string) => {
  return screen.queryByTestId(`device-drop-${connector}`);
};

/** The pulses seen on a connector from now to `to`, sampled every 100 ms. */
const pulsesUntil = async (connector: string, to: number) => {
  const seen = new Set<string>();
  while (server.elapsed() < to * 1000) {
    await at(server.elapsed() / 1000 + 0.1);
    document
      .querySelectorAll(
        `[data-testid="connector-pulse"][data-connector="${connector}"]`
      )
      .forEach((el) => {
        seen.add(el.getAttribute('data-pulse') ?? '');
      });
  }
  return seen.size;
};

beforeEach(() => {
  jest.useFakeTimers({ now: recording.start });
  server = new ReplayServer(recording, {
    username: 'admin',
    password: 'sim-test-pass'
  });
  source = createSignalKSource({
    url: 'http://boat.test:3000',
    username: 'admin',
    password: 'sim-test-pass',
    fetch: server.fetch,
    WebSocket: server.WebSocket
  });
  source.start();
});

afterEach(() => {
  cleanup();
  source.stop();
  jest.useRealTimers();
});

describe.each([
  ['isometric', 'bus'],
  ['flat', 'flat']
])('in the %s view', (_name, viewId) => {
  test('the sounder goes silent and comes back, and the wind instrument freezes', async () => {
    const scene = boat();
    // the view the test is about opens first
    const opened: Scene = {
      ...scene,
      views: [...scene.views!].sort((a) => {
        return a.id === viewId ? -1 : 1;
      })
    };
    const sounderDrop = dropOf(scene, 'device-1');
    const windDrop = dropOf(scene, 'device-2');
    let api: Api | undefined;
    render(
      <Reticulyne initialData={opened} deviceSource={source}>
        <Probe
          onReady={(a) => {
            api = a;
          }}
        />
      </Reticulyne>
    );
    await at(1);
    const savedBefore = JSON.stringify(api!.getScene());

    // both live, with their own values, and nothing on either drop
    await at(12);
    expect(node('device-1').getAttribute('data-state')).toBe('live');
    expect(readings('device-1')).toMatch(/^Depth \d+\.\d m$/);
    expect(node('device-2').getAttribute('data-state')).toBe('live');
    expect(readings('device-2')).toMatch(
      /^Wind \d+\.\d knAngle \d+° (port|stbd)$/
    );
    expect(drop(sounderDrop)).toBeNull();
    expect(drop(windDrop)).toBeNull();
    // the state reads as a word, not only a colour
    expect(
      within(node('device-1')).getByTestId('device-live-state').textContent
    ).toContain('Live');

    // a pulse along each drop as its device sends: the simulator sends every
    // second, so about one every two seconds
    const windPulses = await pulsesUntil(windDrop, 20);
    expect(windPulses).toBeGreaterThanOrEqual(3);
    expect(windPulses).toBeLessThanOrEqual(5);

    // the sounder stops at 20 s and is quiet ten seconds later, on its node
    // and on its drop; the wind instrument's drop says nothing
    // (the simulator warns that the sounder is not sending straight away)
    await at(25);
    expect(node('device-1').getAttribute('data-state')).toBe('faulting');
    expect(drop(sounderDrop)).toBeNull();
    await at(32);
    expect(node('device-1').getAttribute('data-state')).toBe('quiet');
    expect(
      within(node('device-1')).getByTestId('device-live-state').textContent
    ).toContain('Quiet');
    expect(drop(sounderDrop)?.getAttribute('data-state')).toBe('quiet');
    expect(drop(sounderDrop)?.textContent).toContain('Quiet');
    expect(drop(windDrop)).toBeNull();
    // and no pulse while it is silent
    expect(await pulsesUntil(sounderDrop, 44)).toBe(0);

    // back at 45 s, marked as back for a while, then live again
    await at(48);
    expect(node('device-1').getAttribute('data-state')).toBe('back');
    expect(drop(sounderDrop)?.getAttribute('data-state')).toBe('back');
    expect(drop(sounderDrop)?.textContent).toContain('Back');
    expect(await pulsesUntil(sounderDrop, 52)).toBeGreaterThan(0);
    await at(58);
    expect(node('device-1').getAttribute('data-state')).toBe('live');
    expect(drop(sounderDrop)).toBeNull();

    // the wind instrument freezes at 60 s: its values stop, and nothing on the
    // stream says so, so it reads as live
    await at(64);
    const frozen = readings('device-2');
    await at(88);
    expect(readings('device-2')).toBe(frozen);
    expect(node('device-2').getAttribute('data-state')).toBe('live');
    await at(100);
    expect(readings('device-2')).not.toBe(frozen);

    // none of it is drawn into an export: every part sits in a host
    // indicator slot, which exports leave out
    for (const el of [
      node('device-1'),
      ...document.querySelectorAll('[data-testid="connector-pulse"]')
    ]) {
      expect(el.closest('[data-host-indicator]')).not.toBeNull();
    }

    // none of it is saved or on the undo stack
    act(() => {
      api!.flushHistory();
    });
    expect(JSON.stringify(api!.getScene())).toBe(savedBefore);
    expect(api!.canUndo()).toBe(false);

    // and the diagram stays editable while live
    act(() => {
      api!.updateNode('device-1', { name: 'Sounder' }, { pushToUndo: true });
    });
    await at(101);
    expect(api!.getNode('device-1')?.name).toBe('Sounder');
    expect(node('device-1').getAttribute('data-state')).toBe('live');
    expect(
      api!.getScene().objects.find((o) => {
        return o.id === 'device-1';
      })
    ).toEqual(
      expect.objectContaining({
        name: 'Sounder',
        device: { source: 'simulator.sounder' }
      })
    );
  });
});
