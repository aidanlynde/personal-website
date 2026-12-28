// The tour's controls in a real browser: wheel, keys, swipes, the profile, history, the sheets and the game's return.
//   JOURNEY_URL=http://localhost:3000/journey node journey-tools/tour-steps.mjs
// Terrain is held back, so the result does not depend on the GPU.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
const on = (page) => page.evaluate(() => document.querySelector('[data-chapter][data-on="true"]')?.dataset.chapter);
const lands = async (page, id, why) => {
  await page.waitForTimeout(150);
  await page.waitForFunction((id) => document.querySelector('[data-chapter][data-on="true"]')?.dataset.chapter === id, id, { timeout: 5000 })
    .catch(() => {});
  await page.waitForTimeout(900); // and stays there
  assert.equal(await on(page), id, why);
};
const open = async (options, hash = '') => {
  const page = await browser.newPage(options);
  await page.route('**/journey/h_near.png', () => {});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + hash, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('[data-chapter] :is(h1, h2)[style]'));
  return { page, errors };
};
try {
  const desktop = async () => {
    const { page, errors } = await open({ viewport: { width: 1280, height: 720 } });
    await page.mouse.move(600, 200);
    await page.mouse.wheel(0, 100);
    await lands(page, 'about', 'one notch is one stop');
    assert.equal(new globalThis.URL(page.url()).hash, '#about');
    for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 90 * 0.8 ** i); await page.waitForTimeout(16); }
    await lands(page, 'projects', 'a flick with its tail is one stop');
    await page.mouse.wheel(0, 100); await page.waitForTimeout(120); await page.mouse.wheel(0, -100);
    await lands(page, 'projects', 'turning back mid-flight goes back');
    await page.keyboard.press('ArrowDown'); await lands(page, 'travel');
    await page.keyboard.press('End'); await lands(page, 'summit');
    await page.mouse.wheel(0, 100); await lands(page, 'summit', 'the end holds');
    await page.keyboard.press('Home'); await lands(page, 'title');
    await page.locator('nav a', { hasText: 'Projects' }).click(); await lands(page, 'projects');
    await page.locator('nav a', { hasText: 'Work with me' }).click(); await lands(page, 'hut');
    await page.goBack(); await lands(page, 'projects', 'back goes to the last stop chosen');
    await page.getByRole('button', { name: /^Slush/ }).click();
    await page.locator('dialog h2', { hasText: 'Slush' }).waitFor();
    await page.locator('dialog').getByRole('button', { name: 'Next: Peanuts' }).click();
    await page.locator('dialog h2', { hasText: 'Peanuts' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'See my research' }).click();
    await page.locator('dialog').getByRole('button', { name: /^Energy/ }).click();
    await page.locator('dialog h2', { hasText: 'Energy' }).waitFor();
    await page.locator('dialog').getByRole('button', { name: 'All research' }).click();
    assert.equal(await page.locator('dialog').getByRole('list', { name: 'Research' }).getByRole('button').count(), 4);
    await page.keyboard.press('Escape');
    await page.locator('nav a', { hasText: 'Travel' }).click(); await lands(page, 'travel');
    const globe = await page.getByRole('group', { name: /Globe/ }).boundingBox();
    await page.mouse.move(globe.x + globe.width / 2, globe.y + globe.height * 0.8); // the globe holds still under the pointer
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: 'Photos from Orlando' }).click();
    await page.locator('dialog').getByRole('img', { name: /Orlando/ }).waitFor();
    await page.locator('dialog').getByRole('button', { name: /Globe/ }).click();
    assert.equal(await page.locator('dialog[open]').count(), 0, 'an album goes back to the globe');
    await page.locator('nav a', { hasText: 'Work with me' }).click(); await lands(page, 'hut');
    await page.getByRole('button', { name: 'How the audits work' }).click();
    await page.getByRole('heading', { name: 'Is it safe?' }).waitFor();
    await page.waitForFunction(() => document.querySelector('dialog').getAnimations().every((a) => a.playState === 'finished')); // risen all the way
    await page.mouse.wheel(0, 600); await page.waitForTimeout(500);
    assert.ok(await page.locator('dialog [data-view=audits] > div').evaluate((e) => e.scrollTop) > 100, 'the wheel scrolls the sheet');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await lands(page, 'hut', 'an open sheet keeps the wheel to itself');
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.deepEqual(errors, []);
  };
  const phone = async () => {
    const { page, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (x, y, dx, dy) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] }); await page.waitForTimeout(12); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(200, 400, 0, -160); await lands(page, 'about', 'a swipe on the picture');
    await swipe(200, 640, 0, -120); await lands(page, 'projects', 'a swipe on the text');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 400 }] });
    for (const y of [380, 370, 365]) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] }); await page.waitForTimeout(60); }
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => Number(document.querySelector('[data-chapter=projects]').style.getPropertyValue('--off'))) > 0.01, 'the view follows the finger');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await lands(page, 'projects', 'a small nudge settles back');
    await swipe(80, 300, 200, 10); await lands(page, 'projects', 'a sideways swipe looks around');
    await page.getByRole('button', { name: 'Next: Travel' }).tap(); await lands(page, 'travel');
    const lon = () => page.locator('[aria-label="Photos from Orlando, Florida"]').evaluate((e) => new DOMMatrix(e.style.transform).e);
    const before = await lon();
    await swipe(160, 420, 90, 4); await lands(page, 'travel', 'a sideways swipe spins the globe');
    assert.ok(Math.abs(await lon() - before) > 20, 'it spun');
    await swipe(160, 420, 0, -160); await lands(page, 'videos', 'a swipe up over the globe moves on');
    assert.deepEqual(errors, []);
  };
  const calm = async () => {
    const { page, errors } = await open({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }, '#tools');
    assert.equal(await on(page), 'tools', 'a link opens its stop');
    await page.keyboard.press('ArrowUp'); await page.waitForTimeout(80);
    assert.equal(await on(page), 'videos', 'reduced motion cuts');
    assert.deepEqual(errors, []);
  };
  const results = await Promise.allSettled([desktop(), phone(), calm()]);
  results.forEach((r, i) => console.log(['desktop', 'phone', 'reduced motion'][i], r.status === 'fulfilled' ? 'ok' : r.reason));
  if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
} finally {
  await browser.close();
}
