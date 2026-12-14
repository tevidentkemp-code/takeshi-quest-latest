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
  const roster = rows => rows.map(({type,id,name,nickname,first_name,last_name,initials,avatar_id}) =>
    type === 'guest' ? {type,name} : {type,id,name,nickname,first_name,last_name,initials,avatar_id});

  function updateFeed(){
    if (!view || !home()) return;
    const rows = [...document.querySelectorAll('#homeLivePrinterRows .lp-row')].slice(-10);
    view.feed(rows.map(row => {
      const line = row.querySelector('.lp-ellipsis');
      const content = selector => line?.querySelector(selector)?.textContent || '';
      const mode = ['classic','turbo','practice'].find(id => row.classList.contains('lp-'+id));
      return {
        mode, time:content('.lp-time'), score:content('.lp-scoreline'),
        medal:[...row.querySelectorAll('.lp-medal-entry')].map(entry=>entry.textContent),
        text:line?.textContent || ''
      };
    }), !!window.__homeLivePrinterState?.paused);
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
    profile(rows){
      if (!players() || window.__sqSelectedMode !== 'match') return;
      __msPlayers = roster(rows);
      const size = __msPlayers.length;
      const modal = byId('addPlayerModal');
      const close = new MutationObserver(() => {
        if (!modal.classList.contains('hidden')) return;
        close.disconnect();
        if (players()) view.profile(__msPlayers.length > size ? playerData(__msPlayers[size]) : null);
      });
      close.observe(modal,{attributes:true,attributeFilter:['class']});
      showAddPlayerDialog(0);
    },
    edit(){ if (players()) window.SQ_GAMEPLAY.clearStartNotice(); },
    start(rows,games,auto){
      if (!players() || window.__sqThrowOrderRevealPending || window.__sqSecurityInputBlocked || state.__sqSecurityPreparing) return;
      if (state.__sqStartPending && window.SQ_GAMEPLAY.canRetryStart()) return startNewGame(true);
      if (!Number.isInteger(games) || games<1 || games>5 || rows.length>MS2_MAX_PLAYERS) return;
      __msPlayers = roster(rows);
      __mlSelectedGames = games;
      const problem = __msRosterProblem();
      if (problem) return toast(problem);
      __sqCommitMatchSetup({auto:!!auto});
    }
  });
  frame.src = './assets/setup/index.html';
  document.body.append(stage);
})();
