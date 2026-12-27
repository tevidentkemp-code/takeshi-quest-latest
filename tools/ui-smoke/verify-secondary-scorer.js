// Run next to a local secondary-server.js. SQ_BROWSER=webkit or chromium.
// Only local application assets, the existing SC-004 offline fixture and the
// scorer migration in ephemeral Postgres. Browser requests cannot reach live.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { installSecurityFixture } = require('./security-fixture');
process.env.SQ_APP_URL ||= 'http://127.0.0.1:8971/index.html';
const H = require('./harness');
const app = new URL(H.APP_URL);
assert.equal(app.hostname, '127.0.0.1');
const project = 'https://vvfqumgtasuacpggdmxx.supabase.co';
const rpc = '/rest/v1/rpc/sq_secondary_scorer';
const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const players = [
  { id:'11111111-1111-4111-8111-111111111111', name:'Alpha', initials:'AL' },
  { id:'22222222-2222-4222-8222-222222222222', name:'Bravo', initials:'BR' }
];
const engine = process.env.SQ_BROWSER || 'chromium';
const samples = [];
const evidence = process.env.SQ_SCREENSHOTS;
async function screenshot(page, name) {
  if (evidence) await page.screenshot({ path:path.join(evidence, engine + '-' + name + '.png') });
}
async function local(pathname, data) {
  const response = await fetch(app.origin + pathname, {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(data), redirect:'error'
  });
  assert.equal(response.status, 200, 'local SQL fixture ' + pathname);
  return response.json();
}

// Mirror successful reserve/complete calls only. Inspect the actual completion
// payload and count calls before the offline SC-004 fixture deduplicates them.
async function controlBridge(page, test) {
  await page.exposeFunction('mirrorControl', async ({slot, completion}) => {
    if (completion) test.saves.push(completion);
    if (slot) assert.equal((await local('/test/seed', slot)).ok, true);
  });
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async function(url, options) {
      if (url !== 'https://sc004-ui-fixture.invalid/functions/v1/sq-match-control') return send(...arguments);
      const {action, body} = JSON.parse(options.body);
      if (action === 'complete_game') await window.mirrorControl({completion:body});
      const response = await send(...arguments);
      if (response.ok && ['reserve_game','complete_game','cleanup_game'].includes(action)) {
        const {matches} = JSON.parse(localStorage.getItem('sc004.offline-ui-fixture.server.v1'));
        const [, match] = matches.find(([id]) => id === body.match_id);
        const [, slot] = match.slots.find(([n, s]) => n === body.game_number || s.game_id === body.game_id);
        await window.mirrorControl({slot:{...slot, capability:match.capability, mode:match.mode,
          roster:match.roster, single_game:match.match_format === 'single', target_wins:state.match.targetWins}});
      }
      return response;
    };
  });
}

