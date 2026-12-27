// Offline projection checks. Run with node tools/ui-smoke/verify-postgame-rewards.mjs.
// The production detector, award catalogue, countback and XP projector run against
// synthetic boards. The fixture supplies only local read results and a style host.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, after } from 'node:test';
import vm from 'node:vm';
import { installXpBreakdown } from '../../src/live-game/xp-breakdown.mjs';
import { patchAchievementDetector } from '../../src/live-game/postgame-hotfix.mjs';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const modals = read('src/ui/modals.js');
const stateSource = read('src/app/state.js');
const rounds = read('src/app/router-ui.js').match(/^const ROUNDS = .*$/m)[0];

function section(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, 'Missing production section ' + start);
  return source.slice(from, to);
}

const catalogue = new vm.Script([
  section(modals, 'const SQ_XP = {', 'window.SQ_XP = SQ_XP;'),
  section(modals, 'const SQ_ACH = {', 'window.SQ_ACH = SQ_ACH;'),
  section(modals, 'SQ_ACH.MILESTONES =', '// Everyone who has earned a given trophy'),
  'window.SQ_XP = SQ_XP; window.SQ_ACH = SQ_ACH;'
].join('\n'));
const resolve = new vm.Script([
  rounds,
  section(stateSource, 'function __sqClassicCountbackGame()', 'function openGameCompleteDialog()'),
  'unresolvedDrawPlayers()'
].join('\n'));

const original = { window:globalThis.window, document:globalThis.document };
after(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
});

function fixture({ offline = false, missingXp = false, shadow = false, history = [] } = {}) {
  let reads = 0;
  const host = {
    __sqGcXpReveal() {},
    __sqComputeGameMode:() => 'official',
    __sqIsVsShadowRuntime:() => shadow,
  };
  globalThis.window = host;
  globalThis.document = { getElementById:() => ({}) };
  catalogue.runInNewContext({ window:host });
  host.SQ_XP.forName = async name => {
    reads++;
    return missingXp ? null : { name, total_xp:2100, misfire_xp:-3 };
  };
  host.SQ_ACH.detectGame = () => { throw new Error('Expected the installed game detector'); };
  assert.ok(patchAchievementDetector(host));
  assert.ok(installXpBreakdown(host));

  function project(st) {
    host.__sqComputeGameMode = () => st.gameMode;
    host.sb = {
      from(table) {
        const best = st.players.map(p => ({ player_id:p.id, player_name:p.name, best_score:303 }));
        return {
          data:table === 'v_player_best_official_ranked' ? best : table === 'v_player_game_scores_official_clean' ? history : [],
          error:offline ? { message:'fixture read unavailable' } : null,
          select() { return this; }, order() { return this; },
          limit() { return this; }, in() { return this; },
        };
      }
    };
    return host.__sqSc038StartXpPrefetch(st);
  }
  return { project, host, reads:() => reads };
}

function board(...hits) {
  const rows = Array.from({ length:14 }, () => ({
    roundTotal:0,
    darts:Array.from({ length:3 }, () => ({ kind:'Miss', points:0 })),
  }));
  for (const hit of hits) {
    const kind = hit[0], target = Number(hit.slice(1));
    const row = rows[kind === 'B' ? 13 : target - 10];
    const index = row.darts.findIndex(d => d.kind === 'Miss');
    assert.ok(index >= 0, 'Three darts per round');
    const points = target * { S:1, D:2, T:3, B:1 }[kind];
    row.darts[index] = kind === 'B'
      ? { kind, points, bull:points === 50 ? 'Inner' : 'Outer' }
      : { kind, points, sector:target };
    row.roundTotal += points;
  }
  return rows;
}

// Both finish on 125. Bob wins two rounds outright and Alice wins one.
// The game also completes a comeback from 0–2 in a first-to-three match.
function game(count = 2) {
  const players = ['Alice', 'Bob', 'Chen', 'Dana', 'Evan'].slice(0, count).map((name, index) => ({
    name, id:'01111222-32cc-4786-a761-0520290d0f4' + index,
  }));
  const score = [
    board('T10', 'S20', 'B25', 'B25', 'B25'),
    board('S11', 'S19', 'S20', 'B25', 'B25', 'B25'),
  ];
  if (count > 2) score.push(structuredClone(score[0]));
  while (score.length < count) score.push(board('S10'));
  const history = [[130,110], [150,110], [95,165], [90,170]].map(totals => ({
    totals:[...totals, ...Array(count - 2).fill(10)],
  }));
  return {
    players, score, finished:true, gameAwarded:false,
    mode:'official', gameMode:'official', __gameToken:8, __sqClassicCountback:13,
    match:{ id:'fixture', gameNumber:5, wins:[2,2,...Array(count - 2).fill(0)], targetWins:3, history },
  };
}

