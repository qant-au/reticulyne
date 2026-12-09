import { expect, test, type Page } from '@playwright/test';

/**
 * The examples app's Signal K example (port 2223): the recorded simulator run
 * played in the browser with no server, through its faults and round its loop,
 * and then Live server, connecting to a server at the address given and logging
 * in. The live server here is faked with Playwright's routes on the page's own
 * origin.
 *
 *   RETICULYNE_EXAMPLES_BASE_URL=http://localhost:2223 npx playwright test signalk-example
 */
const BASE =
  process.env.RETICULYNE_EXAMPLES_BASE_URL ?? 'http://localhost:2223';

const SOUNDER = 'device-1';
const WIND = 'device-2';
const ENGINE = 'device-3';

const node = (page: Page, id: string) => {
  return page.getByTestId(`device-live-${id}`);
};

const openExample = async (page: Page) => {
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Signal K', exact: true }).click();
  await expect(page.getByTestId('signalk-panel')).toBeVisible();
};

const jump = async (page: Page, label: string) => {
  await page
    .getByTestId('signalk-panel')
    .getByRole('button', { name: label, exact: true })
    .click();
};

test.describe('the Signal K example, on the recorded run', () => {
  test.setTimeout(120000);

  test('plays with no server: every node live, with its values', async ({
    page
  }) => {
    const requests: string[] = [];
    page.on('request', (r) => {
      if (/signalk/.test(r.url())) requests.push(r.url());
    });
    await openExample(page);
    await expect(page.getByTestId('signalk-connection')).toHaveAttribute(
      'data-connection',
      'connected',
      { timeout: 15000 }
    );
    await expect(page.getByTestId('signalk-connection')).toContainText(
      '2 devices found'
    );
    for (const id of [SOUNDER, WIND, ENGINE]) {
      await expect(node(page, id)).toHaveAttribute(
        'data-state',
        /live|faulting/
      );
    }
    await expect(node(page, SOUNDER)).toContainText(/Depth [\d.]+ m/);
    await expect(node(page, WIND)).toContainText(/Wind [\d.]+ kn/);
    await expect(node(page, ENGINE)).toContainText(/Engine [\d,]+ rpm/);
    await expect(page.getByTestId('connector-pulse').first()).toBeAttached({
      timeout: 10000
    });
    // nothing leaves the page but the recording itself
    expect(
      requests.filter((u) => {
        return !u.endsWith('.jsonl.gz');
      })
    ).toEqual([]);
  });

  test('the sounder goes silent, quiet on its node and drop, then back', async ({
    page
  }) => {
    await openExample(page);
    await jump(page, 'Sounder silent');
    await expect(page.getByTestId('signalk-run-event')).toContainText(
      'goes silent',
      { timeout: 10000 }
    );
    await expect(node(page, SOUNDER)).toHaveAttribute('data-state', 'quiet', {
      timeout: 25000
    });
    await expect(node(page, SOUNDER)).toContainText('Quiet');
    await expect(page.getByTestId(/^device-drop-/)).toContainText('Quiet');
    await expect(node(page, WIND)).toHaveAttribute('data-state', 'live');
    await expect(node(page, SOUNDER)).toHaveAttribute('data-state', 'back', {
      timeout: 30000
    });
    await expect(page.getByTestId(/^device-drop-/)).toContainText('Back');
    await expect(node(page, SOUNDER)).toHaveAttribute('data-state', 'live', {
      timeout: 20000
    });
    await expect(page.getByTestId(/^device-drop-/)).toHaveCount(0);
  });

  test('the alternator fails: the simulator source faulting', async ({
    page
  }) => {
    await openExample(page);
    await jump(page, 'Alternator');
    await expect(node(page, ENGINE)).toHaveAttribute('data-state', 'faulting', {
      timeout: 15000
    });
    await expect(node(page, ENGINE)).toContainText('Faulting');
    await expect(node(page, SOUNDER)).not.toHaveAttribute(
      'data-state',
      'quiet'
    );
  });

  test('loops back to the start with nothing going quiet', async ({ page }) => {
    await openExample(page);
    await jump(page, 'Loop');
    await expect(page.getByTestId('signalk-run-position')).toContainText(
      /0:0\d of/,
      { timeout: 20000 }
    );
    for (let i = 0; i < 4; i += 1) {
      await expect(node(page, WIND)).toHaveAttribute('data-state', 'live');
      await expect(node(page, SOUNDER)).not.toHaveAttribute(
        'data-state',
        'quiet'
      );
      await page.waitForTimeout(2000);
    }
  });
});

