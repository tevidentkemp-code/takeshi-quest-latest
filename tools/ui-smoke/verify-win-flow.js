// Serve the materialized app on localhost and run with SQ_APP_URL=http://127.0.0.1:4212/index.html.
// The harness blocks the network. Only the existing offline match-control fixture sees saves.
const assert = require('node:assert/strict');
const H = require('./harness');

assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(H.APP_URL).hostname), 'Use a local app with the offline fixture');
const action = (page, name) => page.locator('#sqPostGame [data-do="' + name + '"]:visible');
const click = (page, name) => action(page, name).click();

// As in SC-068, wrap the fixture transport before the real client captures fetch.
// Retain the real reservation, frozen payload, retry queue and receipt handling.
async function watchSaves(page) {
  await page.addInitScript(() => {
    const probe = window.winProbe = { attempts: [], reservations: [] };
    let factory;
    Object.defineProperty(window, 'createSc004Client', {
      configurable: true,
      set(value) { factory = value; },
      get() {
        return options => {
          const forward = options.fetchImpl || window.fetch;
          return factory({ ...options, async fetchImpl(url, init) {
            if (String(url) !== 'https://sc004-ui-fixture.invalid/functions/v1/sq-match-control')
              return forward(url, init);
            const request = JSON.parse(init.body);
            if (request.action === 'reserve_game') probe.reservations.push(request.body.game_number);
            if (request.action !== 'complete_game') return forward(url, init);
            probe.attempts.push(request);
            if (probe.attempts.length === 1) {
              await new Promise(resolve => { probe.release = resolve; });
              delete probe.release;
            }
            const receipt = await forward(url, init);
            if (probe.dropNext) {
              probe.dropNext = false;
              throw new TypeError('Offline fixture dropped the accepted response');
            }
            return receipt;
          } });
        };
      },
    });
  });
}

async function start(page, {practice = false, mixed = false} = {}) {
  const started = await page.evaluate(async ({practice, mixed}) => {
    state.players = ['Alpha', 'Bravo'].map(name => practice
      ? { name, type:'guest' } : { name, id:crypto.randomUUID() });
    if (!practice) setSavedPlayers(state.players.map(p => ({ ...p, _src:'cloud-cache' })));
    if (mixed) state.players.push({name:'Casey', type:'guest'});
    assignUniqueColors(state.players);
    window.__sqSelectedMode = practice ? 'practice' : 'match';
    Object.assign(state.match, {
      mode:window.__sqSelectedMode,
      targetWins:practice ? 1 : 2, forcePractice:practice, wins:state.players.map(() => 0),
      ...(practice ? { practiceType:'classic' } : { gameFormat:'match_play', gameVariant:'classic', autoRotateOrder:true }),
    });
    return startNewGame(true);
  }, {practice, mixed});
  assert.equal(started, true, 'offline game preparation failed');
  await page.waitForFunction(() => document.body.dataset.page === 'game' &&
    !state.finished && !state.gameAwarded && !state.__sqStartPending && SQ_GAMEPLAY.canThrow());
  await page.locator('#gameLoadOverlay').waitFor({ state:'hidden' });
}

async function toLastDart(page, tied) {
  const before = await page.evaluate(tied => {
    // Alpha T10+D10 vs Bravo S10+S15+B25 ties 50–50. Bravo wins two rounds to one.
    // After AUTO rotation Bravo leads 60–0 before Alpha throws the final Outer Bull.
    for (let n = 0; n < 83; n++) {
      const { currentPlayer:p, currentRound:r, currentDart:d } = state;
      let kind = 'Miss';
      if (p === 0 && r === 0 && d < 2) kind = tied && d === 1 ? 'D' : 'T';
      if (tied && p === 1 && (r === 0 || r === 5) && d === 0) kind = 'S';
      recordThrow({kind});
    }
    return [state.__sqClassicCountback, state.history.length, state.currentRound, state.currentPlayer,
      state.currentDart, state.finished, totalScoreForPlayer(0), totalScoreForPlayer(1)];
  }, tied);
  assert.deepEqual(before, [13,83,13,1,2,false,...(tied ? [50,25] : [60,0])]);
}