async function device(browser, test, primary = false) {
  const ctx = await browser.newContext({viewport:portrait, screen:portrait, isMobile:true,
    hasTouch:true, deviceScaleFactor:2, serviceWorkers:'block', bypassCSP:true});
  if (primary) await installSecurityFixture(ctx);
  await ctx.routeWebSocket('**/*', socket => socket.close());
  await ctx.route('**/*', async route => {
    const request = route.request(), method = request.method(), url = new URL(request.url());
    const headers = { 'access-control-allow-origin':'*', 'access-control-allow-methods':'GET, HEAD, POST, OPTIONS',
      'access-control-allow-headers':request.headers()['access-control-request-headers'] || '*' };
    if (url.origin === app.origin && method === 'GET') return route.continue();
    if (primary && url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('supabase')) {
      return route.fulfill({path:path.join(__dirname, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js')});
    }
    if (url.origin === project && method === 'OPTIONS') return route.fulfill({status:204, headers});
    if (url.origin === project && url.pathname === rpc && method === 'POST') {
      const input = request.postDataJSON();
      test.calls.push({action:input.p_action, at:Date.now()});
      if (!primary && !['join','guest'].includes(input.p_action)) test.errors.push('Guest attempted primary operation');
      if (input.p_body.command) {
        test.commands++;
        if (test.delay) await test.delay;
      }
      const result = await local(rpc, input);
      if (input.p_body.command) test.lastCommand = input;
      if (!primary && /sqmc1_/.test(JSON.stringify(result))) test.errors.push('Controller leaked to guest');
      if (test.drop && input.p_body.command) {
        test.drop = false;
        return route.abort('connectionreset');
      }
      return route.fulfill({headers, json:result});
    }
    if (primary && url.origin === project && url.pathname.startsWith('/rest/v1/') &&
        (['GET','HEAD'].includes(method) || url.pathname === '/rest/v1/rpc/sq_rank_score')) {
      return route.fulfill({headers, json:url.pathname === '/rest/v1/players' ? players : []});
    }
    if (primary && (['media','font','image'].includes(request.resourceType()) || url.pathname.startsWith('/sounds/'))) return route.fulfill({status:204});
    test.errors.push('Blocked ' + method + ' ' + url.pathname);
    return route.abort('failed');
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(14000);
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => test.errors.push(String(error)));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const source = message.location().url;
    // During setOffline, WebKit also fails the existing background scores
    // reads. Keep every script error and every failure outside that outage.
    if (test.offline === page && source.startsWith(project + '/rest/v1/') &&
        /ERR_INTERNET_DISCONNECTED|Failed to load resource: WebKit encountered an internal error/.test(message.text())) return;
    if (source === project + rpc && /ERR_CONNECTION_RESET/.test(message.text()) && test.resetExpected) {
      test.resetExpected = false;
      return;
    }
    test.errors.push(message.text());
  });
  if (primary) await controlBridge(page, test);
  else await page.addInitScript(() => addEventListener('pointerup', () => {window.releaseAt = Date.now();}, true));
  return page;
}

async function gameReady(page) {
  await page.waitForFunction(() => document.body.dataset.page === 'game' && SQ_GAMEPLAY.canThrow());
  await page.locator('#gameLoadOverlay').waitFor({state:'hidden'});
}
async function startGame(page, mode) {
  const started = await page.evaluate(async ({players, mode}) => {
    setSavedPlayers(players.map(p => ({...p, _src:'cloud-cache'})));
    state.players = mode === 'practice' ? players.slice(0,1) : players;
    assignUniqueColors(state.players);
    state.match = {mode:'match', gameNumber:1, gameFormat:'match_play', gameVariant:'classic',
      targetWins:mode === 'official' ? 3 : 1, history:[], wins:state.players.map(() => 0), autoRotateOrder:true};
    if (mode === 'turbo') Object.assign(state.match, {mode, gameVariant:'turbo', startTarget:'17',
      strictTimer:true, throwLimitSeconds:20});
    if (['practice','vs_shadow'].includes(mode)) {
      state.match = {mode:'practice', gameNumber:1, targetWins:1, history:[], wins:state.players.map(() => 0), forcePractice:true};
    }
    if (mode === 'vs_shadow') {
      state.players[1].isShadow = true;
      state.match.practiceType = 'vsShadow';
      state.shadow = {mode:'vsShadow', status:'runtime_phase2', autoTurnEnabled:true,
        realPlayerIndex:0, shadowPlayerIndex:1, completionEnabled:false};
    }
    return startNewGame(true);
  }, {players, mode});
  assert.equal(started, true);
  await gameReady(page);
  if (mode === 'turbo') {
    await page.click('.sq-turbo-ready-start');
    await page.waitForFunction(() => __sqTurboTimerStatus().active);
  }
  assert.equal(await page.evaluate(() => state.__sqGameControl.mode), mode);
}
async function cursor(page) {
  return page.evaluate(() => {
    const p = state.currentPlayer, d = state.currentDart;
    const r = __sqLiveRoundView(state.currentRound, p).scoringRound;
    return {p, r, d, n:state.history.length, game:state.__sqGameControl.game_number,
      player:state.players[p]?.name, finished:state.finished,
      target:r < 11 ? String(10 + r) : ['Doubles','Trebles','Bull'][r - 11]};
  });
}
async function synced({owner, phone}) {
  const c = await cursor(owner);
  if (!c.finished) await phone.waitForFunction(({player, target, d}) =>
    document.querySelector('#status').dataset.status === 'connected' &&
    document.querySelector('#player').textContent.toUpperCase() === player.toUpperCase() &&
    document.querySelector('#target').textContent === target &&
    document.querySelector('#dart').textContent === (d + 1) + '/3' &&
    !document.querySelector('.dtX3').disabled, c);
  return c;
}
async function paused(page, status) {
  await page.waitForFunction(status => {
    const value = document.querySelector('#status').dataset.status;
    return (status ? value === status : value !== 'connected') && !document.querySelector('#throwpad button:enabled');
  }, status);
}
async function geometry(phone) {
  assert.deepEqual(await phone.evaluate(() => [...document.querySelectorAll('#throwpad button')]
    .filter(el => {
      const b = el.getBoundingClientRect();
      return b.left < -1 || b.top < -1 || b.bottom > innerHeight + 1 || b.right > innerWidth + 1 ||
        !el.contains(document.elementFromPoint(b.x + b.width/2, b.y + b.height/2));
    }).map(el => el.textContent.trim())), [], 'landscape controls visible and unobstructed');
}

async function menu(owner) {
  await owner.tap('#v2QuickMenu');
  await owner.getByText('SECONDARY SCORER',{exact:true}).tap();
}
async function pair(test, replace = false) {
  const {owner, browser} = test;
  await menu(owner);
  if (replace) await owner.tap('#sqScorerReplace');
  await owner.waitForFunction(() => !!document.querySelector('#sqScorerLink')?.value);
  const link = await owner.inputValue('#sqScorerLink');
  assert.equal(new URL(link).origin, app.origin);
  assert.match(new URL(link).hash, /^#[a-f0-9-]{36}\.[a-f0-9]{64}$/);
  if (process.env.SQ_VERIFY_QR) {
    // Optional independent optical verification using npm jsqr and pngjs.
    const qr = require('pngjs').PNG.sync.read(await owner.locator('#sqScorerQR').screenshot());
    const decoded = require('jsqr')(new Uint8ClampedArray(qr.data), qr.width, qr.height);
    assert.ok(decoded && decoded.data === link, 'QR image and Copy Link disagree');
  }
  await owner.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
    writeText:async text => {window.copied = text;}
  }}));
  await owner.tap('#sqScorerCopy');
  assert.ok(await owner.evaluate(() => window.copied === document.querySelector('#sqScorerLink').value));
  if (replace) await paused(test.phone, 'ended');
  const phone = test.phone = await device(browser, test);
  await phone.goto(link);
  assert.ok(!new URL(phone.url()).hash, 'invitation fragment stripped');
  if (engine === 'chromium') await phone.setViewportSize(landscape);
  await phone.tap('#start');
  if (engine === 'webkit') await phone.setViewportSize(landscape);
  await synced(test);
  await owner.locator('#sqScorerLink').waitFor({state:'hidden'});
  await geometry(phone);
  assert.ok(await phone.evaluate(() => !localStorage.length && !window.SQ_GAMEPLAY &&
    !JSON.stringify(sessionStorage).includes('sqmc1_')), 'separate controller-free phone');
  return link;
}
async function replay(test, link) {
  const intruder = await device(test.browser, test);
  await intruder.goto(link);
  await intruder.tap('#start');
  await paused(intruder, 'ended');
  await intruder.context().close();
}
const button = code => code === 'all' ? '.dtX3' : '[data-code="' + code + '"]';
async function gesture(phone, code, repeat) {
  const b = await phone.locator(button(code)).boundingBox();
  await phone.mouse.move(b.x + b.width/2, b.y + b.height/2);
  await phone.mouse.down();
  if (repeat) {
    const option = phone.locator('[data-qe="x' + repeat + '"]');
    await option.waitFor();
    const o = await option.boundingBox();
    await phone.mouse.move(o.x + o.width/2, o.y + o.height/2);
  } else await phone.waitForTimeout(430);
  await phone.mouse.up();
}
async function remote(test, code, repeat) {
  const {phone, owner} = test;
  const c = await synced(test);
  const count = code === 'Undo' ? -1 : code === 'all' ? 3 - c.d : repeat || 1;
  // Both contexts share the host clock. Arm the frame observer before tapping
  // so delayed touch compatibility events never inflate the measurement.
  const [receipt] = await Promise.all([
    owner.waitForFunction(n => state.history.length === n && Date.now(), c.n + count),
    repeat || code === 'BounceOut' ? gesture(phone, repeat ? code : 'Miss', repeat) : phone.tap(button(code))
  ]);
  const at = await receipt.jsonValue();
  await receipt.dispose();
  const sent = await phone.evaluate(() => window.releaseAt);
  if (sent && !repeat && code !== 'BounceOut') samples.push(at - sent);
  await synced(test);
}
async function scoreOnlyOnPhone(test) {
  const {owner, phone} = test;
  await remote(test, 'Skip');
  assert.deepEqual(await owner.evaluate(() => [state.currentPlayer, state.history.at(-1).type,
    state.__sqCatchUp.jobs[0].pendingRounds, state.score[0][0].darts]), [1,'absenceSkip',[0],[null,null,null]]);
  await remote(test, 'Undo');
  await remote(test, 'BounceOut');
  assert.deepEqual(await owner.evaluate(() => state.score[0][0].darts[0]), {kind:'Miss', points:0, bounceOut:true});
  await remote(test, 'Undo');
  await remote(test, 'S');
  await remote(test, 'D');
  if (evidence) await owner.waitForTimeout(1800); // allow transient DMD feedback to finish
  await screenshot(owner, 'primary');
  await screenshot(phone, 'secondary');
  await remote(test, 'T');
  await remote(test, 'Miss');
  await remote(test, 'all');
  await remote(test, 'D', 2);
  await remote(test, 'T');
  await remote(test, 'all');
  await remote(test, 'T', 3);
  await remote(test, 'all');
  for (let r = 3; r <= 10; r++) {
    await remote(test, 'S');
    await remote(test, 'all');
    await remote(test, 'all');
  }
  for (const target of ['Doubles','Trebles','Bull']) {
    assert.equal((await synced(test)).target, target);
    await geometry(phone);
    if (target !== 'Bull') assert.equal(await phone.locator('#scores button').count(), 20);
    await screenshot(phone, target.toLowerCase());
    for (const code of target === 'Bull' ? ['Outer','Inner','Inner'] : ['1','10','20']) await remote(test, code);
    await remote(test, 'all');
  }
  assert.deepEqual(await owner.evaluate(() => [state.finished, state.history.length, __sqComputeGameMode(),
    state.score[0].map(s => s.roundTotal), state.score[1].every(s => s.roundTotal === 0)]),
    [true,84,'official',[60,77,108,13,14,15,16,17,18,19,20,62,93,125],true]);
  await paused(phone);
  // Saving and advancement stay on the original phone.
  const finish = owner.locator('#sqPostGame');
  for (const action of ['complete','confirm','xp','achievements','rewards','standings','nextGame']) {
    await finish.locator('[data-do="'+action+'"]:visible').click();
  }
  await gameReady(owner);
  const next = await synced(test);
  assert.deepEqual([next.game,next.player,next.n], [2,'Bravo',0]);
  assert.equal(test.saves.length, 1);
  assert.equal(test.saves[0].state.mode, 'official');
  assert.equal(test.saves[0].state.is_practice, false);
  assert.equal(test.calls.filter(x => x.action === 'invite').length, 1);
}

