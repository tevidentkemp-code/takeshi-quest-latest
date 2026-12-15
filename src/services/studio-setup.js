// A same-origin presentation for the existing setup. No second game store.
// Keep the original controls usable until the full view has initialised.
(() => {
  if (new URLSearchParams(location.search).get('setup') === 'legacy' || location.protocol === 'file:') return;
  const frame = document.createElement('iframe');
  frame.id = 'sqSetup';
  frame.title = 'Shateki Quest match setup';
  const stage = document.createElement('div');
  stage.id = 'sqStudio';
  stage.hidden = true;
  stage.append(frame);
  let view, settingUp = false, lastPage = '', lastPaused;
  const home = () => document.body.dataset.page === 'details';
  const players = () => settingUp && document.body.dataset.page === 'players';
  const playerData = p => {
    const avatar_id = __sqAvatarIdForPlayer(p);
    return {...p, type:'registered', avatar_id, sprite:__sqAvatarSpritePosition(avatar_id),
      power:window.__ms2PowerRanks?.get(p.name.trim().toLowerCase())};
  };
  // Never pass markup, presentation fields or synthetic IDs to the match builder.
  function setRoster(rows) {
    // Preserve a pending reservation when the player moves in the throw order.
    const next = rows.map(({type,id,name,nickname,first_name,last_name,initials,avatar_id,qrPlace}) => {
      if (type !== 'guest') return {type,id,name,nickname,first_name,last_name,initials,avatar_id};
      return (qrPlace && __msPlayers.find(p=>p.qrPlace===qrPlace)) || {type,name};
    });
    __msPlayers.splice(0,__msPlayers.length,...next);
  }

  let linkedRecords = new Set();
  function updateFeed(){
    if (!view || !home()) return;
    // The printer already groups games by match (or Practice roster and day).
    // Keep every heading until the screen has fitted the wrapped visual rows.
    const groups = [];
    const linked = new Set();
    let group;
    function startGroup(mode) {
      group = {mode,rows:[]};
      groups.push(group);
    }
    for (const row of document.querySelectorAll('#homeLivePrinterRows .lp-row')) {
      const line = row.querySelector('.lp-ellipsis');
      const has = name => row.classList.contains('lp-'+name);
      const text = line?.textContent || '';
      if (!text.trim() || text === '—') { group = null; continue; }
      const content = selector => line.querySelector(selector)?.textContent || '';
      const chip = line.querySelector('.lp-result-chip');
      const mode = ['classic','turbo','practice'].find(id => has(id) || chip?.dataset.mode === id);
      // Start a distinct heading even for successive matches of the same type.
      if (has('modehdr') && mode) { startGroup(mode); continue; }
      const time = content('.lp-game-meta');
      const medals = [...line.querySelectorAll('.lp-medal-entry')].map(entry => ({
        icon:entry.querySelector('.lp-medal-icon').textContent,
        name:entry.querySelector('.lp-medal-name').textContent
      }));
      const badge = content('.lp-record-chip,.lp-alert-chip');
      // Discard partial fields if the fallback printer was already typing at handover.
      if ((has('match-result') && !medals.length) ||
          (!badge && ['world-record','roundpb','gamepb','alert-row'].some(has))) continue;
      if (mode && (time || medals.length)) {
        if (group?.mode !== mode) startGroup(mode);
        const label = line.getAttribute('aria-label');
        if (medals.length) group.result = {medals,label};
        else group.rows.push({time,score:content('.lp-scoreline'),winner:content('.lp-winning-score'),
          label,announcements:[]});
      } else {
        const kind = has('datehdr') ? 'date' : has('world-record') ? 'world' :
          has('alert-row') ? 'beer' : badge || has('alert') ? 'alert' : 'notice';
        const event = {kind,badge,text:badge ? content('.lp-record-value,.lp-alert-copy') : text};
        const game = group?.rows.at(-1);
        // When the source window advances past a score, retire its attached
        // records too. Standalone bulletins still appear in their own right.
        if (badge && (game || (!groups.length && linkedRecords.has(text)))) {
          linked.add(text);
          if (game) game.announcements.push(event);
        } else {
          groups.push({rows:[event]});
          group = null;
        }
      }
    }
    linkedRecords = linked;
    view.feed(groups, !!window.__homeLivePrinterState?.paused);
  }
  function controls(){
    if (!view || !home()) return;
    const version = document.getElementById('sqReleaseVersionBtn');
    view.controls(!resumeBtn.disabled, version?.textContent || 'v'+window.__sqRunningVersion, version?.getAttribute('aria-label'));
  }
  function sync(){
    if (!view) return;
    const page = document.body.dataset.page;
    if (page !== 'players') settingUp = false;
    const active = home() || players();
    const paused = !active || !!document.querySelector('#sqOpening,.sq-throw-order-reveal');
    stage.hidden = !active;
    stage.inert = paused;
    for (const id of ['details','players']) document.getElementById(id).inert = active;
    document.body.classList.toggle('sq-studio',active);
    if (lastPage !== page || lastPaused !== paused) {
      lastPage = page;
      lastPaused = paused;
      view.display(home(),paused);
      controls();
      updateFeed();
    }
  }
  window.SQSetup = Object.freeze({
    connect(source, ui){
      if (source !== frame.contentWindow || view) return;
      view = ui;
      new MutationObserver(sync).observe(document.body,{childList:true,attributes:true,attributeFilter:['data-page']});
      const details = document.getElementById('details');
      let scheduled = false;
      new MutationObserver(() => {
        if (!home() || scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {scheduled = false;controls();updateFeed();});
      }).observe(details,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-pressed','disabled']});
      new MutationObserver(controls).observe(resumeBtn,{attributes:true,attributeFilter:['disabled']});
      sync();
      if (document.getElementById('bootSplash')?.dataset.waitForSetup) __sqHideBootSplash(true);
    },
    begin(mode){
      if (!home() || window.__sqSecurityInputBlocked || !['classic','turbo','practice'].includes(mode)) return false;
      window.__sqFix106ClearTournamentRuntime?.('main start game');
      window.__sqSelectedMatchVariant = mode === 'turbo' ? 'turbo' : 'classic';
      window.__sqPracticeGameType = 'classic';
      __msResetSetupForMode(mode === 'practice' ? 'practice' : 'match');
      settingUp = true;
      show('players');
      return true;
    },
    home(){ if (players()) show('details'); },
    open(id){
      if (!home()) return;
      if (id === 'resume') return resumeBtn.click();
      if (id === 'admin') return (byId('adminCodeBtn') || byId('adminBtn'))?.click();
      if (['playerHubBtn','leagueRankingsBtn','playerStatsBtn','homeLivePauseBtn','sqReleaseVersionBtn'].includes(id)) byId(id)?.click();
    },
    async directory(){
      // Refresh the directory on intent, as in the original saved-player picker.
      // A successful empty read wins over any stale cache. Ranks are optional.
      const ranks = __ms2EnsurePowerRanks();
      let rows, synced = false;
      try {
        rows = await cloudListPlayers(true);
        synced = true;
      } catch {
        rows = getSavedPlayers();
      }
      await Promise.race([ranks, new Promise(resolve=>setTimeout(resolve,300))]);
      const seen = new Set();
      const players = [];
      for (const row of rows || []) {
        if (!row?.name) continue;
        const key = String(row.id || row.name).trim().toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        players.push(playerData({...row,joinedAt:row.created_at || row.joinedAt}));
      }
      return {synced, players};
    },
    card(rows){ if (players()) setRoster(rows); },
    profile(rows){
      if (!players() || window.__sqSelectedMode !== 'match') return;
      setRoster(rows);
      return window.SQ_PLAYER.register();
    },
    preselect(profile){
      if (players()) view.profile(playerData(profile));
    },
    reservation(place,profile){
      if (players()) view.reservation(place,profile ? playerData(profile) : null);
    },
    edit(){ if (players()) window.SQ_GAMEPLAY.clearStartNotice(); },
    start(rows,games,auto){
      if (!players() || window.__sqThrowOrderRevealPending || window.__sqSecurityInputBlocked || state.__sqSecurityPreparing) return;
      if (state.__sqStartPending && window.SQ_GAMEPLAY.canRetryStart()) return startNewGame(true);
      if (!Number.isInteger(games) || games<1 || games>5 || rows.length>MS2_MAX_PLAYERS) return;
      setRoster(rows);
      __mlSelectedGames = games;
      const problem = __msRosterProblem();
      if (problem) return toast(problem);
      __sqCommitMatchSetup({auto:!!auto});
    }
  });
  frame.src = './assets/setup/index.html';
  document.body.append(stage);
})();
