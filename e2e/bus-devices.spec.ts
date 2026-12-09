import { expect, test, type Page } from '@playwright/test';
import { BUILTIN_PACK } from '../src/icons/builtin';
import { waitForCanvasSettled } from './canvasSettled';

/**
 * Devices on a boat's bus (rtl-072), read from a Signal K server: a node is
 * linked to a device from the inspector, and unlinked; a node whose props
 * carry a device's identity is linked by itself, and stays unlinked once
 * the user unlinks it; the Devices on the bus dialog lists who is not
 * linked; and an empty diagram is drawn as a starting layout.
 *
 * The server is faked with Playwright's routes: the sources tree over HTTP,
 * and a delta stream with the simulator's two sources, the depth sounder and
 * everything else, each sending once every 300 ms.
 */
// Served from the page's own origin: the image's CSP allows no other.
const icon = (drawing: string) => {
  return BUILTIN_PACK.icons.find((i) => {
    return i.id === `reticulyne-${drawing}`;
  })!;
};
const DEPTH = icon('depth-transducer');
const WIND = icon('wind-instrument');

const SOURCES = {
  simulator: {
    label: 'simulator',
    type: 'plugin',
    sounder: { n2k: { src: 'sounder', pgns: {} } }
  },
  courseApi: {}
};

const fakeServer = async (page: Page) => {
  await page.route('**/signalk/v1/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(path.endsWith('/sources') ? SOURCES : {})
    });
  });
  await page.routeWebSocket(/\/signalk\/v1\/stream/, (ws) => {
    ws.send(
      JSON.stringify({
        name: 'signalk-server',
        version: '2.37.0',
        self: 'vessels.urn:mrn:signalk:uuid:e2e',
        timestamp: new Date().toISOString()
      })
    );
    const timer = setInterval(() => {
      const timestamp = new Date().toISOString();
      ws.send(
        JSON.stringify({
          context: 'vessels.urn:mrn:signalk:uuid:e2e',
          updates: [
            {
              $source: 'simulator.sounder',
              source: { label: 'simulator', type: 'plugin', src: 'sounder' },
              timestamp,
              values: [
                { path: 'environment.depth.belowTransducer', value: 4.2 }
              ]
            },
            {
              $source: 'simulator',
              source: { label: 'simulator', type: 'plugin' },
              timestamp,
              values: [{ path: 'environment.wind.speedApparent', value: 3.9 }]
            }
          ]
        })
      );
    }, 300);
    ws.onClose(() => {
      clearInterval(timer);
    });
  });
};

const open = async (page: Page, objects: unknown[], placements: unknown[]) => {
  await fakeServer(page);
  await page.addInitScript(
    (data) => {
      (
        window as unknown as { __RETICULYNE_E2E__: unknown }
      ).__RETICULYNE_E2E__ = {
        initialData: data,
        signalk: { url: window.location.origin },
        save: { autoSaveDebounce: 200 }
      };
    },
    {
      format: 'reticulyne-scene',
      version: 2,
      id: 'boat',
      title: 'Boat',
      objects,
      views: [{ id: 'v', name: 'V', kind: 'iso', placements }],
      icons: [DEPTH, WIND]
    }
  );
  await page.goto('/');
  await waitForCanvasSettled(page);
  await expect(page.getByRole('application')).toBeVisible();
};

// The device link of each object in the last save.
const savedLinks = async (page: Page) => {
  return page.evaluate(() => {
    const saves = (
      window as unknown as { __RETICULYNE_E2E_SAVES__?: unknown[] }
    ).__RETICULYNE_E2E_SAVES__;
    const last = saves?.[saves.length - 1] as
      { objects: { id: string; device?: unknown }[] } | undefined;
    return Object.fromEntries(
      (last?.objects ?? []).map((o) => {
        return [o.id, o.device ?? null];
      })
    );
  });
};

// Selects a node by name with Find (Enter selects the match and opens it).
const selectNode = async (page: Page, name: string) => {
  await page.keyboard.press('Escape');
  await page.getByRole('application').focus();
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('textbox', { name: 'Find items' });
  await find.fill(name);
  await find.press('Enter');
  await find.press('Escape');
  await expect(page.getByTestId('device-section')).toBeVisible();
};

test('a node is linked to a device from the inspector, and unlinked', async ({
  page
}) => {
  await open(
    page,
    [
      { id: 'depth', name: 'Depth', icon: DEPTH.id },
      {
        id: 'wind',
        name: 'Wind',
        icon: WIND.id,
        props: { signalkSource: 'simulator' }
      }
    ],
    [
      { object: 'depth', tile: { x: 0, y: 0 } },
      { object: 'wind', tile: { x: 4, y: 0 } }
    ]
  );

  // The wind node carries the simulator's source in its props: linked by itself.
  await expect
    .poll(() => {
      return savedLinks(page);
    })
    .toEqual({ depth: null, wind: { source: 'simulator' } });

  // The depth node is linked from the inspector.
  await selectNode(page, 'Depth');
  const section = page.getByTestId('device-section');
  await expect(section).toContainText('Not linked to a device.');
  await section
    .getByLabel('Link to a device')
    .selectOption('simulator.sounder');
  await expect(section).toContainText('simulator.sounder');
  await expect(section.getByTestId('device-state')).toHaveText('live');
  await expect
    .poll(() => {
      return savedLinks(page);
    })
    .toEqual({
      depth: { source: 'simulator.sounder' },
      wind: { source: 'simulator' }
    });

  // The devices on the bus are all linked now.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Devices on the bus' }).click();
  const dialog = page.getByTestId('bus-devices-dialog');
  await expect(dialog).toContainText('Every device is linked to a node');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Unlinking the wind node keeps it unlinked, though its props still name
  // the device, and the dialog lists that device as not linked.
  await selectNode(page, 'Wind');
  await expect(page.getByTestId('device-section')).toContainText('simulator');
  await page.getByRole('button', { name: 'Unlink' }).click();
  await expect(page.getByTestId('device-section')).toContainText(
    'Not linked to a device.'
  );
  await expect
    .poll(() => {
      return savedLinks(page);
    })
    .toEqual({ depth: { source: 'simulator.sounder' }, wind: null });
  await page.waitForTimeout(1000);
  expect(await savedLinks(page)).toEqual({
    depth: { source: 'simulator.sounder' },
    wind: null
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Devices on the bus' }).click();
  await expect(page.getByTestId('bus-unlinked')).toContainText('simulator');
});

test('an empty diagram is drawn as a starting layout of the bus', async ({
  page
}) => {
  await open(page, [], []);
  await page.getByRole('button', { name: 'Devices on the bus' }).click();
  const dialog = page.getByTestId('bus-devices-dialog');
  await expect(dialog).toContainText('2 devices found');
  await dialog.getByRole('button', { name: 'Draw a starting layout' }).click();
  // each source sends for one kind of device here, so each is matched
  const drawn = page.getByTestId('starting-layout-drawn');
  await expect(drawn).toContainText('Drawn as a starting layout');
  await expect(drawn).not.toContainText('No catalogue item matches');
  await page
    .getByRole('dialog', { name: 'Devices on the bus' })
    .getByRole('button', { name: 'Close' })
    .last()
    .click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('menuitem', { name: /^Save/ }).click();
  await expect
    .poll(() => {
      return savedLinks(page);
    })
    .toMatchObject({
      'device-1': { source: 'simulator.sounder' },
      'device-2': { source: 'simulator' },
      'power-injector': null,
      'terminator-1': null,
      'terminator-2': null
    });
});