function finalise(st) {
  st._decider = null;
  resolve.runInNewContext({
    state:st,
    __sqComputeGameMode:() => st.gameMode,
    totalScoreForPlayer:i => st.score[i].reduce((sum, row) => sum + row.roundTotal, 0),
  });
  return st;
}

const winners = rows => rows.filter(r => r.won).map(r => r.index);
const recipients = (rows, label) => rows.filter(r => r.base.some(e => e.label === label)).map(r => r.index);
const earns = (rows, code) => rows.filter(r => r.positive.some(e => e.code === code)).map(r => r.index);

for (const count of [2,3,4,5]) {
  test(count + ' players · exactly one countback winner, game and match bonus', async () => {
    const st = finalise(game(count));
    assert.equal(st._decider.criterion, 'Rounds won');
    assert.equal(st._decider.winner, 1);
    const before = JSON.stringify(st);
    const fx = fixture();
    const rows = await fx.project(st);
    assert.equal(JSON.stringify(st), before, 'Projection must not mutate the completed game');
    assert.deepEqual(winners(rows), [1]);
    assert.deepEqual(recipients(rows, 'WIN'), [1]);
    assert.deepEqual(recipients(rows, 'MATCH WIN'), [1]);
    assert.equal(rows[0].base.find(e => e.label === 'WIN').xp, 50);
    assert.equal(rows[0].base.find(e => e.label === 'MATCH WIN').xp, 150);
    assert.deepEqual(earns(rows, 'champion'), [1]);
    assert.deepEqual(earns(rows, 'reverse_sweep'), [1]);
    assert.deepEqual(earns(rows, 'clutch'), [1]);
    assert.deepEqual(earns(rows, 'iceman'), []);
    assert.deepEqual(earns(rows, 'score_100'), [], 'Previous best already exceeds 100');
    for (const row of rows) {
      assert.equal(row.pre, 2100);
      assert.equal(row.hasBaseline, true);
      const sum = items => items.reduce((acc, item) => acc + item.xp, 0);
      assert.equal(row.netXp, sum(row.base) + sum(row.positive) + row.penalty);
      assert.equal(row.post, row.pre + row.netXp);
    }
    assert.equal(await fx.project(st), rows);
    assert.equal(fx.reads(), count, 'Reopening rewards must reuse the same projection');
  });
}

for (const [a, b, index, criterion] of [
  [board('S10','S10','S10'), board('T10'), 1, 'Trebles'],
  [board('D10'), board('S10','S10'), 0, 'Doubles'],
  [board('S10','S20'), board('S10','S10','S10'), 1, 'Best round'],
  [board('S10'), board('S10'), 0, 'Bull order'],
]) {
  test(criterion + ' · projected bonuses use the final resolution', async () => {
    const st = finalise({ ...game(), score:[a,b] });
    const rows = await fixture().project(st);
    assert.equal(st._decider.criterion, criterion);
    assert.deepEqual(winners(rows), [index]);
    assert.deepEqual(recipients(rows, 'WIN'), [index]);
    assert.deepEqual(recipients(rows, 'MATCH WIN'), [index]);
  });
}

// Game Rules §16 includes wins at a zero-point margin.
for (const [margin, opponent] of [[0,board('S10')], [1,board('S11')], [10,board('S20')], [11,board('S10','S11')]]) {
  test('Photo Finish · ' + margin + ' point margin', async () => {
    const rows = await fixture().project(finalise({ ...game(), score:[board('S10'), opponent] }));
    assert.deepEqual(earns(rows, 'photo_finish'), margin === 0 ? [0] : margin <= 10 ? [1] : []);
    if (margin <= 10) assert.equal(rows[0].positive.find(e => e.code === 'photo_finish').xp, 20);
  });
}