async function finish(page, tied, expectedWinner = 'Bravo') {
  const [attempts, seats] = await page.evaluate(() => [winProbe.attempts.length, state.players.length]);
  await page.locator('#pad .dtBullBtn:not(.inner):visible').click();
  const mini = page.locator('section#sqMiniWin');
  await mini.locator('.impact').waitFor({state:'visible'});
  const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) assert.equal(await mini.locator('video').count(), 0);
  else assert.equal(await mini.locator('video').getAttribute('src'), './assets/finish/game-win.mp4');
  assert.equal(await mini.locator('.miniTotal').evaluate(el => el.firstChild.textContent), tied ? '50' : seats === 3 ? '25' : '60');
  assert.equal((await mini.locator('.miniCopy strong').textContent()).trim().toLowerCase(), expectedWinner.toLowerCase());
  assert.match(await mini.locator('[data-do=complete]').innerText(), /complete game/i);
  assert.equal(await page.locator('.sq-decider-backdrop, .sq-shootoutcomplete-backdrop').count(), 0);
  const result = await page.evaluate(() => ({
    page:document.body.dataset.page, darts:state.history.length, final:state.score.at(-1)[13].darts[2].points,
    finished:state.finished, award:state.gameAwarded, frozen:!!state.__sqCompletionSnapshot,
    criterion:state._decider?.criterion ?? null, winner:state._decider?.winner ?? null,
    attempts:winProbe.attempts.length,
  }));
  assert.deepEqual(result, {
    page:'game', darts:42*seats, final:25, finished:true,
    award:false, frozen:false, attempts,
    criterion:tied ? 'Rounds won' : null, winner:tied ? 1 : null,
  });
  if (tied) assert.match(await mini.innerText(), /countback/i);
}

async function confirmation(page, last, cancel = false) {
  const before = await page.evaluate(() => winProbe.attempts.length);
  await click(page, 'complete');
  const dialog = page.locator('#sqConfirm');
  await dialog.waitFor({ state:'visible' });
  assert.equal(await dialog.locator('#question').textContent(), 'Are you sure?');
  assert.equal(await dialog.locator('#consequence').textContent(), 'This will complete the ' + (last ? 'match.' : 'game.'));
  assert.equal(await dialog.locator('[data-do=cancel]').textContent(), 'No');
  assert.equal(await dialog.locator('[data-do=confirm]').textContent(), 'Yes');
  assert.equal(await page.evaluate(() => winProbe.attempts.length), before);
  await dialog.locator(cancel ? '[data-do=cancel]' : '[data-do=confirm]').click();
  await dialog.waitFor({ state:'hidden' });
  if (cancel) {
    await action(page, 'complete').waitFor({ state:'visible' });
    assert.deepEqual(await page.evaluate(() => [
      state.finished, state.gameAwarded, !!state.__sqCompletionSnapshot, winProbe.attempts.length,
    ]), [true,false,false,before]);
  }
}

async function result(page, winner, {last = false, tied = false} = {}) {
  await page.locator('#sqPostGame[data-screen=result] .gameNav').waitFor({ state:'visible' });
  assert.equal(await page.evaluate(() => state.gameAwarded &&
    state.__sqAcceptedGameReceipt?.game_id === state.__sqGameControl?.game_id), true);
  assert.equal(await action(page, 'undo').count(), 0);
  assert.equal(await action(page, 'complete').count(), 0);
  const hero = page.locator('#sqPostGame .hero');
  assert.match(await hero.innerText(), last ? /match winner/i : /game winner/i);
  assert.equal((await hero.locator('h1').innerText()).trim().toLowerCase(), winner.toLowerCase());
  if (tied) {
    assert.match(await hero.innerText(), /countback/i);
    assert.match(await page.locator('#sqPostGame .banner').innerText(), /rounds won/i);
  }
}

