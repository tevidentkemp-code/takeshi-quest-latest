// The existing primary game is the sole writer. This adapter projects only
// the current throwpad position and invokes the same synchronous handlers
// used by local input. The relay cannot set scores or complete a game.
import '../../assets/scorer/transport.js';

const { token, loop, rpc } = window.SQScorerTransport;
const cache = 'sq.scorer.owner.v1';
let pair, panel, generation = 0, seq = 0, undoAction, skipAction;
let signature, lastEntry, revision, ack, online = false, paused = true;
let gesture, ackRevision, releaseLock;

// A duplicated tab may inherit sessionStorage. Only the original tab can
// consume commands, even while the game is hidden or between games.
function claim(match) {
  if (!navigator.locks?.request) return Promise.resolve(false);
  return new Promise(resolve => {
    navigator.locks.request('sq.scorer.' + match, { ifAvailable: true }, lock => {
      if (!lock) { resolve(false); return; }
      return new Promise(release => {
        resolve(release);
      });
    }).catch(() => resolve(false));
  });
}

function feedback(message) {
  document.getElementById('sqScorerFeedback')?.remove();
  const el = document.createElement('div');
  el.id = 'sqScorerFeedback';
  el.setAttribute('role', 'status');
  el.textContent = message;
  el.style.cssText = 'position:fixed;inset:calc(env(safe-area-inset-top) + 8px) auto auto 50%;transform:translateX(-50%);pointer-events:none;z-index:900000;white-space:nowrap;background:#101929;color:#fff;border:1px solid #ffa024;padding:8px 14px;font:600 13px system-ui;border-radius:20px';
  document.body.append(el);
  setTimeout(() => el.remove(), 1500);
}
const game = () => typeof state === 'undefined' ? null : state;
const matchId = () => game()?.__sqGameControl?.match_id;

function snapshot(allowMenu = false) {
  const st = game();
  if (!st || document.hidden || document.body.dataset.page !== 'game' ||
      st.finished || st.suddenDeath?.active || window.__sqInitialOrderApplying ||
      window.__sqThrowOrderRevealPending || window.__sqSkipInProgress ||
      document.querySelector('#gameLoadOverlay.isOn, .sq-throw-order-reveal') ||
      (st.__sqGameControl?.mode === 'turbo' && window.__sqTurboPreStartArmed && !window.__sqTurboPreStartReleased) ||
      Date.now() < Number(window.__sqMissX3BusyUntil || 0) ||
      !window.SQ_GAMEPLAY?.canThrow() ||
      (typeof __sqVsShadowCurrentPlayerIsShadow === 'function' && __sqVsShadowCurrentPlayerIsShadow())) return null;
  const modal = document.querySelector('.modal-backdrop:not(.hidden)');
  if (modal && !(allowMenu && modal === panel?.bd)) return null;
  const player = Number(st.currentPlayer), dart = Number(st.currentDart);
  const round = __sqLiveRoundView(st.currentRound, player).scoringRound;
  const def = ROUNDS[round];
  if (!def || !st.players?.[player] || dart < 0 || dart > 2) return null;
  const prior = st.score?.[player]?.[round]?.darts?.[dart - 1];
  const spec = prior && window.__sqQuickEntry.specFromDart(prior, def);
  const view = {
    game: st.__sqGameControl.game_id, player, round, dart,
    type: def.type, target: String(def.target ?? def.type),
    name: Array.from(getPlayerName(player) || 'Player ' + (player + 1)).slice(0, 80).join(''),
    previous: spec ? String(spec.kind ?? spec.sector ?? spec.bull) : null,
    undo: !!st.history?.length, skip: true
  };
  const last = st.history?.at(-1);
  const next = JSON.stringify([view, st.currentRound, st.history?.length, st.__gameToken,
    st.players.map(p => [p.id, p.name]), st.__sqCatchUp?.active]);
  if (signature !== next || lastEntry !== last || !revision) {
    signature = next;
    lastEntry = last;
    revision = crypto.randomUUID();
  }
  return { ...view, rev: revision };
}

function changed() {
  if (!pair) return;
  // Observe each mutation, including a throw followed by Undo between polls.
  const old = revision;
  try { if (!snapshot(!pair.paired)) revision = null; } catch { revision = null; }
  if (revision !== old || paused) wake();
}

