// JOURNEY_URL=http://localhost:3001/journey node journey-tools/reader-scroll.mjs
// Hold back terrain to verify first paint and scrolling independently of GPU speed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1060, height: 720 };
    const page = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile });
    page.setDefaultTimeout(60000);
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/journey/h_near.png', async route => {
      await gate;
      await route.continue();
    });
    await page.goto(process.env.JOURNEY_URL || 'http://localhost:3001/journey', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('picture img')?.naturalWidth &&
      document.documentElement.style.getPropertyValue('--jvh'));
    assert.equal(await page.locator('html[data-jready]').count(), 0);
    assert.equal(await page.locator('h1').evaluate(h => getComputedStyle(h.closest('section').firstElementChild).opacity), '1');
    const scan = () => page.evaluate(async () => {
      const problems = [];
      for (const section of document.querySelectorAll('[data-reader]')) {
        const pin = section.firstElementChild;
        const card = pin.firstElementChild.firstElementChild;
        const start = section.getBoundingClientRect().top + scrollY;
        let previous;
        for (const offset of [-.46, -.345, -.34, -.338, -.33, -.332, -.25, -.1, -.004, -.002, 0, .002, .01]) {
          scrollTo(0, start + offset * innerHeight);
          await new Promise(requestAnimationFrame);
          if (offset === -.338) await new Promise(resolve => setTimeout(resolve, 450));
          const top = card.getBoundingClientRect().top - Math.max(0, start - scrollY);
          if (getComputedStyle(pin).opacity !== '1' || (previous != null && Math.abs(top - previous) > 1)) {
            problems.push({ chapter: section.dataset.chapter, offset, top, previous });
          }
          previous = top;
        }
      }
      return problems;
    });
    assert.equal(await page.locator('[data-reader]').count(), 6);
    assert.deepEqual(await scan(), []);
    release();
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-jready'));
    assert.ok(await page.evaluate(() => window.__journey.info().progress > .9), 'start the scene at the current chapter');
    console.log(viewport.width, 'px — all six readers stayed in place through pauses and reversals');
    await page.close();
  }
} finally {
  await browser.close();
}