async function hide(page, hidden) {
  // Model the visibility lifecycle separately from real context network loss.
  await page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
    Object.defineProperty(document, 'visibilityState', {configurable:true, value:hidden ? 'hidden' : 'visible'});
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}
// Resolve both controls before sending either touch. Locator.tap() can wait
// for two different animation frames and turn a race into successive darts.
async function simultaneous({owner, phone}, primary, secondary) {
  const inputs = [[owner,primary], [phone,button(secondary)]];
  const points = await Promise.all(inputs.map(async ([page, selector]) => {
    const b = await page.locator(selector).boundingBox();
    return () => page.touchscreen.tap(b.x + b.width/2, b.y + b.height/2);
  }));
  await Promise.all(points.map(tap => tap()));
}
async function interleavings(test) {
  const {owner, phone} = test;
  const single = '#pad [data-score-label="Single"]';
  await owner.tap(single);
  await synced(test);
  await remote(test,'D');
  assert.equal((await cursor(owner)).d, 2);
  // Hold a real submission in transit while the primary finishes the turn.
  let release;
  test.delay = new Promise(resolve => { release = resolve; });
  const sending = phone.waitForRequest(req => req.url() === project + rpc && req.postDataJSON()?.p_body?.command);
  await phone.tap(button('T'));
  await sending;
  await owner.tap(single);
  release();
  test.delay = null;
  await synced(test);
  await phone.waitForTimeout(400);
  assert.deepEqual(await owner.evaluate(() => [state.history.length,state.currentPlayer,state.currentDart,
    state.score[0][0].roundTotal,state.score[1][0].roundTotal]), [3,1,0,40,0], 'delayed dart crossed a turn');
  const retry = await local(rpc, test.lastCommand);
  assert.ok(!retry.ok || (retry.ack?.id === test.lastCommand.p_body.command.id && retry.ack.ok === false));
  // Real rapid taps remain ordered. A fourth cannot spill into another visit.
  const before = test.commands;
  const b = await phone.locator(button('D')).boundingBox();
  for (let i = 0; i < 4; i++) await phone.touchscreen.tap(b.x + b.width/2,b.y + b.height/2);
  await owner.waitForFunction(() => state.history.length === 6);
  await synced(test);
  await phone.waitForTimeout(400);
  assert.equal(test.commands - before, 3);
  assert.deepEqual(await owner.evaluate(() => [state.currentRound,state.currentDart,state.score[1][0].roundTotal]), [1,0,60]);
  const replayed = await local(rpc, test.lastCommand);
  assert.equal(replayed.ack.id, test.lastCommand.p_body.command.id);
  assert.equal(replayed.ack.ok, true);
  // Both generated events are against the same confirmed position.
  await simultaneous(test, single, 'T');
  await owner.waitForFunction(() => state.history.length === 7);
  await phone.waitForTimeout(500);
  await synced(test);
  assert.equal((await cursor(owner)).n, 7);
  await owner.tap('#pad .dtActBtn.undo');
  await synced(test);
  assert.equal((await cursor(owner)).n, 6);
  console.log('PASS dual input, delayed command, rapid taps, duplicate receipt and primary Undo');

  test.offline = phone;
  await phone.context().setOffline(true);
  await paused(phone,'reconnecting');
  await owner.tap(single);
  await phone.context().setOffline(false);
  test.offline = null;
  await synced(test);
  assert.equal((await cursor(owner)).n, 7);
  await hide(phone, true);
  await paused(phone,'reconnecting');
  await owner.tap(single);
  await hide(phone, false);
  await synced(test);
  await hide(owner, true);
  await paused(phone);
  await hide(owner, false);
  await synced(test);
  test.offline = owner;
  await owner.context().setOffline(true);
  await paused(phone,'reconnecting');
  await owner.context().setOffline(false);
  test.offline = null;
  await synced(test);
  // Lose an accepted submission's response. Read back the confirmed position
  // after reconnecting without issuing the command again.
  const sent = test.commands;
  test.drop = test.resetExpected = true;
  await phone.tap(button('T'));
  await owner.waitForFunction(() => state.history.length === 9);
  await synced(test);
  test.resetExpected = false;
  assert.equal(test.commands, sent + 1);
  await phone.reload();
  await synced(test);
  await owner.reload({waitUntil:'domcontentloaded'});
  await paused(phone);
  await owner.tap('#resumeBtn');
  await gameReady(owner);
  await synced(test);
  assert.equal((await cursor(owner)).n, 9);
  await remote(test,'S');
  console.log('PASS separate context outages, simulated backgrounding, lost acknowledgement, reload and resume');

  await pair(test, true);
  await remote(test,'D');
  await menu(owner);
  await owner.tap('#sqScorerDisconnect');
  await paused(test.phone,'ended');
  const revoked = await local(rpc, test.lastCommand);
  assert.equal(revoked.ok,false);
  await owner.tap(single);
  const n = test.calls.length;
  await owner.waitForTimeout(1200);
  assert.equal(test.calls.length,n,'disconnected poller stopped');
  assert.equal((await cursor(owner)).n,12);
  assert.equal(test.saves.length,1);
  console.log('PASS scorer replacement, revocation and continued single-phone play');
}

