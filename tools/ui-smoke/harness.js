// Playwright harness for SHATEKI-QUEST UI verification.
// Supabase requests stay local. Tests may opt into empty REST reads. All other
// production requests are blocked, and the SDK is served from the installed copy.
const { chromium, webkit } = require('playwright');
const path = require('path');
const fs = require('fs');
const {installSecurityFixture}=require('./security-fixture');

// These helpers exercise the retained setup, including modes hidden at launch.
// PUBLIC_URL exercises the actual default entry, opening and Studio flow.
const PUBLIC_URL = process.env.SQ_APP_URL || 'http://localhost:8123/index.html';
function legacySetupUrl(url) {
  const entry = new URL(url);
  entry.searchParams.set('setup','legacy');
  return entry.href;
}
const APP_URL = legacySetupUrl(PUBLIC_URL);
const BROWSER = process.env.SQ_BROWSER || 'chromium';
if (!['chromium', 'webkit'].includes(BROWSER)) throw new Error('Unsupported SQ_BROWSER: ' + BROWSER);
const UMD = process.env.SQ_SUPABASE_UMD ||
  path.join(__dirname, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js');
const CHROMIUM = process.env.SQ_CHROMIUM ||
  (fs.existsSync('/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
    ? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' : undefined);

async function launch(viewport, opts = {}) {
  const browser = BROWSER === 'webkit'
    ? await webkit.launch()
    : await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  const ctx = await browser.newContext({
    viewport: viewport || { width: 390, height: 844 },
    isMobile: (viewport || { width: 390 }).width < 500,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  await installSecurityFixture(ctx, {firstVisit: opts.firstVisit});
  if (opts.seedPlayers) {
    await ctx.addInitScript(() => {
      const iso = new Date().toISOString();
      const mk = (id, name, first, last, nick, ini) => ({ id, name, first_name: first, last_name: last, nickname: nick, initials: ini, joinedAt: iso, _src: 'cloud-cache' });
      localStorage.setItem('shateki_players', JSON.stringify([
        mk('audit-test-1', 'TESTA', 'Test', 'Alpha', 'The Auditor', 'TA'),
        mk('audit-test-2', 'TESTB', 'Test', 'Beta', 'The Verifier', 'TB'),
      ]));
    });
  }
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('cdn.jsdelivr.net') && url.includes('supabase')) {
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(UMD, 'utf8') });
    }
    const target = new URL(url);
    if (opts.emptyCloudReads && target.hostname.endsWith('.supabase.co') && target.pathname.startsWith('/rest/v1/')) {
      const method = route.request().method();
      const headers = {
        'access-control-allow-origin':'*', 'access-control-allow-methods':'GET, HEAD, OPTIONS',
        'access-control-allow-headers':route.request().headers()['access-control-request-headers'] || '*',
        'access-control-expose-headers':'content-range', 'content-range':'*/0'
      };
      if (method === 'OPTIONS') return route.fulfill({status:204,headers,body:''});
      if (method === 'HEAD') return route.fulfill({status:200,headers,body:''});
      if (method === 'GET') return route.fulfill({status:200,headers,contentType:'application/json',body:'[]'});
    }
    if (url.includes('supabase.co')) return route.abort('failed');
    if (url.startsWith(APP_URL.split('/index.html')[0])) return route.continue();
    return route.abort('failed');
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const consoleErrs = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => consoleErrs.push('pageerror: ' + String(e).slice(0, 200)));
  page.on('dialog', async (d) => { await d.accept(); });
  return { browser, ctx, page, consoleErrs };
}

async function boot(page, opts = {}) {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const b = document.getElementById('bootSplash');
    return !b || b.hidden || getComputedStyle(b).display === 'none' || getComputedStyle(b).opacity === '0';
  }, { timeout: 20000 }).catch(() => {});
  // Gameplay fixtures must wait for entry and its closing animation before interacting.
  await page.waitForFunction(() => !window.SQ_ENTRY ||
    (window.SQ_ENTRY.active && !document.getElementById('sqOpening')), null, {timeout:20000});
  await page.waitForTimeout(opts.settle || 2500);
}