test('Live server: connects to the address given, and logs in', async ({
  page
}) => {
  test.setTimeout(60000);
  let loggedIn = 0;
  const TOKEN = 'e2e-token';
  await page.route('**/signalk/v1/auth/login', async (route) => {
    const body = route.request().postDataJSON() as {
      username: string;
      password: string;
    };
    const ok = body.username === 'skipper' && body.password === 'aye';
    if (ok) loggedIn += 1;
    await route.fulfill({
      status: ok ? 200 : 401,
      contentType: 'application/json',
      body: JSON.stringify(ok ? { token: TOKEN } : { message: 'Invalid' })
    });
  });
  await page.route('**/signalk/v1/api/**', async (route) => {
    const authorised =
      route.request().headers().authorization === `Bearer ${TOKEN}`;
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      status: authorised ? 200 : 401,
      contentType: 'application/json',
      body: JSON.stringify(
        !authorised
          ? {}
          : path.endsWith('/sources')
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
    if (!ws.url().includes(`token=${TOKEN}`)) {
      ws.close({ code: 1008, reason: 'unauthorized' });
      return;
    }
    ws.send(
      JSON.stringify({
        name: 'signalk-server',
        self: 'vessels.urn:mrn:signalk:uuid:e2e',
        timestamp: new Date().toISOString()
      })
    );
    const timer = setInterval(() => {
      ws.send(
        JSON.stringify({
          context: 'vessels.urn:mrn:signalk:uuid:e2e',
          updates: [
            {
              $source: 'simulator.sounder',
              timestamp: new Date().toISOString(),
              values: [
                { path: 'environment.depth.belowTransducer', value: 7.5 }
              ]
            }
          ]
        })
      );
    }, 300);
    ws.onClose(() => {
      clearInterval(timer);
    });
  });

  await openExample(page);
  const live: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/signalk/v1/')) live.push(r.url());
  });
  await page
    .getByTestId('signalk-panel')
    .getByRole('button', { name: 'Live server', exact: true })
    .click();
  // the form, and nothing asked of any server until Connect
  await expect(page.getByTestId('signalk-connection')).toContainText(
    "Give the server's address"
  );
  await page.waitForTimeout(1500);
  expect(live).toEqual([]);
  const address = page
    .getByTestId('signalk-panel')
    .getByLabel('Server address');
  await address.fill(BASE);
  await page
    .getByTestId('signalk-panel')
    .getByRole('button', { name: 'Connect', exact: true })
    .click();
  // security is on, and no one has logged in
  await expect(page.getByTestId('signalk-connection')).toHaveAttribute(
    'data-connection',
    'unauthorized',
    { timeout: 15000 }
  );
  await expect(page.getByTestId('signalk-connection')).toContainText(
    'security on'
  );

  await page
    .getByTestId('signalk-panel')
    .getByLabel('User (if security is on)')
    .fill('skipper');
  await page.getByTestId('signalk-panel').getByLabel('Password').fill('aye');
  await page
    .getByTestId('signalk-panel')
    .getByRole('button', { name: 'Connect', exact: true })
    .click();
  await expect(page.getByTestId('signalk-connection')).toHaveAttribute(
    'data-connection',
    'connected',
    { timeout: 15000 }
  );
  expect(loggedIn).toBeGreaterThan(0);
  await expect(node(page, SOUNDER)).toHaveAttribute('data-state', 'live', {
    timeout: 10000
  });
  await expect(node(page, SOUNDER)).toContainText('Depth 7.5 m');
  // the wind instrument's source sends nothing here
  await expect(node(page, WIND)).toHaveAttribute('data-state', /quiet|unheard/);

  // and back to the recording
  await page
    .getByTestId('signalk-panel')
    .getByRole('button', { name: 'Recorded run', exact: true })
    .click();
  await expect(page.getByTestId('signalk-connection')).toContainText(
    '2 devices found',
    { timeout: 15000 }
  );
});
