/* SC-004: network authority around the canonical engine, never another scorer. */
(function(){
  'use strict';
  let transport;
  const completions=new Map();
  const clone=value=>JSON.parse(JSON.stringify(value));
  const current=()=>typeof state!=='undefined'?state:window.state;
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // Use the canonical scoring engine with ephemeral IDs only. This adapter has
  // no credentials, network calls, recovery queue or profile operations.
  function guestBoard(){
    const ids=new Set();
    const validate=rows=>{
      if(rows.some(p=>p.id!=null))throw new Error('Guest players only');
      return rows;
    };
    return Object.freeze({
      pendingCompletions:()=>[],pendingTraining:()=>[],retryGoEvents:async()=>{},
      hasController:id=>ids.has(id),
      async createMatch(body,key,begin){
        const id=crypto.randomUUID();
        const rows=validate(body.roster);
        ids.add(id);
        begin({match_id:id,roster:rows,mode:body.mode,local:true});
      },
      async command(action,id,body={}){
        if(!ids.has(id))throw new Error('No local match');
        switch(action){
          case 'reserve_game':return {game_id:crypto.randomUUID(),game_number:body.game_number,status:'pending'};
          case 'reset_game':return {game_id:body.game_id,status:'pending'};
          case 'update_roster':return {roster:validate(body.roster)};
          case 'resume':return {games:[]};
          case 'cleanup_match': case 'revoke_controller':ids.delete(id);break;
          case 'cleanup_game': case 'renew': break;
          default:throw new Error('Unavailable in guest mode');
        }
        return {local:true};
      },
      async completeGame(id,body){
        if(!ids.has(id))throw new Error('No local match');
        return {local:true,match_id:id,game_id:body.game_id,id:body.game_id};
      }
    });
  }
  function client(){
    if(transport) return transport;
    if(window.SQ_ENTRY?.guest)return transport=guestBoard();
    const cfg=window.SQ_SECURITY_CONFIG||{};
    const base=cfg.supabaseUrl||(typeof SUPABASE_URL!=='undefined'?SUPABASE_URL:'');
    const key=cfg.publicKey||(typeof SUPABASE_ANON!=='undefined'?SUPABASE_ANON:'');
    transport=window.createSc004Client({endpoint:cfg.endpoint||base+'/functions/v1/sq-match-control',publicKey:key,
      storage:localStorage,getPlayerToken:id=>window.SQ_PLAYER.token(id),getAdminToken:async()=>window.SQ_ADMIN_AUTH?.getToken(),
      allowLocalFixture:cfg.allowLocalFixture===true});
    return transport;
  }
  let noticeTimer;
  function notice(message,error){
    clearTimeout(noticeTimer);
    let el=document.getElementById('sqSecurityStatus');
    if(!el){el=document.createElement('div');el.id='sqSecurityStatus';el.className='cloud-status';el.setAttribute('role','status');el.style.cssText='position:fixed;top:8px;bottom:auto;left:8px;right:8px;pointer-events:none;z-index:900000;background:var(--card,#171a2b);padding:12px;border:1px solid var(--warning,#ffcc66);border-radius:8px;font-size:13px';document.body.appendChild(el);}
    // Keep Finish Game and the throw pad reachable. Only explicit recovery
    // actions intercept taps, never the surrounding message or an empty bar.
    el.textContent=message;
    el.hidden=!message;
    el.style.display=message ? 'block' : 'none';
    if(error) console.warn('[SQ] secure persistence',error.code||error.message);
  }
  let startNotice;
  function canRetryStart(){ return !!startNotice && startNotice.retryState === current(); }
  function clearStartNotice(){
    if (!startNotice) return;
    startNotice.remove();
    startNotice = null;
  }
  function startFailure(error, st){
    if (current() !== st) return error;
    clearStartNotice();
    const retryable = error.code === 'network_unavailable' || error.status >= 500 ||
      error.status === 429 || error.code === 'invalid_server_response';
    const message = retryable ? 'Game could not start. Check your connection and retry.' :
      error.code === 'controller_required' || error.status === 401 || error.status === 403 ?
        'Game could not start. Match control needs recovery.' :
      error.code === 'invalid_guest' ? 'Choose a different guest name.' :
      error.code === 'missing_player_id' ? 'Select the saved player again to confirm their identity.' :
      'Game could not start. Check the player names and match settings.';
    const el = document.createElement('div');
    startNotice = el;
    el.id = 'sqStartStatus';
    el.setAttribute('role','alert');
    el.style.cssText = 'position:fixed;top:8px;left:8px;right:8px;z-index:900000;background:var(--card,#171a2b);padding:12px;border:1px solid var(--warning,#ffcc66);border-radius:8px';
    el.textContent = message;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    if (retryable) el.retryState = st;
    button.textContent = retryable ? 'Retry Start' : 'Close';
    button.onclick = () => {
      clearStartNotice();
      if (retryable && current() === st && st.__sqStartPending) startNewGame(true);
    };
    el.appendChild(button);
    document.body.appendChild(el);
    return error;
  }
  function failure(error){
    const code=String(error?.code||error?.message||'');
    const msg=/controller|required|denied|expired/.test(code)?'Match recovery needs valid control authority. Your board is preserved; retry after reconnecting or contact the owner.':/held/.test(code)?'Saving is temporarily held. Your completed board and pending save are preserved. Retry Finish Game when service resumes.':/cache|pending_payload/.test(code)?'Recovery storage is unavailable or another save is pending. Your board is preserved; retry Finish Game before starting another game.':'Cloud save unavailable. Your board and pending save are preserved. Retry Finish Game when connected.';
    notice(msg,error);try{if(typeof toast==='function')toast(msg);}catch(_){}
    return error;
  }
  function realIndexes(st){return(st.players||[]).map((p,i)=>({p,i})).filter(({p})=>!(p?.isShadow||p?.virtual||p?.shadow||p?.shadowId||p?.type==='shadow')).map(x=>x.i);}
  function mode(st){
    if(String(st.match?.practiceType||'').toLowerCase()==='vsshadow')return'vs_shadow';
    return typeof __sqComputeGameMode==='function'?__sqComputeGameMode():'practice';
  }
  function playerId(player){
    if (player.type === 'guest') return null;
    const id = player.id || player.player_id;
    return UUID.test(id || '') ? id : null;
  }
  function roster(st, display=false){
    return realIndexes(st).map(index => {
      const player = st.players[index];
      const id = playerId(player);
      const name = String(player.name || '').trim();
      if (!id && player.type === 'registered')
        throw new window.Sc004Error('missing_player_id');
      if (!id && (!name || [...name].length > 80 || ['shadow','vs shadow'].includes(name.toLowerCase())))
        throw new window.Sc004Error('invalid_guest');
      const item = id ? {id, name} : {name};
      if (display) {
        for (const key of ['initials','avatar_id','nickname','display_name']) {
          if (player[key] != null) item[key] = key==='avatar_id' && player[key]>32 ? 10 : player[key];
        }
      }
      return item;
    });
  }
  function targetWins(match){
    const value = Number(match.targetWins ?? 1);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new window.Sc004Error('invalid_target');
    return value;
  }
  function rules(st){
    const out={};const m=st.match||{};
    for(const k of ['gameFormat','gameVariant','tournament','tournamentType','tournamentRules','strictTimer','throwLimitSeconds','startTarget']){
      const value=m[k]??st[k];if(value!==undefined&&value!==null)out[k]=clone(value);
    }
    return out;
  }
  function updateMatchReceipt(st,receipt){
    st.match.id=receipt.match_id;st.match.securityVersion=1;st.match.__sqRoster=receipt.roster;
    st.match.__sqControllerMode=receipt.mode||st.match.__sqControllerMode;
    if(receipt.recovery==='memory_only')notice('Match control is available only in this tab because storage is unavailable. Keep this tab open until the game is saved.');
  }
  async function syncRoster(players){
    const st=current();const m=st.match||{};
    if(!m.securityVersion||!client().hasController(m.id))throw new window.Sc004Error('controller_required');
    const snapshot={...st,players:players||st.players};
    const result=await client().command('update_roster',m.id,{roster:roster(snapshot,true)});
    m.__sqRoster=result.roster;m.__sqControllerMode=result.mode;
    if(st.__sqGameControl)st.__sqGameControl.roster=clone(result.roster);
    return result;
  }
  async function updateDisplay(index,fields){
    const st=current();if(!Number.isInteger(index)||!realIndexes(st).includes(index)||!fields||Object.keys(fields).some(k=>!['initials','avatar_id','nickname','display_name'].includes(k)))throw new window.Sc004Error('invalid_display_patch');
    const players=clone(st.players);Object.assign(players[index],fields);
    window.__sqSecurityInputBlocked=true;
    try{await syncRoster(players);if(current()!==st)throw new window.Sc004Error('game_state_changed');st.players[index]=players[index];if(typeof save==='function')save();if(typeof updateUI==='function')updateUI();return players[index];}
    catch(error){throw failure(error);}
    finally{window.__sqSecurityInputBlocked=false;}
  }
  async function prepareNewGame({starting=false}={}){
    const st=current();if(st.__sqSecurityPreparing)throw new window.Sc004Error('preparation_in_flight');
    if((st.__sqCompletionSnapshot&&!st.__sqAcceptedGameReceipt)||client().pendingCompletions().some(x=>x.match_id===st.match?.id))throw failure(new window.Sc004Error('pending_completion_required'));
    clearStartNotice();
    if (starting) st.__sqStartPending = true;
    st.__sqSecurityPreparing=true;window.__sqSecurityInputBlocked=true;
    try{
      const gameMode=mode(st);const m=st.match||(st.match={});
      const series=gameMode!=='vs_shadow'&&(m.mode==='match'||m.gameFormat==='match_play'||Number(m.targetWins)>1||m.tournament===true);
      const previous=st.__sqGameControl;
      const separate=!series&&['practice','vs_shadow'].includes(gameMode)&&previous&&m.id===previous.match_id&&st.__sqAcceptedGameReceipt?.game_id===previous.game_id;
      if(!m.securityVersion||separate){
        if (!m.__sqInitiationKey || (separate && m.id === previous.match_id && !m.__sqNextInitiation)) {
          m.__sqInitiationKey = crypto.randomUUID();
          if (separate) m.__sqNextInitiation = true;
        }
        if (typeof save === 'function') save();
        await client().createMatch({
          mode:gameMode, roster:roster(st), target_wins:targetWins(m),
          match_format:series ? 'series' : 'single', rules:rules(st)
        }, m.__sqInitiationKey, issued => {
          if (current() !== st || st.match !== m) throw new window.Sc004Error('game_state_changed');
          updateMatchReceipt(st,issued);
          m.__sqServerSingle = !series;
          delete m.__sqNextInitiation;
          if (typeof save === 'function') save();
        });
      }else{
        if (starting && typeof save === 'function') save();
        if(!client().hasController(m.id))throw new window.Sc004Error('controller_required');
        await client().command('renew',m.id);
        if (current() !== st || st.match !== m) throw new window.Sc004Error('game_state_changed');
        await syncRoster();
      }
      const number=m.__sqServerSingle?1:Math.max(1,(m.history||[]).length+1);
      const slot=await client().command('reserve_game',m.id,{game_number:number});
      if (current() !== st || st.match !== m) throw new window.Sc004Error('game_state_changed');
      if(slot.status!=='pending')throw new window.Sc004Error('accepted_game_immutable');
      st.__sqGameControl={match_id:m.id,game_id:slot.game_id,game_number:slot.game_number,mode:m.__sqControllerMode,roster:clone(m.__sqRoster)};
      delete st.__sqAcceptedGameReceipt;delete st.__sqCompletionSnapshot;
      try{if(typeof save==='function')save();}catch(_){}
      return slot;
    }catch(error){throw startFailure(error, st);}
    finally{st.__sqSecurityPreparing=false;window.__sqSecurityInputBlocked=false;}
  }
  async function resume(){
    const st=current();const control=st.__sqGameControl;
    if (st.__sqStartPending || !st.score?.some(rows => rows?.length))
      throw new window.Sc004Error('start_confirmation_required');
    if(!st.match?.securityVersion){await recoverFreshLegacy();return resume();}
    if(!control||!client().hasController(control.match_id))throw failure(new window.Sc004Error('controller_required'));
    try{
      const receipt=await client().command('resume',control.match_id);
      const slot=(receipt.games||[]).find(x=>x.game_id===control.game_id);
      if(!slot||slot.status==='cleaned')throw new window.Sc004Error('game_recovery_denied');
      if(slot.status==='completed'){
        const pending=client().pendingCompletions().some(entry=>entry.game_id===slot.game_id);
        st.__sqAcceptedGameReceipt=pending ? await client().retryCompletion(slot.game_id) :
          slot.receipt || {game_id:slot.game_id, match_id:control.match_id};
        flushAcceptedVisits(slot.game_id);
      }
      await client().command('renew',control.match_id);
      return receipt;
    }catch(error){throw failure(error);}
  }
  const normalize=value=>Array.isArray(value)?value.map(x=>x===undefined?null:normalize(x)):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,normalize(value[k])])):value;
  const canonical=value=>JSON.stringify(normalize(value));
  const historyTotals=history=>(history||[]).map(game=>({totals:game?.totals||[]}));
  async function recoverFreshLegacy(){
    const st=current(),m=st.match||{},oldId=m.id;
    if(m.securityVersion||(m.history||[]).length||!UUID.test(oldId||''))throw failure(new window.Sc004Error('controller_required'));
    const read=window.sb;if(!read?.from)throw failure(new window.Sc004Error('legacy_lookup_unavailable'));
    const result=await read.from('matches').select('id').eq('id',oldId).maybeSingle();
    if(result.error)throw failure(new window.Sc004Error('legacy_lookup_unavailable'));
    if(result.data)throw failure(new window.Sc004Error('owner_recovery_required'));
    if(current()!==st)throw new window.Sc004Error('game_state_changed');
    const before=canonical(st.score);
    await prepareNewGame(); // Issues fresh IDs while preserving the existing engine board.
    if(current()!==st||canonical(st.score)!==before||m.id===oldId)throw new window.Sc004Error('recovery_board_changed');
    notice('Your unfinished board is preserved in a newly issued match.');return st.__sqGameControl;
  }
  function hasCachedController(st){try{return !!st?.__sqGameControl&&client().hasController(st.__sqGameControl.match_id);}catch(_){return false;}}
  async function recoverLegacy(settings){
    const st=current(),m=st.match||{};
    if(m.securityVersion||!UUID.test(m.id||'')||String(m.practiceType||'').toLowerCase()==='vsshadow')throw new window.Sc004Error('legacy_recovery_denied');
    if(st.__sqAwardInFlight||st.__sqSecurityPreparing)throw new window.Sc004Error('preparation_in_flight');
    await window.SQ_ADMIN_AUTH.require();
    const before=clone(st),receipt=await client().recoverLegacyMatch(m.id,settings);
    if(current()!==st||canonical(st.score)!==canonical(before.score)||canonical(st.players)!==canonical(before.players))throw new window.Sc004Error('recovery_board_changed');
    const cached=realIndexes(st).map(i=>st.players[i]),issued=receipt.roster||[];
    if(cached.length!==issued.length||cached.some(p=>!issued.some(q=>String(p.name||'').trim().toLowerCase()===String(q.name||'').trim().toLowerCase()&&(!UUID.test(p.id||p.player_id||'')||String(p.id||p.player_id).toLowerCase()===String(q.id||'').toLowerCase()))))throw new window.Sc004Error('legacy_roster_mismatch');
    if(canonical(historyTotals(m.history))!==canonical(historyTotals(receipt.history))||issued.some((p,i)=>{const index=cached.findIndex(q=>String(q.name||'').trim().toLowerCase()===String(p.name||'').trim().toLowerCase());return Number(m.wins?.[index]||0)!==Number(receipt.wins?.[i]||0);}))throw new window.Sc004Error('legacy_history_mismatch');
    if(Number(receipt.game_number)!==(receipt.history||[]).length+1||!['official','practice','turbo'].includes(receipt.mode)||![1,2,3,4,5].includes(Number(receipt.target_wins)))throw new window.Sc004Error('legacy_scope_mismatch');
    updateMatchReceipt(st,receipt);m.__sqServerSingle=receipt.match_format==='single';m.targetWins=receipt.target_wins;m.gameNumber=receipt.game_number;
    st.__sqGameControl={match_id:receipt.match_id,game_id:receipt.game_id,game_number:receipt.game_number,mode:receipt.mode,roster:clone(receipt.roster)};
    delete st.__sqAcceptedGameReceipt;delete st.__sqCompletionSnapshot;
    if(typeof save==='function')save();await resume();return receipt;
  }
  function offerLegacyRecovery(){
    const st=current(),m=st?.match||{};if(m.securityVersion||!UUID.test(m.id||''))return;
    const status=document.getElementById('sqSecurityStatus');if(!status||status.querySelector('[data-sq-owner-recovery]'))return;
    const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='OWNER RECOVERY';button.dataset.sqOwnerRecovery='1';button.style.pointerEvents='auto';
    button.onclick=async()=>{
      try{await window.SQ_ADMIN_AUTH.require();}catch(error){failure(error);return;}
      const series=m.mode==='match'||m.gameFormat==='match_play'||Number(m.targetWins)>1||m.tournament===true;
      const settings={target_wins:targetWins(m),match_format:series?'series':'single',mode:mode(st),rules:rules(st)};
      if(!['official','practice','turbo'].includes(settings.mode)){notice('This legacy mode needs owner review. Your board remains preserved.');return;}
      const overlay=document.createElement('div');overlay.className='modal-backdrop';overlay.id='sqLegacyRecovery';
      const modal=document.createElement('div');modal.className='modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.style.maxWidth='420px';
      const title=document.createElement('h3');title.textContent='Recover unfinished match';
      const body=document.createElement('div');body.className='modal-body';
      const summary=document.createElement('p');summary.textContent='Match '+m.id+' · '+settings.mode.toUpperCase()+' · first to '+settings.target_wins+' wins. The server must verify the saved participants, history and wins. Your current board stays intact.';
      const label=document.createElement('label'),confirm=document.createElement('input');confirm.type='checkbox';confirm.id='sqLegacyRecoveryConfirmed';label.style.cssText='display:flex;align-items:center;gap:8px;min-height:44px';label.append(confirm,document.createTextNode(' I confirm this match mode, rules and target wins.'));
      const provenance=document.createElement('p');provenance.textContent=(settings.match_format==='series'?'Match series. ':'Single game. ')+(settings.mode==='turbo'?'Starts at 17, with strict 20 second turns. ':'Standard starting round. ')+(m.tournament?'Tournament match.':'');
      const error=document.createElement('p');error.setAttribute('role','status');
      const footer=document.createElement('div');footer.className='modal-footer';
      const cancel=document.createElement('button');cancel.className='btn';cancel.textContent='Cancel';cancel.onclick=()=>overlay.remove();
      const recover=document.createElement('button');recover.className='btn primary';recover.textContent='RECOVER MATCH';recover.disabled=true;confirm.onchange=()=>{recover.disabled=!confirm.checked;};
      recover.onclick=async()=>{recover.disabled=true;try{await recoverLegacy(settings);overlay.remove();if(typeof show==='function')show('game');if(typeof buildEverythingChunked==='function')await buildEverythingChunked();if(typeof updateUI==='function')updateUI();notice('Owner recovery verified. Your board is preserved.');}catch(e){error.textContent='Recovery could not be verified: '+String(e.code||e.message)+'. Your cached board is preserved.';recover.disabled=false;}};
      body.append(summary,provenance,label,error);footer.append(cancel,recover);modal.append(title,body,footer);overlay.append(modal);document.body.appendChild(overlay);confirm.focus();
    };status.appendChild(button);
  }
  function canThrow(){const st=current();return !st.__sqStartPending&&!!st.score?.[st.currentPlayer || 0]?.length&&!window.__sqSecurityInputBlocked&&!!st.__sqGameControl&&client().hasController(st.__sqGameControl.match_id)&&!st.__sqAcceptedGameReceipt&&!st.__sqCompletionSnapshot;}
  function canDiscard(){const st=current();if(window.__sqSecurityInputBlocked || st.__sqSecurityPreparing){notice('Wait for the current match update to finish. Your board is preserved.');return false;}if(st.__sqAwardInFlight||(st.__sqCompletionSnapshot&&!st.__sqAcceptedGameReceipt)||client().pendingCompletions().some(x=>x.match_id===st.match?.id)){notice('A completed game is awaiting acceptance. Retry Finish Game before resetting or ending this match.');return false;}return true;}
  function completedVisits(st, gameId){
    const visits = [];
    for (const index of realIndexes(st)) {
      const player = st.players[index];
      const id = playerId(player);
      if (!UUID.test(id || '')) continue;
      for (let round = 0; round < 14; round++) {
        const throws = (st.history || []).filter(entry => entry.player === index && entry.round === round &&
          entry.recorded_at && Number.isInteger(entry.dartIndex));
        if (throws.length) visits.push({game_id:gameId, player_id:id, round_number:round+1, go_number:1,
          started_at:throws[0].recorded_at, ended_at:throws.at(-1).recorded_at});
      }
    }
    return visits;
  }
  function flushAcceptedVisits(gameId){
    void client().retryGoEvents(gameId).catch(error => notice('Game accepted; turn history is queued for retry when connected.',error));
  }
  async function completeCurrentGame(canonicalPayload){
    const st=current();const control=st.__sqGameControl;if(!control)throw failure(new window.Sc004Error('controller_required'));
    if(st.__sqAcceptedGameReceipt?.game_id===control.game_id)return st.__sqAcceptedGameReceipt;
    if(typeof unresolvedDrawPlayers==='function' && unresolvedDrawPlayers().length) return null;
    if(completions.has(control.game_id))return completions.get(control.game_id);
    const job=(async()=>{
      try{
        // Freeze before the first network call, including renewal. The retry
        // queue owns the same players, board and visit IDs across a reload.
        if (!st.__sqCompletionSnapshot) {
          const body = typeof canonicalPayload === 'function' ? canonicalPayload() : canonicalPayload;
          const snapshot = clone(body || __sqBuildCompletedGamePayload());
          snapshot.state.players = roster(st, true).map(player => ({id:null, ...player}));
          st.__sqCompletionSnapshot = snapshot;
          if (typeof save === 'function') save();
        }
        const receipt = await client().completeGame(control.match_id, st.__sqCompletionSnapshot,
          completedVisits(st, control.game_id), true);
        st.__sqAcceptedGameReceipt=receipt;
        try{if(typeof save==='function')save();}catch(_){}
        try{window.__sqClearGamesTruthCache?.('secure-completion');}catch(_){}
        notice('');flushAcceptedVisits(receipt.game_id);
        return receipt;
      }catch(error){throw failure(error);}
      finally{completions.delete(control.game_id);}
    })();completions.set(control.game_id,job);return job;
  }
  async function endGame(){
    if (!canDiscard()) return false;
    const st = current();
    const control = st.__sqGameControl;
    if (!control || st.__sqAcceptedGameReceipt) return false;
    window.__sqSecurityInputBlocked = true;
    try {
      // Ending a game keeps the series alive. Only ending a match retires it.
      const slot = await client().command('reset_game', control.match_id, {game_id:control.game_id});
      if (current() !== st || slot.game_id !== control.game_id || slot.status !== 'pending')
        throw new window.Sc004Error('receipt_scope_mismatch');
      return true;
    } finally {
      window.__sqSecurityInputBlocked = false;
    }
  }
  async function abandon(){
    const st=current();const control=st.__sqGameControl;if(!control)return;
    if(!canDiscard())throw failure(new window.Sc004Error('pending_completion_required'));
    if(!st.__sqAcceptedGameReceipt){await client().command('cleanup_game',control.match_id,{game_id:control.game_id});
      if(!(st.match?.history||[]).length)await client().command('cleanup_match',control.match_id);}
    window.SQSecondary?.stop();
    delete st.__sqGameControl;
  }
  window.SQ_SECURITY=Object.freeze({ready:async()=>client(),createPlayer:(body,id)=>client().createPlayer(body,id),admin:body=>client().admin(body),recoverLegacyMatch:(...args)=>client().recoverLegacyMatch(...args),command:(...args)=>client().command(...args),completeGame:(...args)=>client().completeGame(...args),pendingCompletions:()=>client().pendingCompletions(),createTraining:(...args)=>client().createTraining(...args),completeTraining:(...args)=>client().completeTraining(...args),retryTraining:id=>client().retryTraining(id),pendingTraining:()=>client().pendingTraining(),visit:body=>client().visit(body),retryCompletion:id=>client().retryCompletion(id)});
  window.SQ_GAMEPLAY=Object.freeze({prepareNewGame,clearStartNotice,canRetryStart,playerId,resume,recoverFreshLegacy,recoverLegacy,offerLegacyRecovery,hasCachedController,canThrow,canDiscard,syncRoster,updateDisplay,completeCurrentGame,endGame,abandon,failure,notice});
  async function retryPending(){
    for(const item of client().pendingCompletions()){
      const receipt=await client().retryCompletion(item.game_id);const st=current();
      if(st.__sqGameControl?.game_id===receipt.game_id){st.__sqAcceptedGameReceipt=receipt;if(st.finished&&!st.gameAwarded&&typeof awardAndShowLeaderboard==='function')await awardAndShowLeaderboard();}
    }
    for(const item of client().pendingTraining())await client().retryTraining(item.training_id);
    await client().retryGoEvents();
    notice('Pending saves accepted.');
    noticeTimer = setTimeout(() => notice(''), 2500);
  }
  window.SQ_RETRY_PENDING=()=>retryPending().catch(failure);
  function pendingNotice(){
    try {
      if (!client().pendingCompletions().length && !client().pendingTraining().length) return;
    } catch (error) {
      notice('Recovery storage is unavailable. Keep this tab open.', error);
      return;
    }
    notice('A completed game or training session is queued for recovery.');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.style.pointerEvents = 'auto';
    button.textContent = 'RETRY SAVE';
    button.onclick = window.SQ_RETRY_PENDING;
    document.getElementById('sqSecurityStatus').appendChild(button);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',pendingNotice,{once:true});else setTimeout(pendingNotice,0);
  let renewing=false;
  async function heartbeat(){
    if(renewing||navigator.onLine===false)return;renewing=true;
    try{
      const st=current(),control=st?.__sqGameControl;
      if(control&&client().hasController(control.match_id))await client().command('renew',control.match_id);
      const training=window.__sqTrainingControl;if(training)await client().command('renew_training',training.training_id);
    }catch(error){notice('Control renewal is unavailable. Your current board/session is preserved.',error);}
    finally{renewing=false;}
  }
  if(typeof window.setInterval==='function')window.setInterval(heartbeat,60*60*1000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void heartbeat();});
  window.addEventListener('online',()=>{void heartbeat();try{void client().retryGoEvents().catch(error=>notice('Turn history remains queued.',error));}catch(_){} });
})();
