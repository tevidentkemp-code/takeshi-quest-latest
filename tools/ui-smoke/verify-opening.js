// Run with SQ_APP_URL pointing at localhost source or dist, on both browser engines.
const assert = require('node:assert/strict');
const H = require('./harness');

(async () => {
  assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(H.APP_URL).hostname));
  const { browser, ctx, page } = await H.launch(
    { width: 390, height: 844 },
    { firstVisit: true, emptyCloudReads: true },
  );
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const opening = page.locator('#sqOpening');
  const play = page.getByRole('button', { name: 'LET’S PLAY DARTS' });
  try {
    await ctx.routeWebSocket('**/*', (s) => s.close());
    await page.goto(H.PUBLIC_URL, { waitUntil: 'domcontentloaded' });
    await opening.locator('.sq-skip').waitFor();
    await play.waitFor({ timeout: 8500 });
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [430, 932],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const el = document.querySelector('#sqOpening canvas');
        return el && Math.abs(el.width / el.height - el.clientWidth / el.clientHeight) < 0.005;
      });
      const box = await play.boundingBox();
      assert(
        box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width && box.y + box.height < height,
      );
    }
    await play.click();
    await opening.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.body.dataset.page), 'details');
    const stage = page.frameLocator('#sqSetup');
    await stage.getByRole('button',{name:'Classic match'}).click();
    await stage.getByRole('heading',{name:'PLAYER SELECT'}).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await opening.count(), 0);
    await page.evaluate(() => sessionStorage.removeItem('sq.opening.entered'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await opening.locator('.sq-skip').click();
    await play.waitFor({ timeout: 1200 });
    await play.press('Enter');
    await opening.waitFor({ state: 'detached' });
    await page.evaluate(() => sessionStorage.removeItem('sq.opening.entered'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await play.waitFor({ timeout: 2000 });
    await play.click();
    assert.equal(await opening.count(), 0);
    assert.deepEqual(errors, []);
    await require('./verify-studio-setup')(page);
    console.log('Opening, sizing, Home, menu, session, skip, reduced motion PASS');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