// Protect the release of a local gesture that began before a remote commit.
document.addEventListener('pointerdown', e => {
  gesture = pair && e.target.closest?.('#pad button') ? { button: e.target.closest('button'), revision } : null;
}, true);
document.addEventListener('click', e => {
  const press = gesture;
  gesture = null;
  if (pair && press && e.detail && press.button === e.target.closest?.('button') && press.revision !== revision) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);

function processCommand(cmd, age) {
  const no = { id: cmd.id, ok: false, code: 'stale' };
  const current = snapshot();
  if (!current || !pair?.paired || matchId() !== pair.match || !Number.isFinite(age) ||
      age < 0 || age > 1500 || !['game', 'rev', 'player', 'round', 'dart'].every(k => cmd[k] === current[k])) return no;
  const { code, count } = cmd;
  if (!Number.isInteger(count) || count < 1 || current.dart + count > 3) return no;
  // No await between the final revision check and commit. Local events and
  // remote deliveries therefore serialize on the same browser event loop.
  if (code === 'Undo' && current.undo && count === 1) undoAction();
  else if (code === 'Skip' && current.skip && count === 1) skipAction();
  else {
    let input;
    if (code === 'Miss' || (code === 'BounceOut' && count === 1)) input = { kind: code };
    else if (current.type === 'number' && ['S','D','T'].includes(code)) input = { kind: code };
    else if (current.type === 'bull' && ['Inner','Outer'].includes(code) && count === 1) input = { bull: code };
    else if (['doubles','triples'].includes(current.type) && /^([1-9]|1[0-9]|20)$/.test(code) && count === 1) {
      input = { sector: Number(code) };
    } else return no;
    const result = window.__sqQuickEntry.commit(input, count);
    if (result.committed !== count) return { ...no, code: 'check_board' };
    if (code === 'BounceOut') {
      window.__sqDmdV2?.emit?.({ kind: 'BOUNCE_OUT' });
      window.__sqFlashBounceOutPad?.();
    }
  }
  if (snapshot()?.rev === current.rev) return { ...no, code: 'unchanged' };
  return { id: cmd.id, ok: true, code: 'accepted' };
}

function remember() {
  try {
    if (pair) sessionStorage.setItem(cache, JSON.stringify({
      match: pair.match, owner: pair.owner, paired: pair.paired, seq, ack
    }));
    else sessionStorage.removeItem(cache);
  } catch {}
}
function forget() {
  generation++;
  releaseLock?.();
  releaseLock = null;
  ack = pair = signature = lastEntry = revision = null;
  paused = true;
  online = false;
  remember();
}
function stop() {
  const old = pair;
  if (!old) return;
  // Stop consuming commands before waiting on the network. The relay also
  // checks slot, controller, completion and heartbeat on every operation.
  forget();
  void rpc('revoke', old.match, old.owner, {}, true).catch(() => {});
}
function body(view) {
  seq = Math.max(Date.now(), seq + 1);
  return { state: view, seq, ack };
}
function suspend() {
  generation++;
  paused = true;
  revision = null;
  if (!pair) return;
  if (document.hidden || !navigator.onLine) {
    if (navigator.onLine) void rpc('owner', pair.match, pair.owner, body(null), true).catch(() => {});
    remember();
  }
  wake();
}
const wake = loop(async () => {
  const session = pair;
  if (!session || document.hidden || !navigator.onLine) return null;
  const st = game();
  if (matchId() && matchId() !== session.match) { stop(); return null; }
  if (!matchId() || !st) return null;
  if (st.match?.completedLogged || (st.match?.__sqServerSingle && st.__sqAcceptedGameReceipt)) {
    stop();
    return null;
  }
  const latest = paused ? null : snapshot(!session.paired);
  // Never let queued taps chain across a correction made before the ACK.
  const intervened = ack?.ok && latest?.rev !== ackRevision;
  const view = intervened ? null : latest;
  const before = performance.now(), attempt = generation;
  const result = await rpc('owner', session.match, session.owner, body(view));
  if (attempt !== generation || session !== pair) return 0;
  if (!result.ok) {
    online = false;
    if (result.code === 'denied') {
      forget();
      if (panel?.body.isConnected) panel.body.textContent = 'Session expired. Reopen Secondary Scorer for a new code.';
      return null;
    }
    if (result.code === 'stale') { ack = null; revision = null; paused = true; remember(); }
    return result.code === 'rate' ? 1000 : 600;
  }
  if (ack) {
    ack = null;
    remember();
  }
  online = result.connected;
  const recovering = paused || intervened;
  paused = false;
  if (!session.paired && result.paired) {
    session.paired = true;
    remember();
    if (panel?.body.isConnected) panel.close();
    feedback('Secondary scorer connected');
    return 0;
  }
  if (result.command) {
    try {
      ack = processCommand(result.command, result.commandAgeMs + performance.now() - before);
      ackRevision = revision;
    } catch {
      ack = { id: result.command.id, ok: false, code: 'check_board' };
      revision = null;
    }
    // Persist only the decision through an ambiguous response or refresh.
    // An acknowledged or pending score is never executed a second time.
    remember();
    return 0;
  }
  return recovering ? 0 : !session.paired ? 320 : !view ? 450 : online ? 135 : 600;
}, () => {
  online = false;
  paused = true;
  revision = null;
});

function button(id, label, action) {
  const el = document.createElement('button');
  el.id = id;
  el.type = 'button';
  el.className = 'btn';
  el.textContent = label;
  el.onclick = action;
  return el;
}
export async function drawQR(canvas, link) {
  // The fragment stays on this device. No external QR/image service.
  const { qrcode } = await import('./vendor/qrcode-2.0.4.mjs');
  const code = qrcode(0, 'M');
  code.addData(link);
  code.make();
  const modules = code.getModuleCount();
  canvas.width = canvas.height = (modules + 8) * 6;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#030611';
  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      if (code.isDark(y, x)) ctx.fillRect((x + 4) * 6, (y + 4) * 6, 6, 6);
    }
  }
}
async function invite(m) {
  // Keep exclusive ownership while replacing the guest. Releasing and
  // immediately reclaiming a Web Lock races the browser's lock manager.
  const retained = pair && pair.match === matchId() ? releaseLock : null;
  if (retained) releaseLock = null;
  stop();
  panel = m;
  const version = ++generation;
  m.body.textContent = 'Creating a one-time code…';
  const match = matchId();
  const invitation = token(), owner = token();
  let acquired = retained;
  try {
    const view = snapshot(true);
    if (!view || !match) throw new Error();
    if (!acquired) acquired = await claim(match);
    if (!acquired || version !== generation || !m.body.isConnected) throw new Error();
    const client = await window.SQ_SECURITY.ready();
    const response = await client.inviteScorer(match, { owner, invite: invitation, state: view });
    if (!response.ok) throw new Error();
    if (version !== generation || !m.body.isConnected || match !== matchId()) {
      void rpc('revoke', match, owner, {}).catch(() => {});
      throw new Error();
    }
    releaseLock = acquired;
    pair = { match, owner, paired: false };
    paused = false;
    remember();
    wake();
    const url = new URL('assets/scorer/index.html', document.baseURI);
    url.hash = match + '.' + invitation;
    const canvas = document.createElement('canvas');
    canvas.id = 'sqScorerQR';
    canvas.setAttribute('aria-label', 'Scan with the second phone');
    canvas.style.cssText = 'width:min(100%,240px,37dvh);height:auto;margin:auto;border-radius:10px';
    const desc = document.createElement('div');
    desc.textContent = 'Scan with the second phone. Code expires in 2 minutes.';
    const link = document.createElement('input');
    link.id = 'sqScorerLink';
    link.readOnly = true;
    link.setAttribute('aria-label', 'One-time scoring link');
    link.value = url.href;
    link.style.cssText = 'width:100%;min-width:0;box-sizing:border-box;color:inherit;background:transparent;border:0;text-overflow:ellipsis;text-align:center;font-size:12px';
    const copy = button('sqScorerCopy', 'Copy Link', async () => {
      try { await navigator.clipboard.writeText(link.value); copy.textContent = 'Copied'; }
      catch { link.focus(); link.select(); link.setSelectionRange(0, link.value.length); copy.textContent = 'Select and copy link'; }
    });
    copy.classList.add('primary');
    m.body.replaceChildren(canvas, desc, copy, link);
    await drawQR(canvas, url.href).catch(() => { canvas.remove(); desc.textContent = 'Copy the one-time link to the second phone.'; });
  } catch {
    if (acquired && acquired !== releaseLock) acquired();
    if (!m.body.isConnected) return;
    m.body.textContent = 'Unable to pair. Check your connection and the live game.';
    m.body.append(button('sqScorerRetry', 'Try again', () => invite(m)));
  }
}
function open(m) {
  panel = m;
  m.body.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:12px;text-align:center;padding:12px';
  if (!pair?.paired) return invite(m);
  m.body.textContent = status();
  m.body.append(button('sqScorerDisconnect', 'Disconnect', () => {
    stop();
    m.close();
    feedback('Secondary scorer disconnected');
  }), button('sqScorerReplace', 'Replace scorer', () => invite(m)));
}
function status() {
  if (!pair?.paired) return 'Pair another phone to score';
  return online ? 'Connected • Manage scorer' : 'Reconnecting • Manage scorer';
}
window.SQSecondary = Object.freeze({
  open, status, changed, stop, paired: () => !!pair?.paired, revision: () => pair && revision,
  bindPad(undo, skip) { undoAction = undo; skipAction = skip; }
});
for (const event of ['pagehide', 'offline', 'online', 'pageshow']) window.addEventListener(event, suspend);
document.addEventListener('visibilitychange', suspend);
try {
  const saved = JSON.parse(sessionStorage.getItem(cache));
  if (saved?.match && /^[a-f0-9]{64}$/.test(saved.owner) && saved.paired) {
    claim(saved.match).then(acquired => {
      if (!acquired) { sessionStorage.removeItem(cache); return; }
      releaseLock = acquired;
      pair = saved;
      ack = saved.ack ?? null;
      seq = Number(saved.seq) || 0;
      wake();
    });
  }
} catch {}