async function overlapAndCatchUp(test) {
  const {owner, phone} = test;
  await remote(test, 'Skip');
  await remote(test, 'all');
  assert.equal((await synced(test)).target, '10');
  await remote(test, 'T', 3);
  assert.deepEqual(await owner.evaluate(() => [state.score[0][0].roundTotal, state.score[0][1].roundTotal,
    state.currentPlayer, state.currentRound, state.currentDart, !!state.__sqCatchUp.active]), [90,0,0,1,0,false]);

  // A throw followed by Undo restores the same cursor, but invalidates a hold
  // in progress on the other phone. Exercise both directions.
  const n = (await cursor(owner)).n;
  const single = '#pad [data-score-label="Single"]';
  for (const page of [owner, phone]) {
    const b = await page.locator(page === owner ? single : button('S')).boundingBox();
    await page.mouse.move(b.x + b.width/2,b.y + b.height/2);
    await page.mouse.down();
    const option = page.locator('[data-qe="x2"]');
    await option.waitFor();
    const o = await option.boundingBox();
    await page.mouse.move(o.x + o.width/2,o.y + o.height/2);
    if (page === owner) {
      await remote(test,'D');
      await remote(test,'Undo');
    } else {
      await owner.tap(single);
      await synced(test);
      await owner.tap('#pad .dtActBtn.undo');
      await synced(test);
    }
    await page.mouse.up();
    await phone.waitForTimeout(450);
    assert.equal((await cursor(owner)).n, n, 'stale hold committed');
  }
  await simultaneous(test, '#pad .dtX3', 'S');
  await phone.waitForTimeout(800);
  const result = await synced(test);
  assert.ok((result.n === n + 3 && result.p === 1 && result.d === 0) ||
    (result.n === n + 1 && result.p === 0 && result.d === 1), 'overlapping bulk misses corrupted the turn');
  assert.equal(await owner.evaluate(() => state.score[1][1].darts.some(Boolean)), false);
  console.log('PASS catch-up ×3, holds spanning corrections and concurrent multi-miss');
}