async function rewards(page, last) {
  await click(page, 'scorecard');
  assert.equal(await page.locator('#sqPostGame tbody tr').count(), 15, '14 Classic rounds and a total row');
  assert.deepEqual(await page.locator('#sqPostGame tbody tr.gold td').allTextContents(),
    last ? ['Total','60','25'] : ['Total','50','50']);
  for (const step of ['scorecard','xp','achievements','rewards']) await click(page, step);
  if (last) {
    await click(page, 'winner');
    await click(page, 'skip');
    assert.match(await page.locator('#sqPostGame .ribbon h1').innerText(), /Bravo/i);
    assert.deepEqual(await page.locator('#sqPostGame .stageScores b').allTextContents(), ['2','0']);
  } else {
    assert.equal(await action(page, 'winner').count(), 0);
  }
  await action(page, 'standings').waitFor({ state:'visible' });
}

async function checkSave(page, number, winner, totals) {
  await page.waitForFunction(() => state.gameAwarded && !!state.__sqAcceptedGameReceipt);
  const result = await page.evaluate(() => {
    const { attempts, reservations } = winProbe;
    const { game_id, totals, winner_indexes, state:payload } = attempts.at(-1).body;
    return {
      requests:attempts.length, reservations, totals, winners:winner_indexes,
      accepted:game_id === state.__sqAcceptedGameReceipt.game_id &&
        game_id === state.__sqGameControl.game_id && game_id === state.match.history.at(-1).game_id,
      boardMatches:JSON.stringify(payload.board) === JSON.stringify(state.match.history.at(-1).board),
      wins:state.match.wins, games:state.match.history.length, next:state.match.gameNumber,
      gameLog:winProbe.games, matches:winProbe.matches.length,
      completed:state.match.completedLogged,
    };
  });
  const last = number === 2;
  assert.deepEqual(result, {
    requests:number, reservations:last ? [1,2] : [1], totals, winners:[winner],
    accepted:true, boardMatches:true, wins:last ? [2,0] : [0,1], games:number, next:number+1,
    gameLog:last ? [[1],[0]] : [[1]], matches:last ? 1 : 0, completed:last,
  });
}

