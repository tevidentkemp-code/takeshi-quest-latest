/* Dedicated input surface. Only the primary interprets these commands as scores. */
(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const pad = byId('throwpad');
  const scores = byId('scores');
  const start = byId('start');
  const status = byId('status');
  const labels = { S: 'Single', D: 'Double', T: 'Treble' };
  const targets = { doubles: 'Doubles', triples: 'Trebles', bull: 'Bull' };
  let callbacks, view, gesture, wakeLock, bounceTimer;
  let requestingWake = false;

  // The browser may deny any of these requests. The page works in the normal
  // browser viewport, including when Safari cannot lock landscape orientation.
  let awake = true, audioContext, sounds = false, haptics = false;
  const settings = byId('padSettings');
  function option(button, state, caption = state ? 'On' : 'Off') {
    button.setAttribute('aria-pressed',String(state));
    button.querySelector('b').textContent = caption;
  }
  function feedback(){
    if (haptics) { try { navigator.vibrate?.(18); } catch {} }
    if (!sounds || !audioContext) return;
    try {
      // A short input click, never an acknowledgement of a saved score.
      const ctx=audioContext, o=ctx.createOscillator(), amp=ctx.createGain();
      o.frequency.value=640;
      amp.gain.value=0.045;
      amp.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.035);
      o.connect(amp).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.04);
    } catch {}
  }
  function updateSettings() {
    byId('linkState').textContent = [status.textContent,view?.name,view?'Dart '+(view.dart+1)+'/3':''].filter(Boolean).join(' · ');
    byId('recheck').hidden=!view || !callbacks?.refresh;
    byId('expand').hidden=window.self!==window.top || !document.fullscreenEnabled;
    byId('expand').firstChild.nodeValue=document.fullscreenElement?'Exit full screen ':'Full screen ';
    byId('stay').hidden=!navigator.wakeLock;
    byId('audio').hidden=!(window.AudioContext||window.webkitAudioContext);
    byId('buzz').hidden=!navigator.vibrate;
  }
  byId('settings').onclick=()=>{
    cancel(); updateSettings(); byId('padMessage').textContent='';
    settings.showModal();
  };
  byId('closeSettings').onclick=byId('returnPad').onclick=()=>settings.close();
  byId('recheck').onclick=()=>{callbacks?.refresh?.();updateSettings();};
  byId('side').onclick=e=>{
    const right=pad.classList.toggle('right-miss');
    option(e.currentTarget,right,right?'Right':'Left');
  };
  byId('stay').onclick=e=>{awake=!awake;option(e.currentTarget,awake);updateWakeLock();};
  byId('buzz').onclick=e=>{haptics=!haptics;option(e.currentTarget,haptics);feedback();};
  byId('audio').onclick=async e=>{
    const button=e.currentTarget;
    try {
      if(!audioContext)audioContext=new (window.AudioContext||window.webkitAudioContext)();
      if(!sounds)await audioContext.resume();
      sounds=!sounds; option(button,sounds);feedback();
    } catch {byId('padMessage').textContent='Sound is unavailable on this device.';}
  };
  byId('expand').onclick=async()=>{
    try {if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch {byId('padMessage').textContent='Full screen is unavailable here.';}
    updateSettings();
  };
  document.addEventListener('fullscreenchange',updateSettings);
  async function landscape() {
    try { await document.documentElement.requestFullscreen?.(); } catch {}
    try { await screen.orientation?.lock?.('landscape'); } catch {}
  }

  const needsWake = () => awake && !document.hidden && status.dataset.status === 'connected';

  async function updateWakeLock() {
    if (!needsWake()) {
      await wakeLock?.release().catch(() => {});
      return;
    }
    if (!navigator.wakeLock || wakeLock || requestingWake) return;
    requestingWake = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      lock.addEventListener('release', () => {
        if (wakeLock === lock) wakeLock = null;
      }, { once: true });
      if (!needsWake()) await lock.release();
    } catch {
      // A denied wake lock does not prevent scoring.
    } finally {
      requestingWake = false;
    }
  }

  start.addEventListener('click', () => {
    start.disabled = true;
    landscape();
    callbacks.start();
  });

  function buildScores(type) {
    scores.replaceChildren();
    const numbered = type === 'number';
    const bull = type === 'bull';
    scores.className = numbered ? 'dtBullRow dtScoreRow' : bull ? 'dtBullRow' : 'dtSectors';
    const codes = numbered ? Object.keys(labels) : bull ? ['Outer', 'Inner']
      : Array.from({ length: 20 }, (_, i) => String(i + 1));
    for (const code of codes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = numbered || bull ? 'dtBullBtn' : 'dtNumBtn';
      button.dataset.code = code;
      button.textContent = bull ? code + ' Bull' : code;
      if (code === 'Inner') button.classList.add('inner');
      if (numbered) {
        button.dataset.scoreLabel = labels[code];
        button.setAttribute('aria-label', labels[code]);
      }
      scores.append(button);
    }
  }

  const samePosition = (a, b) => a && b && ['game', 'rev', 'round', 'player', 'dart', 'type', 'target']
    .every(key => a[key] === b[key]);

  function render(state, snapshot, message = '') {
    const active = state === 'connected' && snapshot;
    if (!active || (gesture && !samePosition(gesture.view, snapshot))) cancel();
    if (byId('message').textContent !== message) {
      byId('message').textContent = message;
      byId('message').hidden = !message;
    }
    if (status.dataset.status !== state) {
      status.dataset.status = state;
      status.textContent = state.toUpperCase();
      updateWakeLock();
    } else if (samePosition(view, snapshot) && view.undo === snapshot.undo &&
               view.skip === snapshot.skip && view.name === snapshot.name) {
      // Poll acknowledgements usually leave the pad unchanged.
      view = snapshot;
      return;
    }
    byId('instructions').hidden = start.disabled = state !== 'ready';
    byId('brand').hidden = byId('welcome').hidden = !!snapshot;
    byId('turn').hidden = pad.hidden = !snapshot;

    if (snapshot) {
      if (snapshot.type !== view?.type) buildScores(snapshot.type);
      byId('player').textContent = snapshot.name;
      byId('target').textContent = targets[snapshot.type] || snapshot.target;
      byId('dart').textContent = (snapshot.dart + 1) + '/3';
      byId('count').textContent = '×' + (3 - snapshot.dart);
    }
    view = snapshot;
    if(settings.open)updateSettings();
    for (const button of pad.querySelectorAll('button')) {
      button.disabled = !active || (button.dataset.code === 'Undo' && !view.undo)
        || (button.dataset.code === 'Skip' && !view.skip);
    }
  }

  // Mirror Live V2's quick-entry and Miss/BounceOut gestures. Pin every
  // press to its original confirmed position, including long holds.
  const HOLD_MS = 360;
  function bounce() {
    clearTimeout(bounceTimer);
    const bar = byId('padBar');
    bar.classList.add('sq-bounce-out-flash');
    bounceTimer = setTimeout(() => bar.classList.remove('sq-bounce-out-flash'), 520);
  }
  function cancel() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    gesture.popover?.remove();
    gesture.button.classList.remove('sq-quick-holding');
    gesture = null;
  }

  function submit(press, code = press.code, count = press.count) {
    cancel();
    if (!document.hidden && !press.button.disabled && status.dataset.status === 'connected') {
      feedback();
      callbacks.send({ code, count }, press.view);
    }
  }

  function hold(press) {
    if (press !== gesture || document.hidden) return;
    if (press.code === 'Miss') {
      submit(press, 'BounceOut');
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'sqQuickEntryPopover';
    const option = (id, label, count) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sqQuickEntryOption';
      button.dataset.qe = id;
      button.dataset.count = count;
      button.textContent = label;
      menu.append(button);
    };
    if (press.view.dart < 2) option('x2', '×2', 2);
    if (press.view.dart === 0) option('x3', '×3', 3);
    if (press.view.dart > 0 && press.view.previous === press.code) option('rh', 'RH', 1);
    if (!menu.childElementCount) return;
    press.popover = menu;
    press.button.classList.add('sq-quick-holding');
    document.body.append(menu);
    const rect = press.button.getBoundingClientRect();
    const bounds = pad.getBoundingClientRect();
    const x = rect.left + (rect.width - menu.offsetWidth) / 2;
    menu.style.left = Math.max(bounds.left, Math.min(x, bounds.right - menu.offsetWidth)) + 'px';
    menu.style.top = Math.min(rect.bottom + 6, bounds.bottom - menu.offsetHeight) + 'px';
  }

  function pressFor(button) {
    const code = button.dataset.code;
    return { button, view, code: code || 'Miss', count: code ? 1 : 3 - view.dart };
  }
  function optionAt(event) {
    return document.elementFromPoint(event.clientX, event.clientY)?.closest('.sqQuickEntryOption');
  }

  pad.addEventListener('pointerdown', event => {
    const button = event.target.closest('button:enabled');
    if (!button || gesture || event.button !== 0 || !event.isPrimary) return;
    button.setPointerCapture(event.pointerId);
    const press = gesture = {
      ...pressFor(button), id: event.pointerId, x: event.clientX, y: event.clientY,
      started: performance.now()
    };
    if (button.dataset.code === 'Miss' || button.dataset.scoreLabel) {
      press.timer = setTimeout(() => hold(press), HOLD_MS);
    }
  });
  pad.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.popover) {
      const hit = optionAt(event);
      for (const item of gesture.popover.children) item.classList.toggle('is-target', item === hit);
    } else if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 18) {
      cancel();
    }
  });
  pad.addEventListener('pointerup', event => {
    const press = gesture;
    if (press?.id !== event.pointerId) return;
    if (press.popover) {
      const hit = optionAt(event);
      // Short browser viewports can put the menu under the original touch.
      const slid = Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8;
      if (hit && slid) submit(press, press.code, Number(hit.dataset.count));
      else cancel();
    } else if (press.timer && performance.now() - press.started >= HOLD_MS && press.code === 'Miss') {
      submit(press, 'BounceOut');
    } else if (press.button.contains(document.elementFromPoint(event.clientX, event.clientY))) {
      submit(press);
    } else {
      cancel();
    }
  });
  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    pad.addEventListener(eventName, event => {
      if (gesture?.id === event.pointerId) cancel();
    });
  }
  pad.addEventListener('contextmenu', event => event.preventDefault());
  pad.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    const button = event.target.closest('button:enabled');
    if (button && !gesture && !event.repeat) submit(pressFor(button));
  });
  // Pointer and keyboard intents are already handled. Allow assistive activation.
  pad.addEventListener('click', event => {
    const button = event.target.closest('button:enabled');
    if (button && !gesture && event.detail === 0) submit(pressFor(button));
  });
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => {
    cancel();
    updateWakeLock();
  });
  window.ScorerPad = { bind(handlers) { callbacks = handlers; }, render, bounce };
})();