async function training(test) {
  const {owner} = test;
  await owner.tap('#startGameBtn');
  await owner.tap('#trainingBtn');
  for (const name of [/^Alpha$/i,/^Standard$/i,/^10 rounds$/i]) {
    await owner.locator('#startGameModalBody .sg-tournament-pill-title').filter({hasText:name}).tap();
  }
  await owner.tap('.tr-overlay .tr-pad [data-sec="single"]');
  assert.equal(await owner.locator('#v2QuickMenu:visible, #sqScorerLink').count(), 0);
  assert.equal(test.calls.length, 0);
  assert.equal(test.saves.length, 0);
  console.log('PASS Training uses its separate pad and never opens a scorer relay');
}

async function otherMode(test, mode) {
  const {owner,phone} = test;
  await remote(test,'S');
  const info = await owner.evaluate(() => {
    const payload = __sqBuildCompletedGamePayload().state;
    return [payload.mode, payload.is_practice, payload.total_players,
      state.score[0][state.currentRound].roundTotal];
  });
  assert.deepEqual(info, mode === 'turbo' ? ['turbo',false,2,17] : ['practice',true,1,10]);
  await remote(test,'Undo');
  if (mode === 'vs_shadow') {
    assert.equal(await owner.evaluate(() => __sqVsShadowCompletionBlocked()), true);
    assert.equal(test.saves.length,0);
    console.log('PASS recovered Shadow human input, Undo, one-player Practice projection and blocked completion');
    return;
  }
  // Complete a real single-player Practice or timed Turbo game on the phone.
  await remote(test,'T');
  for (let i=0; i<14 && !(await cursor(owner)).finished; i++) await remote(test,'all');
  assert.equal((await cursor(owner)).finished,true);
  await paused(phone);
  for (let i=0; i<(mode === 'turbo' ? 4 : 3); i++) await owner.locator('.sq-pg-next').click();
  await owner.waitForFunction(() => state.gameAwarded && state.match.history.length === 1);
  await paused(phone, 'ended');
  assert.equal(test.saves.length,1);
  assert.equal(test.saves[0].state.mode, mode);
  assert.equal((await local(rpc, test.lastCommand)).ok,false);
  console.log('PASS ' + mode + ' completion, isolated SC-004 payload and automatic revocation');
}

