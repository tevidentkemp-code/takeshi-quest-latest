// This page receives a single-use invitation, never a game controller.
// Only the session grant survives a reload. No scores or input queue persist.
(() => {
  'use strict';
  const pad = window.ScorerPad;
  if (window.top !== window.self) {
    pad.render('error', null, 'Open this link directly on the second phone.');
    return;
  }
  const { rpc, token, loop } = window.SQScorerTransport;
  const key = 'sq.scorer.guest.v1';
  const fragment = location.hash.slice(1);
  if (fragment) history.replaceState(null, '', location.pathname);
  const valid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{64}$/;
  let grant;
  try {
    if (fragment) sessionStorage.removeItem(key);
    else grant = JSON.parse(sessionStorage.getItem(key));
  } catch {}
  if (valid.test(fragment)) {
    const [match, invite] = fragment.split('.');
    grant = { match, invite, guest: token() };
  }
  if (!valid.test(grant?.match + '.' + grant?.guest)) {
    pad.render('error', null, 'Scan a fresh code in the game menu.');
    return;
  }

  let started = !grant.invite, active = false, view, tick, lastSync = 0;
  let pending, queue = [], epoch = 0, notice = '', noticeUntil = 0;
  const sameVisit = (a, b) => a && b && ['game', 'player', 'round', 'type', 'target']
    .every(k => a[k] === b[k]);
  const control = code => code === 'Skip' || code === 'Undo';
  function warn(text = 'Turn changed. Check the board.') {
    notice = text;
    noticeUntil = Date.now() + 2200;
  }
  function suspend() {
    active = false;
    queue = [];
    if (pending?.sent) pending.uncertain = true;
    else pending = null;
    pad.render('reconnecting', view, pending ? 'Checking last input…' : '');
  }
  function end() {
    started = active = false;
    try { sessionStorage.removeItem(key); } catch {}
    pad.render('ended', null, 'Session ended. Scan a new code to score again.');
    return null;
  }
  function prepare(action) {
    const { game, rev, player, round, dart } = view;
    pending = { at: action.at, sent: false, command: {
      id: crypto.randomUUID(), game, rev, player, round, dart, tick,
      code: action.code, count: action.count
    }};
  }
  function send(action, from) {
    if (!active || document.hidden || from.rev !== view?.rev) return;
    if (!navigator.onLine || performance.now() - lastSync > 1100) {
      suspend(); wake(); return;
    }
    action.at = performance.now();
    if (!pending) prepare(action);
    else {
      // A burst is bounded to the remaining darts of this visit. Advance one
      // position only on an exact acknowledgement of the preceding command.
      const inputs = [pending.command, ...queue, action];
      if (inputs.some(i => control(i.code)) ||
          view.dart + inputs.reduce((n, i) => n + i.count, 0) > 3) {
        warn('Wait for the confirmed dart.'); return;
      }
      queue.push(action);
    }
    wake();
  }

  function confirm(reply) {
    const next = reply.connected ? reply.state : null;
    tick = reply.tick;
    lastSync = performance.now();
    if (pending?.sent) {
      const cmd = pending.command;
      const ack = reply.ack;
      if (ack?.id === cmd.id) {
        if (ack.ok && cmd.code === 'BounceOut') pad.bounce?.();
        pending = null;
        if (!ack.ok) warn(ack.code === 'check_board' ? 'Check the last dart on the board.' : 'Input declined. Check the board.');
        if (queue.length && (!ack.ok || next?.rev !== ack.rev ||
            !sameVisit(next, view) || next.dart !== cmd.dart + cmd.count ||
            lastSync - queue[0].at > 1200)) {
          queue = []; warn();
        }
      } else if (next?.rev !== cmd.rev || lastSync - pending.at > 3200) {
        pending = null; queue = []; warn('Check the last dart on the board.');
      }
    }
    if (pending && !pending.sent && pending.command.rev !== next?.rev) {
      pending = null; queue = []; warn();
    }
    if (next) view = next;
    if (pending?.uncertain) {
      active = false;
      pad.render('reconnecting', view, 'Checking last input…');
      return 150;
    }
    active = !!next;
    if (!pending && active && queue.length) prepare(queue.shift());
    if (!active) {
      queue = [];
      pad.render(reply.connected ? 'paused' : 'reconnecting', view, 'Waiting for the primary phone');
    } else {
      pad.render('connected', view, Date.now() < noticeUntil ? notice : '');
    }
    return pending && !pending.sent ? 0 : pending ? 95 : active ? 220 : 550;
  }

  const wake = loop(async () => {
    if (!started || document.hidden || !navigator.onLine) return null;
    const generation = epoch;
    const join = !!grant.invite;
    const body = join ? { guest: grant.guest } : {};
    if (!join && pending && !pending.sent) {
      if (performance.now() - pending.at > 1000) {
        pending = null; queue = []; warn('Input expired. Check the board.');
      } else {
        body.command = pending.command;
        pending.sent = true;
      }
    }
    const reply = await rpc(join ? 'join' : 'guest', grant.match, grant.invite || grant.guest, body);
    if (generation !== epoch) return 0;
    if (!reply.ok) {
      if (['denied', 'expired', 'revoked'].includes(reply.code)) return end();
      if (body.command) {
        pending = null; queue = []; warn('Input declined. Check the board.');
      }
      suspend();
      return reply.code === 'rate' ? 900 : 300;
    }
    if (join) {
      delete grant.invite;
      try { sessionStorage.setItem(key, JSON.stringify(grant)); } catch {}
    }
    return confirm(reply);
  }, suspend);

  function changed() {
    if (!started) return;
    epoch++;
    suspend();
    wake();
  }
  for (const name of ['offline', 'online', 'pagehide', 'pageshow']) {
    window.addEventListener(name, changed);
  }
  document.addEventListener('visibilitychange', changed);
  pad.bind({ send, refresh:changed, start() {
    if (started) return;
    started = true;
    try { sessionStorage.setItem(key, JSON.stringify(grant)); } catch {}
    pad.render('connecting');
    wake();
  }});
  if (started) { suspend(); wake(); }
  else pad.render('ready');
})();
