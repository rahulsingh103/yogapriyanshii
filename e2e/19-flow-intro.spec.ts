import type { Page } from '@playwright/test';
import { test, plainTest, expect, bookingModal } from './helpers';

// The logo's "Dance" opening (src/lib/opener.ts, src/lib/flow-dance.ts) and the header logo's hover replay.
// Every test here is a real first visit unless it says otherwise.
test.use({ introSeen: false });
plainTest.use({ introSeen: false });

type Box = [x: number, y: number, width: number, height: number];
interface Frame {
  t: number;
  opener: string | null;
  buddha: boolean;
  cover: { background: string; opacity: number; shown: boolean } | null;
  layer: { mark: Box; name: Box } | null;
  logo: { mark: Box; name: Box; opacity: string } | null;
  words: string | null;
}

/** Records what is on screen in every frame, from before the page's own first script. */
const sample = (page: Page) =>
  page.addInitScript(() => {
    const frames: unknown[] = [];
    Object.assign(window, { frames });
    const box = (el: Element | null | undefined) => {
      const r = el?.getBoundingClientRect();
      return r ? [r.x, r.y, r.width, r.height] : null;
    };
    const tick = (t: number) => {
      const cover = document.getElementById('preloader');
      const style = cover && getComputedStyle(cover);
      const layer = document.querySelector('[data-flow-intro]');
      const logo = document.querySelector<HTMLElement>('[data-flow-logo]');
      const word = document.querySelector('.wf-word');
      frames.push({
        t,
        opener: document.documentElement?.dataset.opener ?? null,
        buddha: [...document.querySelectorAll('#preloader *')].some((el) => el.getClientRects().length > 0),
        cover: style && { background: style.backgroundColor, opacity: Number(style.opacity), shown: style.display !== 'none' },
        layer: layer && { mark: box(layer.querySelector('svg')), name: box(layer.lastElementChild?.firstElementChild) },
        logo: logo && { mark: box(logo.querySelector('svg')), name: box(logo.lastElementChild), opacity: logo.style.opacity },
        words: word && getComputedStyle(word).animationPlayState,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const frames = (page: Page) => page.evaluate(() => (window as unknown as { frames: Frame[] }).frames);

const layer = (page: Page) => page.locator('[data-flow-intro]');
const logoLink = (page: Page) => page.locator('header').getByRole('link', { name: 'YogaPriyanshi' });

async function danceStarts(page: Page) {
  await expect(layer(page)).toHaveCount(1);
}

/** Nothing of the opening is left, and the logo and the hero's words show. */
async function opened(page: Page, timeout = 6000) {
  await expect(layer(page)).toHaveCount(0, { timeout });
  await expect(page.locator('#preloader')).toHaveCount(0, { timeout });
  await expect(page.locator('html')).not.toHaveAttribute('data-opener', /.*/);
  await expect(page.locator('[data-flow-logo]')).toHaveCSS('opacity', '1');
  await expect(page.locator('.wf-word').last()).toHaveCSS('opacity', '1');
  await expect(page.locator('.wf-after').last()).toHaveCSS('opacity', '1');
}

async function noDance(page: Page) {
  await expect(page.locator('#preloader')).toHaveCount(0);
  const seen = await frames(page);
  expect(seen.some((f) => f.layer || f.opener), 'the dance never ran').toBe(false);
  return seen;
}

// The dev server compiles a file on its first request: that must not eat into the 2s the page waits.
test.beforeAll(async ({ request }) => {
  expect((await request.get('/src/lib/flow-dance.ts')).status()).toBe(200);
});

for (const [width, height] of [[1440, 900], [375, 812]] as const) {
  test(`first visit at ${width}px: the dance plays once and lands on the header logo`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await sample(page);
    await page.goto('/');
    await opened(page, 8000);
    const seen = await frames(page);

    expect(seen.some((f) => f.buddha), 'a Buddha frame').toBe(false);
    const covered = seen.filter((f) => f.cover?.shown);
    expect(covered.length).toBeGreaterThan(10);
    for (const f of covered) expect(f.cover!.background).toBe('rgb(201, 214, 189)');

    const dance = seen.filter((f) => f.layer);
    const after = seen.find((f) => f.t > dance[dance.length - 1].t)!;
    const ms = after.t - dance[0].t;
    expect(ms).toBeGreaterThan(3200);
    expect(ms).toBeLessThan(4200);
    // The cover, the copy and the attribute go in the same frame, and the real logo takes over there.
    expect(after).toMatchObject({ cover: null, opener: null });
    expect(after.logo!.opacity).toBe('');

    const last = dance[dance.length - 1];
    for (const part of ['mark', 'name'] as const)
      last.layer![part].forEach((v, i) => expect(Math.abs(v - last.logo![part][i]), `${part} ${i}`).toBeLessThan(1));

    // t = 3.8 of the dance's own clock (1.15x) is 3.3s: the cover is gone by then, with no fade trailing behind.
    for (const f of dance.filter((d) => d.t - dance[0].t > 3370)) expect(f.cover!.shown && f.cover!.opacity > 0.01).toBe(false);

    // The hero's words wait for the hand-off.
    const waiting = seen.filter((f) => f.opener === 'dance' && f.words);
    expect(waiting.length).toBeGreaterThan(10);
    expect(waiting.every((f) => f.words!.startsWith('paused'))).toBe(true);
    const handoff = seen.filter((f) => f.opener === 'handoff');
    expect(handoff.length).toBeGreaterThan(0);
    expect(handoff.every((f) => f.words!.startsWith('running'))).toBe(true);
  });
}

test('later loads in the same visit show the Buddha, not the dance', async ({ page }) => {
  await sample(page);
  await page.goto('/');
  await opened(page, 8000);
  await page.reload();
  expect((await noDance(page)).some((f) => f.buddha)).toBe(true);
});

const SKIPS: Record<string, (page: Page) => Promise<void>> = {
  // Right over "Book a trial class": the tap may only skip.
  tap: async (page) => {
    const book = (await page.locator('#home button').first().boundingBox())!;
    await page.mouse.click(book.x + book.width / 2, book.y + book.height / 2);
  },
  wheel: (page) => page.mouse.wheel(0, 120),
  scroll: (page) => page.evaluate(() => window.scrollTo(0, 200)),
  key: (page) => page.keyboard.press('Shift'),
};
for (const [name, act] of Object.entries(SKIPS)) {
  test(`a ${name} skips to the hand-off`, async ({ page }) => {
    await sample(page);
    await page.goto('/');
    await danceStarts(page);
    await page.waitForTimeout(500);
    const from = await page.evaluate(() => performance.now());
    await act(page);
    await expect(layer(page)).toHaveCount(0);
    const seen = await frames(page);
    const dance = seen.filter((f) => f.layer);
    expect(dance[0].t).toBeLessThan(from);
    expect(dance[dance.length - 1].t - from).toBeLessThan(1200);
    await opened(page);
    await expect(bookingModal(page)).toHaveCount(0);
  });
}

test('no dance on a class page or with a query that is not a tracking tag; a tracking tag plays it', async ({ page }) => {
  await sample(page);
  await page.goto('/classes/hatha');
  await noDance(page);
  await page.goto('/?x=1');
  await noDance(page);
  await page.goto('/?utm_source=ig&fbclid=x');
  await danceStarts(page);
});

test('a link to a section: no dance, and the page rests where it does without the opening', async ({ page }) => {
  await sample(page);
  const top = async () => {
    await page.goto('/#classes');
    await noDance(page);
    await page.waitForTimeout(1000);
    return page.locator('#classes').evaluate((el) => el.getBoundingClientRect().top);
  };
  const first = await top();
  // A later load, when the opening has no say in it. (React renders after the browser looks for the anchor, so a
  // cold link rests at the top today: this only checks that the opening changes nothing.)
  await page.evaluate(() => sessionStorage.setItem('yp-intro', '1'));
  await page.goto('about:blank');
  expect(Math.abs(first - (await top()))).toBeLessThanOrEqual(2);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('no dance, and no hover replay', async ({ page }) => {
    await sample(page);
    await page.goto('/');
    await noDance(page);
    await logoLink(page).hover();
    await page.waitForTimeout(400);
    await expect(logoLink(page).locator('svg g')).toHaveCount(0);
  });
});

test('blocked storage: the page opens as usual, without an error', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await sample(page);
  await page.goto('/');
  expect((await noDance(page)).some((f) => f.buddha)).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

// plainTest: Chrome logs an aborted request as a console error.
for (const how of ['fails to load', 'never answers'] as const) {
  plainTest(`the page opens when the dance's code ${how}`, async ({ page }) => {
    await page.route('**/flow-dance*', (route) => (how === 'fails to load' ? route.abort() : undefined));
    await sample(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('.wf-word').first()).toBeAttached();
    const from = Date.now();
    await expect(page.locator('#preloader')).toHaveCount(0, { timeout: 4000 });
    await expect(page.locator('.wf-word').first()).toHaveCSS('opacity', '1', { timeout: 4000 });
    expect(Date.now() - from).toBeLessThan(4500);
    await opened(page);
    const seen = await frames(page);
    expect(seen.some((f) => f.buddha || f.layer)).toBe(false);
  });
}

plainTest('a tap while the dance is still loading opens the page at once', async ({ page }) => {
  await page.route('**/flow-dance*', () => undefined);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.wf-word').first()).toBeAttached();
  await page.waitForTimeout(150);
  await page.mouse.click(200, 400);
  await expect(page.locator('#preloader')).toHaveCount(0, { timeout: 1200 });
  await opened(page);
});

plainTest('when the app itself never loads, the Buddha comes back', async ({ page }) => {
  await page.route(/\/(src\/main|assets\/index)[^/]*\.(tsx|js)/, (route) => route.abort());
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#preloader')).toHaveCSS('background-color', 'rgb(201, 214, 189)');
  await expect(page.locator('#preloader .buddha-breathe')).toBeHidden();
  await expect(page.locator('#preloader .buddha-breathe')).toBeVisible({ timeout: 7000 });
});

test('an error in the middle of the dance opens the page', async ({ page }) => {
  await page.goto('/');
  await danceStarts(page);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    SVGPathElement.prototype.setAttribute = () => {
      throw new Error('broken frame');
    };
  });
  await expect(layer(page)).toHaveCount(0, { timeout: 500 });
  await opened(page);
});

test('during the dance there is one named logo, and Tab moves into the page', async ({ page }) => {
  await page.goto('/');
  await danceStarts(page);
  await expect(layer(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#preloader')).toHaveAttribute('aria-hidden', 'true');
  await expect(logoLink(page)).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(logoLink(page)).toBeFocused();
  await opened(page);
  await expect(logoLink(page)).toBeFocused();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('nothing covers the page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#preloader')).toBeHidden();
  });
});

test.describe('the logo in the header', () => {
  test.use({ introSeen: true });

  test('46px high in ink inside the bar, and named in the header and the footer', async ({ page }) => {
    for (const width of [1440, 375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const mark = logoLink(page).locator('svg');
      const box = (await mark.boundingBox())!;
      const bar = (await page.locator('header > div').first().boundingBox())!;
      expect(Math.abs(box.height - 46)).toBeLessThanOrEqual(0.5);
      expect(box.y).toBeGreaterThanOrEqual(bar.y);
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
      await expect(mark).toHaveCSS('fill', 'rgb(28, 38, 33)');
      await expect(mark.locator('rect')).toHaveCount(0);
      await expect(page.locator('footer').getByRole('link', { name: 'YogaPriyanshi', exact: true })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
  });

  test('a mouse over it replays the dance once, and a click still goes to the top', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#preloader')).toHaveCount(0);
    const mark = logoLink(page).locator('svg');
    await logoLink(page).hover();
    await expect(mark.locator('g')).toHaveCount(1);
    await expect(mark.locator(':scope > path')).toBeHidden();
    // Leaving and coming back while she dances doesn't stack a second dancer.
    await page.mouse.move(700, 500);
    await logoLink(page).hover();
    await expect(mark.locator('g')).toHaveCount(1);
    await expect(mark.locator('g')).toHaveCount(0);
    await expect(mark.locator(':scope > path')).toBeVisible();
    await expect(mark).not.toHaveAttribute('style', /overflow/);
    await logoLink(page).click();
    await expect(page).toHaveURL(/#home$/);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });
    test('a tap only follows the link', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#preloader')).toHaveCount(0);
      await logoLink(page).tap();
      await expect(page).toHaveURL(/#home$/);
      await page.waitForTimeout(400);
      await expect(logoLink(page).locator('svg g')).toHaveCount(0);
    });
  });
});
