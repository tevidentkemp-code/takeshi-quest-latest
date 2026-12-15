// Saving a new player from the Match Setup screen must: (1) close the Add
// Player dialog, and (2) drop that player onto the Match Card. Repeats per save.
//
// Public reads use the module-scoped `sb` client, so we install a fake
// window.supabase BEFORE boot (locking it so the real UMD can't overwrite it)
// and abort the UMD route. Registration uses the explicit offline Edge fixture;
// its create_player response retains the original delayed-save UI assertions.
const { chromium } = require('playwright');
const { installSecurityFixture } = require('./security-fixture');
const fs = require('fs');
const path = require('path');
const APP_URL = require('./harness').legacySetupUrl(process.env.SQ_APP_URL || 'http://localhost:8123/index.html');
const CHROMIUM = fs.existsSync('/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
  ? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' : undefined;

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (ok || !detail ? '' : '  — ' + detail)); };

(async () => {
  const browser = await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await installSecurityFixture(ctx);

  // Fake supabase client, locked so the (blocked) UMD can't clobber it.
  await ctx.addInitScript(() => {
    // Keep the delay on the fetch function captured by the browser transport.
    // The setter also wraps the shared fixture if its init script runs later.
    const delayed = transport => async function(target, options = {}) {
      if (String(target) === 'https://sc004-ui-fixture.invalid/functions/v1/sq-match-control' &&
          JSON.parse(options.body || '{}').action === 'create_player') {
        await new Promise(resolve => setTimeout(resolve, Number(window.__sqTestUpsertDelayMs || 0)));
      }
      return transport.call(window, target, options);
    };
    let transport = delayed(window.fetch);
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => transport,
      set: value => { transport = delayed(value); }
    });
    const mkQuery = () => {
      const base = {
        then: (res) => res({ data: [], error: null }),
        catch() { return proxy; },
        upsert: () => new Promise((resolve) => setTimeout(() => resolve({ data: [{ id: 'new-id' }], error: null }), Number(window.__sqTestUpsertDelayMs || 0))),
        insert: () => new Promise((resolve) => setTimeout(() => resolve({ data: [{ id: 'new-id' }], error: null }), Number(window.__sqTestUpsertDelayMs || 0))),
      };
      // Any other builder method (select/eq/is/in/order/...) returns the chain.
      const proxy = new Proxy(base, { get(t, prop) { if (prop in t) return t[prop]; return () => proxy; } });
      return proxy;
    };
    const fake = { from: () => mkQuery(), auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    const supa = { createClient: () => fake };
    try { Object.defineProperty(window, 'supabase', { value: supa, writable: false, configurable: false }); } catch (_) { window.supabase = supa; }
  });

  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('cdn.jsdelivr.net') && url.includes('supabase')) return route.abort('failed'); // keep our fake
    if (url.includes('supabase.co')) return route.abort('failed');
    if (url.startsWith(APP_URL.split('/index.html')[0])) return route.continue();
    return route.abort('failed');
  });

  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 160)));
  page.on('dialog', (d) => d.accept());

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const b = document.getElementById('bootSplash'); return !b || b.hidden || getComputedStyle(b).display === 'none' || getComputedStyle(b).opacity === '0'; }, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);

  // Reach the Match Card / setup screen.
  await page.click('#startGameBtn'); await page.waitForTimeout(400);
  await page.click('#questBtn'); await page.waitForTimeout(400);
  await page.click('#matchClassicBtn'); await page.waitForTimeout(700);
  check('Match Setup reached (register btn visible)', await page.isVisible('#msRegisterPlayerBtn'));

  async function saveNewPlayer(first) {
    await require('./player-form-fixture')(page);
    await page.click('#msRegisterPlayerBtn'); await page.waitForTimeout(400);
    const modalOpen = await page.evaluate(() => { const m = document.getElementById('addPlayerModal'); return m && !m.classList.contains('hidden'); });
    check(`Add Player modal open for "${first}"`, modalOpen);
    await page.fill('#newPlayerFirst', first); await page.waitForTimeout(150);
    await page.evaluate(() => document.getElementById('newPlayerFirst').dispatchEvent(new Event('input', { bubbles: true })));
    await page.waitForTimeout(150);
    await page.evaluate(() => { window.__sqTestUpsertDelayMs = 250; });
    await page.click('#savePlayerBtn');
    await page.waitForTimeout(60);
    const pending = await page.evaluate(() => {
      const modal = document.getElementById('addPlayerModal');
      const btn = document.getElementById('savePlayerBtn');
      return {
        text: btn && btn.textContent,
        disabled: !!(btn && btn.disabled),
        buttonBusy: btn && btn.getAttribute('aria-busy'),
        modalBusy: modal && modal.getAttribute('aria-busy'),
        status: document.getElementById('npSaveStatus')?.textContent || ''
      };
    });
    check('Save gives immediate busy feedback', pending.text === 'SAVING…' && pending.disabled && pending.buttonBusy === 'true' && pending.modalBusy === 'true' && /Saving player/i.test(pending.status), JSON.stringify(pending));
    await page.waitForFunction(() => document.getElementById('savePlayerBtn')?.textContent === 'SAVED ✓', { timeout: 4000 });
    check('Save shows visible success confirmation', await page.evaluate(() => document.getElementById('savePlayerBtn')?.textContent === 'SAVED ✓'));
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__sqTestUpsertDelayMs = 0; });
  }

  // ---- Save #1 ----
  await saveNewPlayer('Zed');
  let s1 = await page.evaluate(() => ({
    hidden: document.getElementById('addPlayerModal').classList.contains('hidden'),
    names: Array.from(document.querySelectorAll('#msPlayersList .ms-player-name')).map((n) => n.textContent.trim()),
  }));
  const has = (names, who) => names.some((n) => n.toUpperCase().includes(who));
  check('Save #1: Add Player dialog closed', s1.hidden, JSON.stringify(s1));
  check('Save #1: Zed on the match card', has(s1.names, 'ZED'), JSON.stringify(s1.names));

  // ---- Save #2 (repeat) ----
  await saveNewPlayer('Yara');
  let s2 = await page.evaluate(() => ({
    hidden: document.getElementById('addPlayerModal').classList.contains('hidden'),
    names: Array.from(document.querySelectorAll('#msPlayersList .ms-player-name')).map((n) => n.textContent.trim()),
  }));
  check('Save #2: Add Player dialog closed', s2.hidden, JSON.stringify(s2));
  check('Save #2: both Zed and Yara on the card', has(s2.names, 'ZED') && has(s2.names, 'YARA'), JSON.stringify(s2.names));

  // Start button should now be enabled (2 players).
  const startEnabled = await page.evaluate(() => { const b = document.getElementById('startMatchBtn'); return b && !b.disabled; });
  check('Two players => SELECT MATCH LENGTH enabled', startEnabled);

  const screenshotDirectory = process.env.SQ_SCREENSHOTS || path.join('output', 'playwright');
  fs.mkdirSync(screenshotDirectory, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDirectory, 'saveplayer-card.png') });
  // Ignore artifacts of the offline fake: the aborted Supabase CDN <script>
  // raises a resource-load Event, surfaced by the app's global error banner.
  const badErrs = errs.filter((e) => !/ERR_FAILED|Failed to load resource|\[object Event\]/.test(e));
  check('no unexpected console errors', badErrs.length === 0, JSON.stringify(badErrs.slice(0, 5)));

  await browser.close();
  console.log(failures ? `\n${failures} FAILURES` : '\nALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
