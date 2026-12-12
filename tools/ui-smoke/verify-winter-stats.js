// Exercise the real shared mode selectors against offline data, including shared and mode-specific views.
const assert = require('node:assert/strict');
const H = require('./harness');
const league = require('./league-fixture');
const players = require('./pstats-fixture');

(async () => {
  const { browser, page, ctx } = await H.launch({ width:390, height:844 }, { emptyCloudReads:true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (request.resourceType() === 'script' && url.origin === new URL(H.APP_URL).origin) {
      errors.push('Script did not load ' + url.pathname);
    }
  });
  const winter = async expected => {
    const actual = await page.evaluate(() => {
      const root = document.documentElement;
      return root.hasAttribute('data-winter') ? root.dataset.winterScene || 'unexpected' : null;
    });
    assert.equal(actual, expected);
  };
  const modal = page.locator('body > .modal-backdrop[data-sq-stats-mode]').last();
  async function select(key, attr = 'data-mode') {
    const button = modal.locator('button[' + attr + '="' + key + '"]');
    await button.tap();
    assert.equal(await modal.getAttribute('data-sq-stats-mode'), key === 'official' ? 'official' : 'other');
    await winter('stats');
  }
  try {
    await ctx.routeWebSocket('**/*', socket => socket.close());
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await H.boot(page, { settle:750 });
    assert.deepEqual(errors, []);
    await league.install(page);
    await page.evaluate(() => openPlayerStatsSelect());
    await page.locator('.sq-player-stats-directory').waitFor();
    assert.equal(await modal.getAttribute('data-sq-stats-mode'), 'other');
    await winter('stats');
    await page.locator('.sq-player-stats-directory [aria-label="Close"]').tap();
    await page.evaluate(() => openLeagueRankingsDialog());
    assert.equal(await modal.getAttribute('data-sq-stats-mode'), 'other');
    await winter('stats');
    await page.locator('#powerRankingsBtn').tap();
    await page.locator('.pw-pod.p1').waitFor();
    assert.equal(await page.locator('.pw-pod.p1 .pw-pod-name').textContent(), league.EXPECTED.power.podiumWinner);
    await winter('stats');
    await select('turbo');
    await select('official');
    await select('practice');
    await page.locator('.sq132-close').tap();
    await winter('home');

    for (const [open, args, alternate] of [
      ['openStreakLeagueDialog', ['dart', 'official'], 'classic'], // Practice in this view
      ['openLatestScoresDialog', ['official'], 'practice'],
      ['openTop50ScoresDialog', ['official'], 'turbo'],
      ['openRoundHighScoresDialog', ['official'], 'turbo'],
      ['openHighScoreLeagueDialog', ['official'], 'turbo'],
    ]) {
      console.log('Checking', open);
      await page.evaluate(([name, args]) => window[name](...args), [open, args]);
      await winter('stats');
      await select(alternate);
      await select('official');
      if (open === 'openHighScoreLeagueDialog') {
        await modal.locator('.hs-record.hs-scorecard-trigger').tap();
        await modal.locator('.hs-scorecard').waitFor();
        await winter('stats');
        await modal.locator('.modal-footer button').first().tap();
        await modal.locator('.hs-scorecard').waitFor({ state:'detached' });
        await winter('stats');
      }
      await page.keyboard.press('Escape');
      await winter('home');
    }
    await page.evaluate(() => openPremierLeagueDialog());
    await winter('stats');
    await page.locator('.sq136-close').tap();
    await winter('home');
    await players.install(page);
    await page.evaluate(() => openPlayerLatestMatchesDialog('Alex S', 'practice'));
    await winter('stats');
    await select('official');
    await select('practice');
    await modal.locator('[data-action="back"]').tap();
    await page.locator('.sq-player-stats-hub .pp-hero').waitFor();
    await winter('stats');
    await page.locator('.sq-player-stats-hub .menu-row').filter({ hasText:'Progression' }).tap();
    await page.locator('.sq-progression-mode-toggle').waitFor();
    await winter('stats');
    await select('turbo', 'data-progression-mode');
    await select('official', 'data-progression-mode');
    await modal.locator('.ms2-back').tap();
    await page.locator('.sq-player-stats-hub .pp-hero').waitFor();
    await winter('stats');
    await page.locator('.sq-player-stats-hub .menu-row').filter({ hasText:'Practice Stats' }).tap();
    await page.locator('.trs-head').waitFor();
    assert.equal(await modal.getAttribute('data-sq-stats-mode'), 'other');
    await winter('stats');

    // Switching statistics must preserve the underlying Practice game.
    await H.boot(page, { settle:750 });
    await page.evaluate(async () => {
      state = JSON.parse(JSON.stringify(baseState));
      state.players = [{name:'Alpha',initials:'A'}, {name:'Beta',initials:'B'}];
      assignUniqueColors(state.players);
      state.match = {gameNumber:1,targetWins:3,wins:[0,0],history:[],mode:'practice',forcePractice:true};
      await startNewGame(true);
    });
    await page.waitForFunction(() => document.body.dataset.page === 'game' && SQ_GAMEPLAY.canThrow());
    assert.equal(await page.evaluate(() => __sqComputeGameMode()), 'practice');
    await winter('live');
    assert.deepEqual(errors, []);
    await league.install(page);
    await page.evaluate(() => openPowerRankingsDialog('official'));
    await page.locator('.pw-pod.p1').waitFor();
    assert.equal(await modal.getAttribute('data-sq-stats-mode'), 'official');
    await winter('stats');
    await page.locator('.sq132-close').tap();
    await winter('live');
    assert.equal(await page.evaluate(() => __sqComputeGameMode()), 'practice');
    assert.deepEqual(errors, []);
    console.log('PASS Winter Arcade rankings, scorecard, profile, progression and alternate modes');
  } catch (error) {
    console.error(await page.evaluate(() => ({
      page:document.body.dataset.page, scene:document.documentElement.dataset.winterScene,
      dialogs:[...document.querySelectorAll('body > .modal-backdrop:not(.hidden)')].map(m => [m.className, m.dataset.sqStatsMode, m.hidden, m.style.display])
    })));
    throw error;
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