async function classic(page) {
  await start(page);
  await toLastDart(page, true);
  await finish(page, true);
  // Hold beyond the old 1660 ms automatic handoff. Only the player may advance.
  await page.waitForTimeout(2050);
  assert.equal(await action(page, 'complete').isVisible(), true);
  assert.equal(await page.locator('#sqPostGame .gameNav:visible').count(), 0);
  await click(page, 'scorecard');
  assert.deepEqual(await page.locator('#sqPostGame tbody tr.gold td').allTextContents(), ['Total','50','50']);
  assert.deepEqual(await page.locator('#sqPostGame .gameNav button').allTextContents(), ['‹ Back']);
  await click(page, 'scorecard');
  assert.equal(await page.locator('#sqMiniWin .held.impact').count(), 1, 'Returning from round scores keeps the winner visible without replaying');
  await confirmation(page, false, true);
  await click(page, 'undo');
  await page.locator('#sqPostGame').waitFor({ state:'detached' });
  assert.deepEqual(await page.evaluate(() => [
    state.finished, state.history.length, state.currentRound, state.currentPlayer, state.currentDart,
    state.score[1][13].darts[2], state._decider, totalScoreForPlayer(1), winProbe.attempts.length,
  ]), [false,83,13,1,2,null,null,25,0], 'Undo must restore the last Bull before a save');
  await finish(page, true);
  await confirmation(page, false);
  await page.waitForFunction(() => !!winProbe.release);
  assert.equal(await page.locator('#sqPostGame .gameNav:visible').count(), 0);
  assert.equal(await action(page, 'xp').count(), 0);
  assert.deepEqual(await page.evaluate(() => {
    // Even a stale input while awaiting acceptance cannot mutate the frozen game.
    undo();
    awardAndShowLeaderboard();
    return [state.history.length, state.finished, !!state.__sqCompletionSnapshot, state.gameAwarded,
      state.match.wins, state.match.history.length, winProbe.games.length, winProbe.matches.length];
  }), [84,true,true,false,[0,0],0,0,0]);
  await page.evaluate(() => winProbe.release());
  await result(page, 'Bravo', {tied:true});
  await checkSave(page, 1, 1, [50,50]);
  await rewards(page, false);
  await click(page, 'standings');
  await checkSave(page, 1, 1, [50,50]);
  await click(page, 'nextGame');
  await page.waitForFunction(() => document.body.dataset.page === 'game' &&
    !state.finished && !state.gameAwarded && !state.__sqStartPending && SQ_GAMEPLAY.canThrow());
  await page.locator('#gameLoadOverlay').waitFor({ state:'hidden' });
  await toLastDart(page, false);
  assert.deepEqual(await page.evaluate(() => [
    state.players.map(p => p.name), state.match.wins, state.match.history[0].countback.winner,
    state.match.history[0].board[0][13].roundTotal, !!state.__sqAcceptedGameReceipt,
  ]), [['Bravo','Alpha'],[1,0],0,25,false], 'AUTO rotation must preserve winner and board identity');
  await finish(page, false);
  await confirmation(page, true, true);
  await confirmation(page, true);
  await result(page, 'Bravo', {last:true});
  await checkSave(page, 2, 0, [60,25]);
  await rewards(page, true);
  await click(page, 'standings');
  await checkSave(page, 2, 0, [60,25]);
  await click(page, 'history');
  await click(page, 'game-0');
  const summary = await page.locator('#sqPostGame .matchSummary').innerText();
  assert.match(summary, /Bravo/i);
  assert.match(summary, /countback.*rounds won/i);
  assert.deepEqual(await page.locator('#sqPostGame tbody tr').nth(13).locator('td').allTextContents(), ['Bull','25','0']);
  await click(page, 'history');
  await click(page, 'standings');
  await click(page, 'endMatch');
  await page.locator('.sq-endmatch-no').click();
  await checkSave(page, 2, 0, [60,25]);
  await click(page, 'endMatch');
  await page.locator('.sq-endmatch-yes').click();
  await page.waitForFunction(() => document.body.dataset.page === 'details' && !state.players.length);
  assert.deepEqual(await page.evaluate(() => [
    state.match.history.length, winProbe.games.length, winProbe.matches.length, winProbe.matches[0],
    winProbe.attempts.length, new Set(winProbe.attempts.map(a => a.body.game_id)).size,
  ]), [0,2,1,[2,0],2,2]);
  console.log('PASS Classic countback, persistent winner, pre-save rounds, game and match confirmation/cancellation, final Bull Undo/rethrow, delayed acceptance, AUTO rotation, match winner, two saves and one match log');
}

async function retryPractice(page) {
  await start(page, {practice:true});
  await toLastDart(page, false);
  await finish(page, false, 'Alpha');
  await page.evaluate(() => { winProbe.dropNext = true; });
  await confirmation(page, true);
  await action(page, 'retry').waitFor({ state:'visible' });
  assert.equal(await action(page, 'undo').count(), 0);
  assert.equal(await action(page, 'winner').count(), 0);
  assert.deepEqual(await page.evaluate(() => [
    state.finished, state.gameAwarded, state.history.length, !!state.__sqCompletionSnapshot,
    !!state.__sqAcceptedGameReceipt, state.match.history.length, state.match.wins,
    winProbe.games.length, winProbe.matches.length, winProbe.attempts.length,
  ]), [true,false,84,true,false,0,[0,0],2,1,3]);
  await click(page, 'retry');
  await page.waitForFunction(() => state.gameAwarded && !!state.__sqAcceptedGameReceipt);
  const accepted = await page.evaluate(() => {
    const [first, retry] = winProbe.attempts.slice(2);
    return [winProbe.attempts.length, first.body.state.mode, first.request_id === retry.request_id,
      JSON.stringify(first.body) === JSON.stringify(retry.body), retry.body.game_id === state.__sqAcceptedGameReceipt.game_id,
      state.match.history.length, winProbe.games.length];
  });
  assert.deepEqual(accepted, [4,'practice',true,true,true,1,3], 'Retry must use the original frozen game and request ID');
  await result(page, 'Alpha', {last:true});
  for (const step of ['xp','achievements','rewards'])
    assert.equal(await action(page, step).count(), 0, 'Unexpected Practice step: ' + step);
  await click(page, 'winner');
  await click(page, 'skip');
  assert.match(await page.locator('#sqPostGame .ribbon h1').innerText(), /Alpha/i);
  await click(page, 'standings');
  await action(page, 'endMatch').waitFor({ state:'visible' });
  assert.equal(await page.evaluate(() => winProbe.attempts.length), 4);
  await click(page, 'endMatch');
  await page.locator('.sq-endmatch-yes').click();
  await page.waitForFunction(() => document.body.dataset.page === 'details' && !state.players.length);
  console.log('PASS Practice skips rewards, accepted response loss, identical retry and one award');
}

