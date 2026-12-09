import { expect, test, type Page } from '@playwright/test';
import { waitForCanvasSettled } from './canvasSettled';

/**
 * Linked devices live on the diagram (rtl-072), from a Signal K server faked
 * with Playwright's routes: the simulator's two sources, the depth sounder and
 * everything else, each sending every 300 ms. The diagram is the starting
 * layout drawn from them. The sounder is silenced and brought back; the
 * diagram is edited while live; and both views show it.
 */

const SHOTS = process.env.DEVICE_LIVE_SHOTS;

const fakeServer = async (page: Page, sounder: { on: boolean }) => {
  await page.route('**/signalk/v1/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        path.endsWith('/sources')
          ? {
              simulator: {
                label: 'simulator',
                type: 'plugin',
                sounder: { n2k: { src: 'sounder', pgns: {} } }
              }
            }
          : {}
      )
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
    let gust = 0;
    const timer = setInterval(() => {
      const timestamp = new Date().toISOString();
      gust += 1;
      const updates = [
        {
          $source: 'simulator',
          source: { label: 'simulator', type: 'plugin' },
          timestamp,
          values: [
            {
              path: 'environment.wind.speedApparent',
              value: 3.9 + (gust % 5) / 10
            },
            { path: 'environment.wind.angleApparent', value: -0.6 }
          ]
        }
      ];
      if (sounder.on) {
        updates.push({
          $source: 'simulator.sounder',
          source: {
            label: 'simulator',
            type: 'plugin',
            src: 'sounder'
          } as never,
          timestamp,
          values: [
            { path: 'environment.depth.belowTransducer', value: 4.2 },
            { path: 'environment.depth.belowKeel', value: 3.1 }
          ]
        });
      }
      ws.send(
        JSON.stringify({ context: 'vessels.urn:mrn:signalk:uuid:e2e', updates })
      );
    }, 300);
    ws.onClose(() => {
      clearInterval(timer);
    });
  });
};

const node = (page: Page, id: string) => {
  return page.getByTestId(`device-live-${id}`);
};

test('the sounder goes quiet and comes back, live, while the diagram stays editable', async ({
  page
}) => {
  test.setTimeout(90000);
  const sounder = { on: true };
  await fakeServer(page, sounder);
  await page.addInitScript(() => {
    (window as unknown as { __RETICULYNE_E2E__: unknown }).__RETICULYNE_E2E__ =
      {
        signalk: { url: window.location.origin },
        save: { autoSaveDebounce: 200 }
      };
  });
  await page.goto('/');
  await waitForCanvasSettled(page);

  // the starting layout: the sounder on the first drop, the simulator's other
  // source (wind) on the last
  await page.getByTestId('bus-devices-button').click();
  await page.getByRole('button', { name: 'Draw a starting layout' }).click();
  await page
    .getByRole('dialog', { name: 'Devices on the bus' })
    .getByRole('button', { name: 'Close' })
    .last()
    .click();
  await page.getByRole('button', { name: 'Fit to view (F)' }).click();

  await expect(node(page, 'device-1')).toHaveAttribute('data-state', 'live');
  await expect(node(page, 'device-1')).toContainText('Live');
  await expect(node(page, 'device-1')).toContainText('Depth 4.2 m');
  await expect(node(page, 'device-2')).toContainText('Wind');
  await expect(node(page, 'device-2')).toContainText('Angle 34° port');
  // pulses run along the drops
  await expect(page.getByTestId('connector-pulse').first()).toBeAttached({
    timeout: 5000
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/live-iso.png` });

  // silenced: quiet after ten seconds, on the node and on its drop
  sounder.on = false;
  await expect(node(page, 'device-1')).toHaveAttribute('data-state', 'quiet', {
    timeout: 15000
  });
  await expect(node(page, 'device-1')).toContainText('Quiet');
  const quietDrop = page.locator('[data-testid^="device-drop-"]');
  await expect(quietDrop).toHaveCount(1);
  await expect(quietDrop).toContainText('Quiet');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/quiet-iso.png` });
  if (SHOTS) {
    const zoomIn = page.getByRole('button', { name: 'Zoom in (+)' });
    while (await zoomIn.isEnabled()) await zoomIn.click();
    await page.screenshot({ path: `${SHOTS}/quiet-iso-zoomed.png` });
    await page.getByRole('button', { name: 'Fit to view (F)' }).click();
  }

  // the diagram stays editable while live: the sounder's node is selected
  // and moved a tile, which saves
  await page.getByRole('application').focus();
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('textbox', { name: 'Find items' });
  await find.fill('Depth');
  await find.press('Enter');
  await find.press('Escape');
  await expect(page.getByTestId('device-section')).toBeVisible();
  await page.getByRole('application').focus();
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(() => {
      return page.evaluate(() => {
        return (
          (window as unknown as { __RETICULYNE_E2E_SAVES__?: unknown[] })
            .__RETICULYNE_E2E_SAVES__?.length ?? 0
        );
      });
    })
    .toBeGreaterThan(0);

  // in the flat view too
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Flat 2D view', exact: true }).click();
  await expect(node(page, 'device-1')).toHaveAttribute('data-state', 'quiet');
  await expect(quietDrop).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/quiet-flat.png` });

  // back: marked as back, then live
  sounder.on = true;
  await expect(node(page, 'device-1')).toHaveAttribute('data-state', 'back', {
    timeout: 5000
  });
  await expect(node(page, 'device-1')).toContainText('Back');
  await expect(quietDrop).toContainText('Back');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/back-flat.png` });
  await expect(node(page, 'device-1')).toHaveAttribute('data-state', 'live', {
    timeout: 15000
  });
  await expect(quietDrop).toHaveCount(0);

  // none of it is saved: the save holds the links and nothing live
  const saved = await page.evaluate(() => {
    const saves = (
      window as unknown as { __RETICULYNE_E2E_SAVES__?: unknown[] }
    ).__RETICULYNE_E2E_SAVES__;
    return JSON.stringify(saves?.[saves.length - 1] ?? null);
  });
  expect(saved).toContain('simulator.sounder');
  // (Backbone is a connection name)
  expect(saved).not.toMatch(/Quiet|Back(?!bone)|Depth 4\.2|pulse/);
});