// ---- reusable flows -------------------------------------------------------
async function toMatchCard(page) {
  await page.click('#startGameBtn'); await page.waitForTimeout(400);
  await page.click('#questBtn'); await page.waitForTimeout(400);
  await page.click('#matchClassicBtn'); await page.waitForTimeout(700);
}
async function addGuests(page, names) {
  for (const n of names) {
    await page.click('#msAddGuestBtn'); await page.waitForTimeout(250);
    const inputs = await page.$$('#msPlayersList input');
    await inputs[inputs.length - 1].fill(n);
    await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  }
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForTimeout(300);
}
// Non-presentation fixtures use the same Skip control a player can press.
// SC-068 independently verifies the complete, unskipped intro and handoff.
async function skipMatchIntro(page) {
  await page.evaluate(() => document.querySelector('.sq-throw-order-skip')?.click());
}
async function startMatch(page, games = 1) {
  await page.click('#startMatchBtn'); await page.waitForTimeout(500);
  // Match length is an SVG wheel: <g class="mlw-seg" data-value="N" role="button">.
  const picked = await page.evaluate((g) => {
    const seg = document.querySelector('#mlGrid .mlw-seg[data-value="' + g + '"]');
    if (!seg) return false;
    seg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  }, games);
  if (!picked) { // fallback: any button-like child
    const cells = await page.$$('#mlGrid [role="button"], #mlGrid button');
    if (cells[games - 1]) await cells[games - 1].click(); else if (cells[0]) await cells[0].click();
  }
  await page.waitForTimeout(400);
  await page.click('#mlStartBtn'); await page.waitForTimeout(800);
  const btns = await page.$$('.modal-backdrop:not(.hidden) button');
  for (const bb of btns) {
    const t = (await bb.textContent() || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (/^START GAME/.test(t)) { await bb.click(); await skipMatchIntro(page); break; }
  }
  await page.waitForFunction(() => document.body.dataset.page === 'game', { timeout: 15000 });
  await page.waitForTimeout(2000);
}
// Asymmetric scoring so games never end in a draw. Existing callers retain
// parity-based scoring. Multi-game lifecycle tests can instead identify the
// intended winner by player name, which stays deterministic if order changes.
async function playToCompletion(page, opts = {}) {
  let turn = 0;
  const strongTurnParity = Number.isInteger(opts.strongTurnParity) ? (opts.strongTurnParity & 1) : 0;
  const strongPlayerName = String(opts.strongPlayerName || '').trim().toUpperCase();
  for (let i = 0; i < 160; i++) {
    const info = await page.evaluate(() => {
      let currentPlayerName = '';
      try {
        const p = (typeof state !== 'undefined' && state && Array.isArray(state.players))
          ? state.players[state.currentPlayer]
          : null;
        currentPlayerName = typeof p === 'string'
          ? p
          : String((p && (p.name || p.displayName || p.nickname || p.initials)) || '');
      } catch (_) {}
      return {
        pg: document.body.dataset.page,
        modal: !!document.querySelector('#sqPostGame,.modal-backdrop:not(.hidden)'),
        currentPlayerName,
      };
    });
    if (info.pg !== 'game' || info.modal) break;
    if (strongPlayerName && !info.currentPlayerName) {
      throw new Error('Unable to resolve current player identity for deterministic scoring');
    }
    if (opts.onTurn) await opts.onTurn(page);
    const isStrongTurn = strongPlayerName
      ? info.currentPlayerName.trim().toUpperCase() === strongPlayerName
      : ((turn & 1) === strongTurnParity);
    if (!isStrongTurn) {
      const x3 = await page.$('#pad button.dtX3:not([disabled])');
      if (x3) await x3.click().catch(() => {});
    } else {
      for (let d = 0; d < 3; d++) {
        const s = await page.$('#pad button.dtBullBtn:not([disabled])') || await page.$('#pad button:not([disabled])');
        if (s) await s.click().catch(() => {});
        await page.waitForTimeout(220);
      }
    }
    turn++;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(1500);
}

// Visible-UI snapshot used for regression diffing.
async function domSnapshot(page) {
  return page.evaluate(() => {
    const vis = (el) => !!(el.offsetParent !== null || (getComputedStyle(el).position === 'fixed' && getComputedStyle(el).display !== 'none'));
    const btns = Array.from(document.querySelectorAll('button')).filter(vis)
      .map((b) => ({ id: b.id || null, cls: String(b.className).trim(), t: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), aria: b.getAttribute('aria-label') }));
    const modals = Array.from(document.querySelectorAll('.modal-backdrop')).filter((m) => !m.classList.contains('hidden') && getComputedStyle(m).display !== 'none')
      .map((m) => ({ id: m.id || '(dyn)', cls: m.className }));
    return { page: document.body.dataset.page, modals, buttons: btns };
  });
}

// Advance through the same controls a player sees, including the optional
// ranked rewards and the match-only celebration. No score/save shortcuts.
async function finishGame(page) {
  const button=key=>page.locator('#sqPostGame [data-do="'+key+'"]:visible');
  await button('complete').click({timeout:12000});
  await button('confirm').click();
  await page.locator('#sqPostGame[data-screen=result] .gameNav').waitFor({timeout:20000});
  if(await button('xp').count()){
    for(const key of ['xp','achievements','rewards'])await button(key).click();
  }
  if(await button('winner').count()){
    await button('winner').click();
    if(await button('skip').isVisible())await button('skip').click();
  }
  await button('standings').click();
  await button('history').waitFor({timeout:15000});
  await page.waitForFunction(()=>document.body.dataset.page==='leaderboard' && state.gameAwarded && !!state.__sqAcceptedGameReceipt);
}
module.exports = { finishGame, skipMatchIntro, launch, boot, toMatchCard, addGuests, startMatch, playToCompletion, domSnapshot, APP_URL, PUBLIC_URL, legacySetupUrl };