async function mixedRoster(page) {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await start(page, {mixed:true});
  assert.equal(await page.evaluate(() => {
    for (let i=0; i<125; i++) recordThrow({kind:'Miss'});
    return state.__sqGameControl.mode;
  }), 'official');
  await finish(page, false, 'Casey');
  await confirmation(page, false);
  await result(page, 'Casey');
  assert.equal(await page.evaluate(() => winProbe.attempts.length), 5);
  for (const step of ['xp','achievements','rewards']) {
    await click(page, step);
    await action(page, 'pick0').waitFor({ state:'visible' });
    assert.match(await action(page, 'pick0').innerText(), /Alpha/i);
    assert.match(await action(page, 'pick1').innerText(), /Bravo/i);
    assert.equal(await action(page, 'pick2').count(), 0, 'Guest winner cannot earn ' + step);
  }
  await click(page, 'standings');
  await action(page, 'nextGame').waitFor({ state:'visible' });
  assert.deepEqual(await page.evaluate(() => [
    winProbe.attempts.length, state.match.wins, winProbe.attempts.at(-1).body.winner_indexes,
    winProbe.attempts.at(-1).body.state.players[2].id,
  ]), [5,[0,0,1],[2],null]);
  console.log('PASS reduced motion keeps confirmation, mixed Official roster credits the guest win and limits rewards to registered players');
}

(async () => {
  const { page, browser, consoleErrs } = await H.launch({width:390,height:844}, {emptyCloudReads:true});
  try {
    page.on('console', m => { if (m.text().includes('[Finish]')) console.warn(m.text()); });
    page.setDefaultNavigationTimeout(45000);
    await watchSaves(page);
    await H.boot(page);
    // cloud.js disables legacy local logs. Count award notifications without
    // replacing their behaviour or mistaking browser storage for acceptance.
    await page.evaluate(() => {
      const game = logCompletedGame, match = logCompletedMatch;
      winProbe.games = []; winProbe.matches = [];
      window.logCompletedGame = function(...args) {
        winProbe.games.push(args[1].slice());
        return game.apply(this, args);
      };
      window.logCompletedMatch = function(...args) {
        winProbe.matches.push(state.match.wins.slice());
        return match.apply(this, args);
      };
    });
    console.log('Booted offline match fixture');
    await classic(page);
    await retryPractice(page);
    await mixedRoster(page);
    assert.deepEqual(consoleErrs.filter(e => e.startsWith('pageerror:')), []);
  } catch (error) {
    console.error(await page.evaluate(() => ({
      turn:[state.currentRound,state.currentPlayer,state.currentDart,state.history.length,state.finished],
      post:typeof window.__sqFinish,
      result:document.querySelector('#sqPostGame')?.shadowRoot?.querySelector('.shell')?.innerText.slice(-320),
      visible:document.body.innerText.slice(-360),
      page: document.body.dataset.page, screen: document.querySelector('#sqPostGame')?.dataset.screen,
      notice: document.querySelector('#sqSecurityStatus')?.innerText,
      attempts: window.winProbe?.attempts.length, reservations: window.winProbe?.reservations,
    })).catch(() => 'Unavailable page'), consoleErrs.filter(e => e.startsWith('pageerror:')));
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