async function run(browser, scenario) {
  const test = {browser, commands:0, saves:[], calls:[], errors:[]};
  const page = test.owner = await device(browser,test,true);
  try {
    await H.boot(page, {settle:650});
    if (scenario === 'training') await training(test);
    else {
      const mode = scenario === 'overlap' ? 'official' : scenario;
      await startGame(page, mode);
      assert.equal(test.calls.length, 0, 'unpaired game should be silent');
      const link = await pair(test);
      if (scenario === 'official') {
        await replay(test,link);
        await scoreOnlyOnPhone(test);
        console.log('PASS pairing, invitation reuse denied, phone-only Official game, one save and next game');
        await interleavings(test);
      } else if (scenario === 'overlap') await overlapAndCatchUp(test);
      else await otherMode(test, mode);
    }
    for (const action of ['owner','guest']) {
      const calls = test.calls.filter(c => c.action === action);
      const peak = Math.max(0,...calls.map(c => calls.filter(a => a.at >= c.at && a.at < c.at + 1000).length));
      assert.ok(peak < 30, action + ' polling loop ' + peak + '/s');
    }
    assert.deepEqual(test.errors, [], 'unexpected browser errors or blocked requests');
  } catch (error) {
    console.error('FAILED ' + scenario, await cursor(page).catch(() => null), test.errors.slice(0,4));
    throw error;
  } finally {
    for (const ctx of browser.contexts()) await ctx.close();
  }
}

(async () => {
  const browser = engine === 'webkit'
    ? await webkit.launch({headless:true, executablePath:webkit.executablePath()})
    : await chromium.launch({headless:true, executablePath:process.env.SQ_CHROMIUM, args:['--disable-gpu']});
  const all = ['official','overlap','practice','turbo','vs_shadow','training'];
  try {
    for (const mode of process.argv.length > 2 ? process.argv.slice(2) : all) {
      assert.ok(all.includes(mode), 'unrecognised scenario');
      await run(browser,mode);
    }
    samples.sort((a,b) => a-b);
    if (samples.length) {
      const percentile = p => samples[Math.ceil(samples.length * p) - 1];
      console.log('Remote pointer release to primary history observed on animation frame, loopback ms',
        {engine, samples:samples.length, p50:percentile(.5), p95:percentile(.95), max:samples.at(-1)});
    }
    console.log('PASS ' + engine, process.env.SQ_VERIFY_QR ? 'QR decode enabled' : 'QR optical decode skipped');
  } finally { await browser.close(); }
})().catch(error => {
  console.error(String(error.stack).replace(/[a-f0-9]{64}|sqmc1_[A-Za-z0-9_-]{43}/g,'[redacted]'));
  process.exitCode = 1;
});
