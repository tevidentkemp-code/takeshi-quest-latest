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
    return {...p, type:'registered', avatar_id, custom:window.sqPortraitUrl?.(avatar_id), sprite:__sqAvatarSpritePosition(avatar_id),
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
    if(window.SQ_ENTRY.guest)return;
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
    view.controls(!resumeBtn.disabled, version?.textContent || (window.__sqRunningVersion ? 'v'+window.__sqRunningVersion : ''), version?.getAttribute('aria-label'));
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
      if (home() && !paused && lastPage !== page) window.SQLinkedStats?.queue();
      lastPage = page;
      lastPaused = paused;
      view.display(home(),paused);
      controls();
      updateFeed();
    }
  }
  window.SQSetup = Object.freeze({
    guest: window.SQ_ENTRY.guest, exitGuest:window.SQ_ENTRY.leave,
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
      if (window.SQ_ENTRY.guest) return;
      if (!home()) return;
      if (id === 'resume') return resumeBtn.click();
      if (id === 'admin') return (byId('adminCodeBtn') || byId('adminBtn'))?.click();
      if (id === 'leagueRankingsBtn') return window.openPowerRankingsDialog('official');
      if (id === 'playerStatsBtn') return window.openPlayerStatsHub();
      if (['playerHubBtn','leagueRankingsBtn','homeLivePauseBtn','sqReleaseVersionBtn'].includes(id)) byId(id)?.click();
    },
    async directory(){
      if(window.SQ_ENTRY.guest)return {synced:true,players:[]};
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

// The Studio presentation reuses the existing game summaries and ranking rows.
// It never initiates stats reads or owns a second directory, rank or game store.
(() => {
  if (!window.SQSetup) return;
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function action(cls, text, click) {
    const el = node('button', cls, text);
    el.type = 'button';
    el.onclick = click;
    return el;
  }
  function heading(parent, title, sub) {
    const row = node('div','sq-caption');
    row.append(node('b','',title), node('small','',sub));
    parent.append(row);
  }
  function form(host, name, summary) {
    if (!summary.games.length) return;
    const scores = summary.scores.slice(-5);
    const games = summary.games.slice(-5);
    const results = games.map((g,i) => {
      // Do not label a level score a win without knowing the countback.
      const others = g.totals.filter((_,j) => String(g.players[j]).trim().toLowerCase() !== name.toLowerCase());
      if (!others.length || others.some(v=>v==null || !Number.isFinite(Number(v)))) return '–';
      const best = Math.max(...others);
      return scores[i] > best ? 'W' : scores[i] < best ? 'L' : '=';
    });
    if (scores.some((score,i) => !Number.isFinite(score) || games[i].totals[games[i].players.findIndex(
        p => String(p).trim().toLowerCase() === name.toLowerCase())] == null)) return;
    const wins = results.filter(v=>v==='W').length;
    const decided = results.every(v=>v==='W'||v==='L');
    heading(host, scores.length === 1 ? 'Last game' : 'Last '+scores.length+' games', 'Official • Classic');
    const panel = node('div','sq-chart');
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 320 100');
    svg.setAttribute('aria-hidden','true');
    const high = Math.max(...scores), low = Math.min(...scores);
    const points = scores.map((s,i) => [
      scores.length === 1 ? 160 : 22 + i * 276 / (scores.length-1),
      high === low ? 55 : 82 - 55*(s-low)/(high-low)
    ]);
    function draw(tag, attrs, text) {
      const item = document.createElementNS(svg.namespaceURI,tag);
      for (const [k,v] of Object.entries(attrs)) item.setAttribute(k,v);
      if (text !== undefined) item.textContent = text;
      svg.append(item);
    }
    draw('path',{d:'M0 30H320 M0 57H320 M0 84H320',stroke:'#6689a9','stroke-dasharray':'3 4',opacity:0.5});
    draw('polygon',{points:points.join(' ')+' '+points.at(-1)[0]+',98 '+points[0][0]+',98',fill:'#168fdd',opacity:0.2});
    draw('polyline',{points:points.join(' '),fill:'none',stroke:'#50dfff','stroke-width':2.6});
    const outcomes = node('div','sq-outcomes');
    points.forEach(([x,y],i)=>{
      draw('circle',{cx:x,cy:y,r:4,fill:'#093761',stroke:'#a2f5ff','stroke-width':2});
      draw('text',{x,y:y-10,fill:'#fff','text-anchor':'middle'},scores[i]);
      const mark = node('span','',results[i]);
      mark.dataset.outcome = results[i];
      mark.setAttribute('aria-label',scores[i]+' points, '+({W:'win',L:'loss','=':'level score'}[results[i]]||'outcome unavailable'));
      outcomes.append(mark);
    });
    panel.append(svg,outcomes);
    host.append(panel);
    const range = node('div','sq-range');
    const record = decided ? wins+'W / '+(scores.length-wins)+'L' : '—';
    const rate = decided ? Math.round(wins*100/scores.length)+'%' : '—';
    for (const [label,value] of [['Best',high],['Low',low],['Form',record],['Win rate',rate]]) {
      const line = node('div','',label);
      line.append(node('b','',value));
      range.append(line);
    }
    host.append(range);
  }
  function profile(view, picker, name, reports) {
    const {profile:root, primary, tabs} = view;
    const hero = root.querySelector('.pp-hero');
    const copy = hero.querySelector('.pp-identity-copy');
    copy.append(picker);
    if (!hero.querySelector('.sq-form') && primary) {
      const host = node('div','sq-form');
      hero.querySelector('.pp-tiles').after(host);
      primary.games.then(summary=>form(host,name,summary),()=>{});
    }
    // Keep the original tab handlers and their lazy data sources for full detail.
    root.querySelector('.sq-actions')?.remove();
    const nav = node('div','sq-actions');
    const xp = action('sq-progress','XP',()=>tabs[1].click());
    const awards = action('sq-awards','Awards',()=>tabs[2].click());
    const go = action('sq-reports','Reports',reports);
    nav.append(xp,awards,action('sq-full','Full stats',()=>tabs[0].click()),go);
    root.append(nav);
    primary?.xp.then(source=>{
      const row = source?.row;
      if (!source?.available || row?.total_xp == null) return;
      const p = SQ_XP.progress(row.total_xp);
      const bar = node('progress');
      bar.max=1;
      bar.value=p.pct;
      bar.setAttribute('aria-label','Progress towards next level');
      const top = node('span');
      top.append(node('b','',SQ_XP.fmt(p.xp)+' XP'),node('small','','Level '+p.level+' · '+p.title));
      xp.replaceChildren(top,bar,node('small','',p.atMax?'Max level':SQ_XP.fmt(p.toNext)+' XP to Level '+(p.level+1)));
      awards.append(node('small','',(row.badges||0)+' earned'));
    },()=>{});
  }
  function reports(list, root, name) {
    list.querySelectorAll('.sq-report-head,.sq-full').forEach(el=>el.remove());
    const top = node('div','sq-report-head');
    const player = node('div','sq-report-player');
    portrait(player,name);
    player.append(node('b','',name),node('small','',root.querySelector('.pp-hero-nick')?.textContent));
    top.append(player);
    heading(top,'Match centre','8 reports');
    list.prepend(top);
    list.append(action('sq-full','Full player stats',()=>root.querySelector('.sq-full').click()));
  }
  function detail(modal, body, name, tab, back, close) {
    modal.classList.add('sq-detail');
    const header=node('div','sq-board-header');
    back.textContent='‹';
    close.textContent='×';
    for(const [control,label] of [[back,'Back'],[close,'Close']]){
      control.className='';
      control.setAttribute('aria-label',label);
    }
    header.append(back,node('b','',['Full stats','Player XP','Awards'][tab]),close);
    const strip=node('div','sq-report-player');
    portrait(strip,name);
    strip.append(node('b','',name));
    const raw=window.__sqPlayerStatsPlayers?.find(item=>item.name===name)?.raw;
    if(raw?.nickname) strip.append(node('small','',raw.nickname));
    body.before(header,strip);
  }
  function breakdown(parent,title,rows,sub) {
    heading(parent,title,sub);
    const list=node('div','sq-breakdown');
    for(const [label,value] of rows) {
      const row=node('div','',label);
      row.append(node('b','',value ?? '—'));
      list.append(row);
    }
    parent.append(list);
  }
  function points(panel,row,p,ladder) {
    const summary=node('div','sq-detail-summary');
    const hero=node('div','sq-total');
    hero.append(node('small','','Level '+p.level+' • '+p.title),node('b','',SQ_XP.fmt(p.xp)+' XP'));
    const bar = node('progress');
    bar.value=p.pct;
    bar.setAttribute('aria-label','Level progress');
    summary.append(hero,bar,node('span','',p.atMax?'Max level':SQ_XP.fmt(p.toNext)+' XP to Level '+(p.level+1)));
    breakdown(summary,'XP breakdown',[
      ['Points scored',row.points_scored],['Games played',row.games_played],['Games won',row.games_won],
      ['Matches won',row.matches_won],['Milestones',row.milestones],['Award XP',row.ach_xp],['Misfire XP',row.misfire_xp]
    ]);
    summary.append(action('sq-full','Level ladder',()=>ladder.click()));
    expand(panel,summary,'XP calculations');
  }
  function awards(panel,earned,misfires,row) {
    if (!earned?.available || !misfires?.available) return;
    const summary=node('div','sq-detail-summary');
    const hero=node('div','sq-total medal');
    const records=(catalog,map)=>catalog.map(a=>[a,Number(map?.[a.code]?.cnt||0)]).filter(([,n])=>n>0);
    const wins=records(SQ_ACH.CATALOG,earned.map);
    const misses=records(SQ_MISFIRE.CATALOG,misfires.map);
    hero.append(node('small','',wins.length+' unlocked'),node('b','',row?.ach_xp==null?'Awards':'+'+row.ach_xp+' XP'));
    summary.append(hero);
    if(wins.length) breakdown(summary,'Awards earned',wins.map(([a,n])=>[a.name+(n>1?' ×'+n:''),earned.map[a.code].xp==null?'—':'+'+earned.map[a.code].xp+' XP']));
    else summary.append(node('span','','No awards earned yet.'));
    if(misses.length) breakdown(summary,'Misfires',misses.map(([a,n])=>[a.name,n]),misses.reduce((sum,[,n])=>sum+n,0)+' total');
    else summary.append(node('span','','No misfires recorded.'));
    expand(panel,summary,'All awards & misfires');
  }
  function expand(panel,summary,label) {
    const more=node('details','sq-more');
    more.append(node('summary','',label),...panel.childNodes);
    panel.append(summary,more);
  }
  function portrait(col, name) {
    const p = window.__sqPlayerStatsPlayers?.find(item=>item.name===name)?.raw ||
      (window.getSavedPlayers?.() || []).find(item=>item.name===name);
    const figure = node('div','sq-figure');
    figure.setAttribute('aria-hidden','true');
    if (p) __sqApplyAvatarSprite(figure,__sqAvatarIdForPlayer(p));
    else figure.textContent = name.trim().split(/\s+/).slice(0,2).map(s=>s.charAt(0)).join('');
    col.prepend(figure);
  }
  function premier(arena, rows) {
    const leaders = rows.filter(r=>r.qualifies).slice(0,3);
    if (leaders.length >= 2) {
      const pod = node('div','pw-podium');
      for (const i of [1,0,2]) {
        const r = leaders[i];
        if (!r) continue;
        const col = node('div','pw-pod p'+(i+1));
        portrait(col,r.player);
        const block = node('div','pw-pod-block');
        block.append(node('div','pw-pod-rank',i+1));
        col.append(node('div','pw-pod-name',r.player),node('div','pw-pod-avg',r.avg.toFixed(1)),block);
        pod.append(col);
      }
      arena.append(pod);
    }
    heading(arena,'Standings','Average per game');
  }
  function board(overlay, head, title) {
    const modal = head.parentNode;
    const header = node('div','sq-board-header');
    const back = modal.querySelector('.sq132-back,.sq136-back');
    const close = modal.querySelector('.sq132-close,.sq136-close');
    header.append(action('','‹',()=>back.click()), node('b','','League'), action('','×',()=>close.click()));
    header.firstChild.setAttribute('aria-label','Back');
    header.lastChild.setAttribute('aria-label','Close');
    const change = action('sq-change',title,()=>back.click());
    change.append(node('small','','Change  ﹀'));
    head.before(header,change);
    const filters = modal.querySelector('.sq136-pl-filters');
    if (filters) {
      const period = document.createElement('details');
      period.className = 'sq-period';
      const label = node('summary','','Change period');
      filters.before(period);
      period.append(label,filters);
      filters.addEventListener('click',e=>{
        if (e.target.closest('button')) {period.open=false;label.focus();}
      });
    }
  }
  function link(row, name, overlay, reopen) {
    row.tabIndex = 0;
    row.setAttribute('role','button');
    row.onclick = () => {
      const scroll = overlay.querySelector('.sq132-body,.sq136-pl-body').scrollTop;
      overlay.remove();
      window.openPlayerStatsHub(name,{returnToBoard:()=>reopen({scroll,name})});
    };
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {e.preventDefault();row.click();}
    };
  }
  function restore(overlay, target) {
    if (!target || !overlay.isConnected) return;
    const body = overlay.querySelector('.sq132-body,.sq136-pl-body');
    body.scrollTop = target.scroll;
    const row = [...body.querySelectorAll('.pw-row,.pl-row')].find(el=>
      el.querySelector('.pw-row-name,.pl-name').textContent===target.name);
    row?.focus({preventScroll:true});
  }
  const presentation = Object.freeze({detail,points,awards,reports,profile,board,link,portrait,premier,heading,restore});
  Object.defineProperty(window,'SQStandings',{
    get: () => document.body.classList.contains('sq-studio') ? presentation : undefined
  });
})();