test('An earlier win on countback contributes to Champion and Reverse Sweep', async () => {
  const st = finalise(game());
  st.match.history[3] = { totals:[125,125], countback:{ ...st._decider, gameToken:7 }, gameToken:7 };
  st.score[1] = board('S11','S19','S20','B25','B25','B50');
  const rows = await fixture().project(finalise(st));
  assert.deepEqual(winners(rows), [1]);
  assert.deepEqual(earns(rows, 'champion'), [1]);
  assert.deepEqual(earns(rows, 'reverse_sweep'), [1]);
});

test('Clean sweep completed by countback', async () => {
  const st = finalise(game());
  st.match.wins = [0,2];
  st.match.history = st.match.history.slice(2);
  const rows = await fixture().project(st);
  assert.deepEqual(earns(rows, 'clean_sweep'), [1]);
  assert.deepEqual(earns(rows, 'champion'), [1]);
  assert.deepEqual(earns(rows, 'reverse_sweep'), []);
});

for (const targetWins of [1,3]) {
  test('No bonus for ' + (targetWins === 1 ? 'single game' : 'unfinished match'), async () => {
    const st = finalise(game());
    st.match = { targetWins, wins:[0,0], history:[] };
    const rows = await fixture().project(st);
    assert.deepEqual(winners(rows), [1]);
    assert.deepEqual(recipients(rows, 'MATCH WIN'), []);
    assert.deepEqual(earns(rows, 'champion'), []);
  });
}

// Supabase scores Wooden Spoon from a unique minimum, independent of
// the win decided by countback. Exercise both current and previous ties.
for (const tiedGame of [0,1,4,5]) {
  test('Wooden Spoon requires five sole lows · tied game ' + (tiedGame || 'none'), async () => {
    const st = game();
    st.match.targetWins = 5;
    st.match.wins = [0,4];
    st.match.history = [1,2,3,4].map(n => ({
      game_id:'g'+n, totals:[125,n === tiedGame ? 125 : 150],
      ...(n === tiedGame ? {countback:{winner:1}} : {}),
    }));
    const history = st.match.history.slice().reverse().flatMap(g =>
      st.players.map((player,i) => ({
        game_id:g.game_id, player_id:player.id, player_name:player.name, score:g.totals[i],
      })));
    if (tiedGame !== 5) st.score[1] = board('S11','S19','S20','B50','B25','B25');
    const rows = await fixture({history}).project(finalise(st));
    assert.deepEqual(winners(rows), [1]);
    assert.deepEqual(recipients(rows, 'WIN'), [1]);
    const spoons = rows.flatMap(r => r.negative.filter(e => e.code === 'wooden_spoon').map(e => [r.index,e.penalty]));
    assert.deepEqual(spoons, tiedGame ? [] : [[0,-3]]);
  });
}

test('Undo during a pending read keeps old and new boards separate', async () => {
  const st = finalise(game());
  const fx = fixture();
  const first = fx.project(st);
  st.score[1] = board('S11','S19','S20','B25','B25');
  const second = fx.project(finalise(st));
  assert.deepEqual(winners(await first), [1]);
  const changed = await second;
  assert.deepEqual(winners(changed), [0]);
  assert.deepEqual(recipients(changed, 'MATCH WIN'), [0]);
  assert.deepEqual(earns(changed, 'reverse_sweep'), []);
  assert.equal(await fx.project(st), changed);
});

test('A same-score rethrow with Bounce Out refreshes detailed events', async () => {
  const st = finalise(game());
  const fx = fixture();
  await fx.project(st);
  st.score[1][12].darts[1].bounceOut = true;
  const rows = await fx.project(st);
  assert.equal(rows[0].negative.some(e => e.code === 'bounce_out'), true);
});

for (const mode of ['practice','turbo','training','shadow']) {
  test(mode + ' · never projects ranked XP', async () => {
    const fx = fixture({ shadow:mode === 'shadow' });
    assert.equal(await fx.project({ ...game(), mode, gameMode:mode }), null);
    assert.equal(fx.reads(), 0);
  });
}

test('Unavailable lifetime XP and PB do not imply a new player or a milestone', async () => {
  const rows = await fixture({ offline:true, missingXp:true }).project(finalise(game()));
  assert.ok(rows.every(row => !row.hasBaseline && !row.historyAvailable && row.bestRows === null));
  assert.deepEqual(earns(rows, 'score_100'), []);
});
