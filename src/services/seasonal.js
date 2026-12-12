// Optional display only. Never read player metadata by name, or store a payload.
// The public build has no occasion data. The host may supply plain text before boot.
(() => {
  'use strict';
  if (window.SQSeason || window.SQ_SEASONAL_DISABLED === true) return;
  const finish = Date.parse('2027-01-06T00:00:00.000Z'); // London winter time
  const root = document.documentElement;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const modes = ['Standard', 'Reduced', 'Off'];
  const preference = 'sq.winter.motion';
  const flags = 'sq.winter.1.';
  const memory = new Set();
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  function validate(input) {
    try {
      if (!input || Object.getPrototypeOf(input) !== Object.prototype) return null;
      const copy = {};
      for (const key of ['id','start','end','title','line','label','icon','action','game','match','tribute','bull']) {
        const value = Object.getOwnPropertyDescriptor(input, key)?.value;
        if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[<>\x00-\x1f]/.test(value)) return null;
        copy[key] = value;
      }
      if (copy.title.length > 28 || copy.line.length > 36 || copy.bull.length > 24) return null;
      if (!uuid.test(copy.id) || [...copy.icon].length > 4) return null;
      for (const key of ['start','end']) {
        const ms = Date.parse(copy[key]);
        if (new Date(ms).toISOString() !== copy[key]) return null;
        copy[key] = ms;
      }
      if (copy.end <= copy.start || copy.end > finish || copy.end - copy.start > 172800000) return null;
      return Object.freeze(copy);
    } catch { return null; }
  }
  let config = validate(window.SQ_OCCASION);
  try { delete window.SQ_OCCASION; } catch {}
  let mode = read(preference);
  if (!modes.includes(mode)) mode = 'Standard';
  const motion = () => mode === 'Standard' && media.matches ? 'Reduced' : mode;
  let disabled = false, scene = null, revision = 0, boundary, timeout, mounted = false;
  let revealed = read(flags+'intro') === '1';
  const enabled = () => !disabled && Date.now() < finish;
  const inWindow = () => mode !== 'Off' && enabled() && config && Date.now() >= config.start && Date.now() < config.end;
  const live = () => document.body.dataset.page === 'game';
  const blocked = () => window.__sqSecurityInputBlocked || state.__sqSecurityPreparing ||
    state.__sqAwardInFlight || (state.__sqCompletionSnapshot && !state.__sqAcceptedGameReceipt) ||
    document.querySelector('#sqSecurityStatus:not([hidden])');
  function registered(player) {
    if (!player || typeof player.id !== 'string' || !uuid.test(player.id) ||
        player.deleted_at || player.isGuest || player.guest || player.is_guest ||
        /^(guest|shadow|alias)$/i.test(player.type) || /^(guest|shadow|alias)$/i.test(player.kind) ||
        player.virtual || player.isShadow || player.shadow || player.shadowId != null ||
        (player.player_id && player.player_id !== player.id)) return null;
    return player.id;
  }
  function participant() {
    if (!inWindow() || !live() || typeof state === 'undefined' || !Array.isArray(state.players)) return -1;
    const m = state.match || {};
    if (document.querySelector('.tr-overlay') ||
        [state.mode,state.gameMode,m.mode,m.practiceType,m.gameVariant].some(v=>/training/i.test(v))) return -1;
    const i = state.players.findIndex(p=>registered(p) === config.id);
    if (i < 0 || state.players.some((p,j)=>j !== i && registered(p) === config.id)) return -1;
    return i;
  }
  function safe(accepted = false) {
    return participant() >= 0 && !state.finished && !state.suddenDeath?.active &&
      !document.hidden && !blocked() && !state.__sqCatchUp?.active && !state.__sqCatchUp?.awaitingReturn &&
      !window.__sqThrowOrderRevealPending && !window.__sqInitialOrderApplying &&
      !window.__sqTurboTimerStatus?.().turbo && !state.shadow?.autoTurnPending && !state.shadow?.autoTurnInProgress && !window.__sqFinalBullReturnTimerActive?.(state.currentPlayer) &&
      !document.querySelector('#gameLoadOverlay.isOn,.sq-throw-order-reveal') &&
      (accepted || window.SQ_GAMEPLAY?.canThrow() === true);
  }
  function claim(key) {
    if (memory.has(key) || read(flags+key) === '1') return false;
    memory.add(key);
    write(flags+key,'1');
    return true;
  }
  function sync() {
    revision++;
    window.__sqTvModeSync?.();
  }
  function cancel() {
    opening = null;
    if (!scene) return;
    clearTimeout(timeout);
    scene = null;
    document.getElementById('sqSeasonMessage')?.remove();
    sync();
  }
  function present(kind, title, line, duration) {
    cancel();
    const bar = document.body.classList.contains('livev3-on') ? document.querySelector('.v3-topbar') : document.getElementById('floatHead');
    if (!bar) return;
    const message = document.createElement('span');
    message.id = 'sqSeasonMessage';
    message.dataset.scene = kind;
    message.setAttribute('role','status');
    message.textContent = kind === 'visit' ? '✦  VISIT  '+title+'  ✦' : config.icon + ' ' + title;
    if (line) {
      const detail = document.createElement('span');
      detail.textContent = line;
      message.append(detail);
    }
    bar.append(message);
    const current = scene = {kind,title,line,until:Math.min(Date.now()+duration,config.end)};
    timeout = setTimeout(()=>{ if (scene === current) cancel(); }, duration);
    sync();
  }
  // Only observe games started here. A restored board has no reliable undo
  // provenance, so it keeps its greeting and badge but skips score surprises.
  let freshHistory = new WeakSet();
  const correctedVisits = new Set();
  const correctedSlots = new Set();
  function corrected(last) {
    if (!config || !last?.throw || registered(state.players?.[last.player]) !== config.id) return;
    correctedVisits.add(last.round);
    correctedSlots.add(last.round+':'+last.dartIndex);
  }
  function accepted(player, round, slot, dart, entry, isBull) {
    if (!config || !revealed || !freshHistory.has(state.history) || participant() !== player) return;
    const bull = isBull && !correctedSlots.has(round+':'+slot) && dart.kind === 'B' &&
      ((dart.bull === 'Outer' && dart.points === 25) || (dart.bull === 'Inner' && dart.points === 50));
    const visit = !correctedVisits.has(round) && slot === 2 && entry.roundTotal > 0 &&
      entry.darts.length === 3 && entry.darts.every(d=>d && d.kind !== 'Scratch');
    // Consume simultaneous milestones together. Never queue a suppressed scene.
    const firstBull = bull && claim('bull');
    const firstVisit = visit && claim('visit');
    if ((!firstBull && !firstVisit) || !safe(true)) return;
    if (firstBull) present('bull',config.bull+' · '+dart.points,'',900);
    else present('visit',String(entry.roundTotal),'',590);
  }
  function marker() {
    let index = revealed ? participant() : -1;
    if (index >= 0 && (blocked() || window.__sqTurboTimerStatus?.().turbo ||
        window.__sqFinalBullReturnTimerActive?.(state.currentPlayer))) index = -1;
    const mark = document.getElementById('sqSeasonMarker');
    const selector = document.body.classList.contains('livev3-on') ?
      '.v3-side[data-p="'+index+'"] .v3-card' : '.v2ScoreBox[data-p="'+index+'"]';
    const host = index < 0 ? null : document.querySelector(selector);
    if (mark && (!host || mark.parentNode !== host)) mark.remove();
    if (!host || (mark && host.contains(mark))) return;
    const tag = document.createElement('span');
    tag.id = 'sqSeasonMarker';
    tag.setAttribute('role','img');
    tag.setAttribute('aria-label',config.label);
    tag.title = config.label;
    tag.textContent = config.icon;
    host.append(tag);
  }
  function reveal(manual = false) {
    if (!safe() || document.querySelector('.modal-backdrop:not(.hidden):not([hidden])')) return;
    if (!manual && (revealed || state.history?.length || state.currentDart || state.currentRound)) return;
    const first = claim('intro');
    revealed = true;
    marker();
    if (manual || first) present('intro',config.title,config.line,3000);
  }
  function refresh() {
    if (!config) return;
    if (scene && (!safe(true) || Date.now() >= scene.until)) cancel();
    marker();
    if (participant() < 0 || blocked()) document.querySelectorAll('.sq-season-result,.sq-season-replay').forEach(n=>n.remove());
  }
  function frame() {
    if (!enabled()) return null;
    const index = revealed ? participant() : -1;
    const active = index >= 0 && !blocked();
    // Keep the display identity contract unchanged. Send only the registered
    // thrower's identifier during an eligible occasion, never a roster lookup.
    return {revision,finish,motion:motion(),
      registeredId:active ? registered(state.players[state.currentPlayer]) : null,
      badge:active ?
      {id:config.id,label:config.label,icon:config.icon,until:config.end} : null,
      scene:active && scene && safe(true) && Date.now()<scene.until ? scene : null};
  }
  function result(host, winner, final) {
    const i = participant();
    if (!host || i < 0 || !revealed || blocked() || !state.finished || winner < 0) return;
    const label = document.createElement('span');
    label.className = 'sq-season-result';
    label.textContent = config.icon + ' ' + (winner !== i ? config.tribute : final ? config.match : config.game);
    host.append(label);
  }
  function menu(body,addRow,close) {
    if (!enabled()) return;
    cancel();
    function addReplay() {
      const button = addRow(body,{label:config.action,desc:'Replay greeting',onClick(){
        if (!safe()) { button.remove(); return; }
        close();
        reveal(true);
      }});
      button.classList.add('sq-season-replay');
      const setting = body.querySelector('.sq-season-motion');
      if (setting) body.insertBefore(button,setting);
    }
    if (safe()) addReplay();
    const setting = document.createElement('label');
    setting.className = 'sq-season-motion';
    setting.textContent = 'Seasonal motion';
    const select = document.createElement('select');
    for (const option of modes) select.add(new Option(option,option));
    select.value = mode;
    select.onchange = () => {
      mode = select.value;
      write(preference,mode);
      update();
      if (safe() && !body.querySelector('.sq-season-replay')) addReplay();
    };
    setting.append(select);
    body.append(setting);
  }
  function update() {
    clearTimeout(boundary);
    cancel();
    const replay = document.querySelector('.sq-season-replay');
    if (replay && !safe()) replay.remove();
    if (!enabled()) {
      delete root.dataset.winter;
      document.querySelectorAll('.sq-season-motion,.sq-season-result,#sqSeasonMarker,.sq-winter-trim').forEach(n=>n.remove());
      config = null;
      freshHistory = new WeakSet();
      observer.disconnect();
      events.abort();
      sync();
      return;
    }
    root.dataset.winter = motion();
    if (!mounted) {
      const trim = document.createElement('div');
      trim.className = 'sq-winter-trim';
      trim.setAttribute('aria-hidden','true');
      trim.innerHTML = '<span>❄　CHRISTMAS EDITION　❄</span>';
      document.querySelector('.home-arcade-hero')?.append(trim);
      mounted = true;
    }
    refresh();
    if (config && Date.now() >= config.end) {
      config = null;
      freshHistory = new WeakSet();
    }
    const now = Date.now();
    const next = [finish,config?.start,config?.end].filter(t=>t>now);
    boundary = setTimeout(update,Math.min(2147483647,Math.min(...next)-now));
    sync();
  }
  const events = new AbortController();
  const options = {signal:events.signal};
  // Observe the actual load gate, not score/history mutations. Only a fresh
  // game may auto-open. Resume, tab activation and channel sync never do so.
  let opening = null;
  function opened() {
    if (!config) return;
    freshHistory = new WeakSet([state.history]);
    correctedVisits.clear();
    correctedSlots.clear();
    opening = inWindow() && !revealed ? state.history : null;
  }
  const observer = new MutationObserver(records=>{
    if (records.some(r=>r.target.id==='gameLoadOverlay') &&
        document.getElementById('gameLoadOverlay')?.classList.contains('sq-hide') && opening) {
      const fresh = opening === state.history;
      opening = null;
      if (fresh) reveal();
    }
    if (scene && document.querySelector('.modal-backdrop:not(.hidden):not([hidden]),.tr-overlay')) cancel();
    const status = document.getElementById('sqSecurityStatus');
    if (status) observer.observe(status,{attributes:true,attributeFilter:['hidden'],childList:true});
    if (status && !status.hidden) {
      cancel();
      document.querySelectorAll('.sq-season-result,.sq-season-replay').forEach(n=>n.remove());
      sync();
    }
  });
  const loader = document.getElementById('gameLoadOverlay');
  if (loader) observer.observe(loader,{attributes:true,attributeFilter:['class']});
  observer.observe(document.body,{childList:true});
  document.addEventListener('visibilitychange',update,options);
  window.addEventListener('pageshow',update,options);
  window.addEventListener('pagehide',cancel,options);
  media.addEventListener('change',update,options);
  window.SQSeason = Object.freeze({frame,cancel,refresh,menu,result,accepted,corrected,opened,
    disable(){ disabled = true; update(); }});
  update();
})();
