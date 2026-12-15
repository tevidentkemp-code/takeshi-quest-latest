/* Player sessions are independent of the public read client and admin sign-in. */
(() => {
  'use strict';
  const gate=window.SQ_ENTRY;
  if(gate.guest){
    window.SQ_PLAYER=Object.freeze({currentProfile:async()=>null,open:()=>{},canCreate:()=>false,register:()=>{}});
    return;
  }
  const entry = new URL(location.href);
  const scan = entry.hash.match(/^#sqJoin=([0-9a-f-]{36})$/i)?.[1];
  const invite = !!scan || entry.searchParams.get('sqJoin') === '1';
  const returning = entry.searchParams.get('sqLogin') === '1';
  const code = returning && entry.searchParams.get('code');
  const intentKey='sq.entry.intent';
  let intent=sessionStorage.getItem(intentKey)||'login';
  sessionStorage.removeItem(intentKey);
  const home = location.origin + location.pathname;
  if (returning || invite) history.replaceState(history.state, '', home);

  let auth, identity, generation = 0, dialog, opener;
  let problem = '', account = null, recent = null;
  let loading, exchanging = false;
  function refresh() {
    loading = loadAccount();
    return loading;
  }
  // Keep a slow response out of a newer session or setup.
  async function currentProfile() {
    let observed;
    do { observed = loading; await observed; } while (loading !== observed);
    return account?.profile || null;
  }
  async function scores(profile, turn) {
    try {
      const source = window.sb.from('v_player_game_scores_official_clean');
      const fields = 'game_id,ts,score,player_id,player_id_alt';
      const query = () => source.select(fields).order('ts',{ascending:false}).limit(5);
      const byId = query().or('player_id.eq.'+profile.id+',player_id_alt.eq.'+profile.id);
      const results = await Promise.all([byId, ...(account.legacy ?
        [query().is('player_id',null).is('player_id_alt',null).eq('player_name',profile.name)] : [])]);
      if (turn !== generation) return;
      if (results.some(r=>r.error || !Array.isArray(r.data))) throw new Error();
      recent = results.flatMap(r=>r.data).sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts)).slice(0,5);
    } catch {
      if (turn !== generation) return;
      recent = false;
    }
    const node = dialog?.querySelector('.sq-recent');
    if (node) showScores(node);
  }
  function showScores(node) {
    node.replaceChildren(element('small','RECENT OFFICIAL SCORES'));
    if (!recent || !recent.length) {
      node.append(element('p',recent === false ? 'Scores unavailable' : recent ? 'No scores found' : 'Loading scores…'));
      return;
    }
    const values = recent.map(r=>String(r.score)+(r.player_id || r.player_id_alt ? '' : '*'));
    node.append(element('strong',values.join('  ·  ')));
    if (values.some(v=>v.endsWith('*'))) node.append(element('small','* Older score matched by name only'));
  }
  async function token(expectedUser) {
    const {data, error} = await client().getSession();
    if (error || !identity || (expectedUser && expectedUser !== identity.id) || data.session?.user.id !== identity.id) throw new Error();
    return data.session.access_token;
  }
  async function command(action, body) {
    const transport = await window.SQ_SECURITY.ready();
    return transport.playerAccount(action, body);
  }
  function client() {
    if (!auth) {
      auth = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, {
        auth: {storageKey:'sq.player.auth.v1', flowType:'pkce', persistSession:true,
          autoRefreshToken:true, detectSessionInUrl:false}
      }).auth;
      auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && !exchanging && session?.user.id !== identity?.id)) {
          // Avoid awaiting another Auth call under the SDK lock.
          setTimeout(() => refresh(), 0);
        }
      });
    }
    return auth;
  }

  async function loadAccount() {
    const turn = ++generation;
    let user = null, errorText = '';
    try {
      const {data, error} = await client().getSession();
      if (error) throw error;
      if (data.session) {
        const checked = await auth.getUser(data.session.access_token);
        user = checked.data?.user;
        if (checked.error || !user?.email_confirmed_at || user.is_anonymous !== false) {
          user = null;
          throw new Error();
        }
      }
    } catch {
      errorText = 'Could not verify your account. Check your connection and retry.';
    }
    if (turn !== generation) return;
    identity = user;
    account = null;
    recent = null;
    if (identity) {
      try {
        const result = await command('link_status');
        if (turn !== generation) return;
        account = result;
        if (account.profile && gate.active) void scores(account.profile,turn);
      } catch {
        if (turn !== generation) return;
        errorText = 'Your character could not be loaded. Retry before registering.';
      }
    }
    problem = errorText;
    window.dispatchEvent(new CustomEvent('sq:profile',{detail:account?.profile?.name}));
    if(gate.adminReturn && account?.profile && !gate.active){admit();return;}
    if(gate.active && !account?.profile){ gate.leave(); return; }
    if (dialog?.open && !dialog.dataset.invite) hub();
  }
  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function close() {
    if (dialog?.finish) return dialog.finish();
    dialog?.close();
    dialog?.remove();
    dialog = null;
    if (opener?.isConnected) opener.focus();
  }
  function button(label, action, primary=false, icon='') {
    const b = element('button', label, primary ? 'btn primary' : 'btn');
    b.type = 'button';
    if (icon) b.classList.add(icon);
    b.onclick = async () => {
      if (b.disabled) return;
      const panel = b.closest('section');
      if (panel?.hasAttribute('aria-busy')) return;
      panel?.setAttribute('aria-busy','true');
      try { await action(); }
      catch {
        if (panel?.isConnected) panel.querySelector('[role=status]').textContent =
          'Could not complete that step. Check your connection and try again.';
      } finally { panel?.removeAttribute('aria-busy'); }
    };
    return b;
  }
  function screen(title, subtitle, back=hub) {
    if (!dialog) {
      opener = document.activeElement;
      dialog = element('dialog');
      dialog.id = 'sqAccount';
      dialog.setAttribute('aria-labelledby','sqAccountTitle');
      document.body.append(dialog);
      dialog.oncancel = e => { e.preventDefault(); close(); };
      dialog.onclick = e => { if (e.target === dialog) close(); };
      dialog.showModal();
    }
    const head = element('header');
    const heading = element('h2', title);
    heading.id = 'sqAccountTitle';
    heading.tabIndex = -1;
    if (back && back !== close) head.append(button('Back', back, false, 'sq-back'));
    head.append(heading,button('Close',close,false,'sq-close'));
    const body = element('section');
    const status = element('p');
    status.setAttribute('role','status');
    if (joinMessage && title !== 'Join by QR') body.append(element('p',joinMessage));
    if (subtitle) body.append(element('p',subtitle));
    body.append(status);
    const inner = element('article');
    inner.append(head,body);
    dialog.replaceChildren(inner);
    heading.focus();
    return {body, status, add:(...nodes) => status.before(...nodes)};
  }
  async function google() {
    sessionStorage.setItem(intentKey,intent);
    const {error} = await client().signInWithOAuth({provider:'google',
      options:{redirectTo:home+'?sqLogin=1', queryParams:{prompt:'select_account'}}});
    if (error) throw error;
  }
  function profileList(items) {
    const list = element('select');
    list.setAttribute('aria-label','Choose player');
    list.add(new Option('Choose player',''));
    list.required = true;
    for (const item of items) list.add(new Option(item.name,item.id));
    return list;
  }
  function choose() {
    const {add}=screen('Player Hub','',close);
    add(button('Link existing player',connectProfile,true,'sq-connect'),
      button('Create new player',createCharacter,false,'sq-new'),button('Delete account',removeAccount,false,'sq-danger'),button('Sign out',signOut,false,'sq-signout'));
  }
  async function connectProfile() {
    const {body,add,status} = screen('Link player','',close);
    status.textContent = 'Loading players…';
    try {
      const {items} = await command('link_choices');
      if (!body.isConnected) return;
      if (!items.length) {
        status.textContent='No unlinked profiles. Ask your host if yours is missing.';
        add(button('Create new player',createCharacter,true));
        return;
      }
      const list = profileList(items);
      const pin = element('input');
      pin.placeholder = '4-digit friends PIN';
      pin.setAttribute('aria-label','Player PIN');
      pin.type='text';
      pin.inputMode='numeric';
      pin.autocomplete='off';
      pin.pattern='[0-9]{4}';
      pin.maxLength=4;
      pin.required=true;
      const proceed = button('Link player',async () => {
        if (!list.reportValidity() || !pin.reportValidity()) return;
        const payload = {player_id:list.value,pin:pin.value};
        pin.value='';
        let result;
        try { result=await command('link_claim',payload); }
        catch (e) {
          if (e.status===409) {
            await refresh();
            const notice=dialog?.querySelector('[role=status]');
            if (notice && !account?.profile) notice.textContent='That player is no longer available.';
            return;
          }
          status.textContent=e.status===429 ? 'Too many attempts. Try again in 15 minutes.'
            : 'Could not check your PIN. Reopen the Hub to retry.';
          return;
        }
        if (!result.linked) {
          status.textContent='PIN incorrect. Check with your host.';
          pin.focus();
          return;
        }
        await refresh();
        if (joining && account?.profile) await finishPlace();
        if (account?.profile) admit();
      },true);
      list.onchange=()=>{pin.value='';status.textContent='';};
      pin.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();proceed.click();}};
      status.textContent='';
      add(element('p','Choose your profile and enter the friends PIN.'),list,pin,proceed,button('Continue as guest',gate.asGuest));
    } catch {
      status.textContent='Could not load players.';
      add(button('Retry',connectProfile));
    }
  }
  function unlink() {
    const linkId=account.linkId;
    const {add,status}=screen('Unlink player','Disconnect '+account.profile.name+'? All scores stay with the player. You can reconnect with the friends PIN.');
    add(button('Confirm unlink',async()=>{
      try { await command('link_remove',{link_id:linkId}); }
      catch(e) {
        if (e.status!==409) { status.textContent='Could not unlink. Reopen the Hub to check.'; return; }
      }
      await refresh();
    },true),button('Cancel',hub));
  }
  function createCharacter() {
    if (!identity || !account || account.needsGoogle || account.profile) return hub();
    close();
    const modal=document.getElementById('addPlayerModal');
    const shell=element('dialog');
    shell.id='sqRegistration';
    shell.setAttribute('aria-label','Register player');
    modal.before(shell);
    shell.append(modal);
    shell.oncancel=e=>{e.preventDefault();modal.querySelector('#npCloseBtn').click();};
    shell.showModal();
    const observer=new MutationObserver(()=>{
      if(!modal.classList.contains('hidden'))return;
      observer.disconnect();
      shell.close();
      shell.replaceWith(modal);
    });
    observer.observe(modal,{attributes:true,attributeFilter:['class']});
    return showAddPlayerDialog(0,identity.id);
  }
  // A scan reserves a place before OAuth. Only the scanning browser retains its proof.
  const scanKey = 'sq.join.v1';
  let joining = null, joinMessage = '';
  async function reservePlace() {
    try {
      const previous = JSON.parse(sessionStorage.getItem(scanKey) || 'null');
      const saved = previous?.expires > Date.now() ? previous : null;
      if (!scan && !saved) return;
      const id = scan || saved.invite;
      const last = JSON.parse(localStorage.getItem(scanKey) || 'null');
      const savedProof = last?.invite === id && last.expires > Date.now() && last.proof;
      const proof = (saved?.invite === id && saved.proof) || savedProof || crypto.randomUUID();
      const place = {invite:id,proof,expires:saved?.invite===id ? saved.expires : Date.now()+1800000};
      localStorage.setItem(scanKey,JSON.stringify(place));
      sessionStorage.setItem(scanKey,JSON.stringify(place));
      const reply = await command('qr_claim',{invite:id,proof});
      if (reply.status !== 'reserved') {
        sessionStorage.removeItem(scanKey);
        localStorage.removeItem(scanKey);
        joinMessage = reply.status === 'full' ? 'Game full. You can still register.' : 'Joining has closed. You can still register.';
        return;
      }
      joining = place;
      joinMessage = 'Place ' + reply.seat + ' reserved. You can play while you register.';
    } catch { joinMessage = 'Could not reserve a place. Ask the host to add you by name.'; }
  }
  async function finishPlace() {
    if (!joining || !(account?.profile || account?.pending)) return;
    const {invite,proof} = joining;
    try {
      const result = await command('qr_finish',{invite,proof});
      joinMessage = result.status === 'registered' ? 'Registration complete. Check your name on the host’s screen.' : 'Joining has closed.';
      joining = null;
      sessionStorage.removeItem(scanKey);
    } catch { joinMessage = 'Could not add your profile. Check with the host.'; }
    hub();
  }
  async function register() {
    const roster = window.sqInviteRoster?.();
    if (!roster) return;
    const {body,add,status} = screen('Join by QR','Scan once per person. You can start before everyone finishes registering.',close);
    dialog.dataset.invite = window.__sqSelectedMatchVariant === 'turbo' ? 'turbo' : 'classic';
    const proof = crypto.randomUUID();
    let invite;
    status.textContent = 'Opening places…';
    try {
      ({invite} = await command('qr_open',{proof,selected:roster.selected}));
      if (!body.isConnected) return;
      const canvas = element('canvas');
      canvas.setAttribute('aria-label','Join match QR code');
      await window.sqDrawQR(canvas,home+'#sqJoin='+invite);
      if (!body.isConnected) return;
      add(canvas);
    } catch {
      status.textContent = 'QR unavailable. Close and enter a name instead.';
      return;
    }
    const host = {invite,proof};
    let closing = false, timer, pending = false;
    const start = Date.now();
    const count = () => { status.textContent = roster.names().join(' · ') + ' ('+roster.size()+'/5)'; };
    function apply(result, allowNew) {
      if (result.status === 'expired') {
        status.textContent = 'Code expired. Close and reopen to invite players.';
        return false;
      }
      pending = roster.update(result.places,allowNew);
      count();
      return true;
    }
    function schedule() {
      if (!roster.active() || Date.now()-start >= 1800000 || (closing && !pending)) return;
      timer = setTimeout(poll,closing ? (Date.now()-start > 120000 ? 15000 : 4000) : 1800);
    }
    async function poll() {
      if (!roster.active()) return;
      const wasClosed = closing;
      try {
        const result = await command('qr_read',host);
        if (closing !== wasClosed || !apply(result,!closing)) return;
      } catch {
        if (closing !== wasClosed) return;
        status.textContent = 'Reconnecting… Check the line-up before starting.';
      }
      schedule();
    }
    dialog.finish = async () => {
      if (closing) return;
      closing = true;
      clearTimeout(timer);
      try {
        const result = await Promise.race([command('qr_close',host),
          new Promise((_,reject)=>setTimeout(reject,2000))]);
        apply(result,true);
      } catch { roster.warn(); }
      dialog.finish = null;
      close();
      schedule();
    };
    count();
    schedule();
  }
  async function signOut() {
    await endSession();
    gate.leave();
  }
  function personal(title, back=hub) {
    const ui=screen(title,'',back);
    ui.body.classList.add('sq-personal');
    return ui;
  }
  function caption(body,title,sub='') {
    const line=element('div',null,'sq-caption');
    line.append(element('b',title),element('small',sub));
    body.add(line);
  }
  function face(id) {
    const photo=element('div',null,'pp-identity-avatar');
    photo.setAttribute('aria-hidden','true');
    __sqApplyAvatarSprite(photo,id);
    return photo;
  }
  function portrait(ui,profile,label) {
    const bio=element('div',null,'sq-bio');
    const details=element('div',null,'pp-identity-copy');
    const name=element('div',profile.name,'pp-hero-name');
    const nick=element('div',profile.nickname,'pp-hero-nick');
    details.append(element('small',label),name,nick);
    bio.append(details,face(profile.avatar_id || __sqAvatarIdForPlayer(profile)));
    ui.add(bio);
    return {name,nick};
  }
  function profilePage(profile) {
    const ui=personal('Player Hub',close);
    portrait(ui,profile,'My profile');
    caption(ui,'My details','Google linked');
    const facts=element('div',null,'sq-facts');
    const full=[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.name;
    for (const [key,value] of [['Name',full],['Nickname',profile.nickname||'—'],['Avatar','No. '+__sqAvatarIdForPlayer(profile)]]) {
      const row=element('div',key);
      row.append(element('b',value));
      facts.append(row);
    }
    ui.add(facts,button('Edit profile',()=>editProfile(),true));
    caption(ui,'Your account');
    const links=element('div',null,'sq-links');
    links.append(button('My stats',()=>{
      close();
      window.openPlayerStatsHub(profile.name,{fromAccount:true});
    }),button('Account settings',settings));
    for(const link of links.children) link.setAttribute('aria-label',link.textContent);
    ui.add(links,button('Sign out',signOut,false,'sq-signout'));
  }
  function editProfile(draft) {
    const profile=account.profile;
    const link_id=account.linkId;
    draft ||= {first_name:profile.first_name||profile.name,last_name:profile.last_name||'',
      nickname:profile.nickname||'',avatar_id:__sqAvatarIdForPlayer(profile)};
    const ui=personal('Edit profile');
    const preview=portrait(ui,{...profile,avatar_id:draft.avatar_id},'Preview');
    const change=button('Change avatar',()=>avatars(draft));
    change.classList.add('sq-change-avatar');
    change.setAttribute('aria-label','Change avatar');
    change.prepend(face(draft.avatar_id));
    const fields=element('div',null,'sq-fields');
    const update=()=>{
      const first=draft.first_name.trim(), last=draft.last_name.trim();
      preview.name.textContent=first===(profile.first_name||profile.name) && last===(profile.last_name||'')
        ?profile.name:(first+' '+last.slice(0,1)).trim();
      preview.nick.textContent=draft.nickname;
    };
    for(const [key,title] of [['first_name','First name'],['last_name','Last name'],['nickname','Nickname']]){
      const label=element('label',title);
      const input=element('input');
      input.name=key;
      input.value=draft[key];
      input.required=key==='first_name';
      input.maxLength=80;
      input.oninput=()=>{draft[key]=input.value;update();};
      label.append(input);
      fields.append(label);
    }
    update();
    ui.add(change,fields,element('p','Your first name and surname initial appear on the scoreboard. Use an alias or leave your surname blank. Other players can see your details.'),
      button('Save changes',async()=>{
        if(!draft.first_name.trim() || Object.values(draft).some(v=>/[<>]/.test(v)) || preview.name.textContent.length>80) {
          ui.status.textContent='Enter a first name and use up to 80 characters without angle brackets.';
          return;
        }
        try { await command('hub_edit',{link_id,...draft}); }
        catch(e) {
          ui.status.textContent=e.status===409?'That name is already in use. Try a different name.':'Could not save. Finish any active match and try again.';
          return;
        }
        invalidateProfile(profile);
        await refresh();
      },true),button('Cancel',hub,false,'sq-signout'));
  }
  function invalidateProfile(profile) {
    window.__sqInvalidatePlayersFetchCache?.('hub');
    if (window.__sqPlayerStatsSelectedName===profile?.name) window.__sqPlayerStatsSelectedName='';
    window.__sqPlayerStatsPlayers=[];
  }
  function avatars(draft,page=Math.floor((draft.avatar_id-1)/16),selected=draft.avatar_id) {
    const ui=personal('Choose avatar',()=>editProfile(draft));
    caption(ui,'Shateki characters','Page '+(page+1)+' of 2');
    const grid=element('div',null,'sq-faces');
    for(let id=page*16+1;id<=page*16+16;id++){
      const pick=button('',()=>{
        selected=id;
        for(const item of grid.children) item.setAttribute('aria-pressed',String(item===pick));
      });
      pick.setAttribute('aria-label','Avatar '+id);
      pick.setAttribute('aria-pressed',String(selected===id));
      pick.append(face(id));
      grid.append(pick);
    }
    ui.add(grid,button(page?'Previous 16':'Next 16',()=>avatars(draft,1-page,selected)),
      button('Use avatar',()=>editProfile({...draft,avatar_id:selected}),true));
  }
  function settings() {
    const ui=personal('My account');
    caption(ui,'Player access','Active');
    ui.add(button('Pause account',()=>{
      const review=personal('Pause account',settings);
      review.add(element('p','Your player stays linked. Automatic selection and QR entry stop until you resume. Other players can still see your scores.'),
        button('Confirm pause',()=>pause(true),true),button('Cancel',settings));
    }),button('Unlink player',unlink),
    element('p','Unlink to disconnect this player and keep their scores available for another link.'));
    const results=element('div',null,'sq-recent');
    showScores(results);
    ui.add(results);
    if(recent===false) ui.add(button('Retry',refresh));
    caption(ui,'Account deletion');
    ui.add(button('Delete account',removeAccount,false,'sq-danger'));
  }
  async function pause(paused) {
    await command('hub_pause',{link_id:account.linkId,paused});
    await refresh();
  }
  function removeAccount() {
    if (!account.linkId) return reviewDeletion('keep');
    const ui=personal('Delete account',account.paused?hub:settings);
    caption(ui,'Past results');
    ui.add(element('p','Choose how you appear in shared match history. Scores stay in place either way.'));
    let choice;
    const review=button('Review deletion',()=>reviewDeletion(choice),false,'sq-danger');
    review.disabled=true;
    const options=element('div',null,'sq-links');
    for(const [value,label,description] of [['anon','Hide my name','Replace my name with a unique Former player label.'],['keep','Keep my name','Keep my named saved player available to link again.']]){
      const pick=button(label,()=>{
        choice=value;
        for(const el of options.children) el.setAttribute('aria-pressed',String(el===pick));
        review.disabled=false;
      });
      pick.setAttribute('aria-pressed','false');
      pick.append(element('small',description));
      options.append(pick);
    }
    ui.add(options,review,button('Cancel',hub));
  }
  function reviewDeletion(history) {
    const ui=personal('Final check',account.linkId?removeAccount:hub);
    caption(ui,'Delete your Hub account?');
    if(account.linkId) ui.add(element('p',history==='anon'?'Your shared scores will show a Former player label.':'Your saved player and results will keep your scoreboard name.'));
    ui.add(element('p','This permanently removes your Hub account. Your Google account and separate Admin access are unaffected.'),
      button('Confirm deletion',()=>deleteHub(history),false,'sq-danger'),button('Cancel',hub));
  }
  async function deleteHub(history) {
    const profile=account.profile;
    try { await command('hub_delete',{link_id:account.linkId,history,confirm:'DELETE'}); }
    catch(e) {
      if (e.code==='deletion_pending') return refresh();
      throw e;
    }
    invalidateProfile(profile);
    account=null;
    recent=null;
    await signOut();
  }
  async function endSession(){
    const {error}=await client().signOut({scope:'local'});
    if(error)throw error;
  }
  function admit(){
    if(!account?.profile || !identity || account.paused || account.deletionPending)return;
    close();
    gate.enter();
    void scores(account.profile,generation);
    window.syncSavedPlayersFromCloud?.().catch(()=>{});
    window.__sqInvalidatePlayersFetchCache?.('entry');
  }
  async function start(kind){
    if(kind==='guest')return gate.asGuest();
    intent=kind;
    await loading;
    if(account?.pending||account?.refused)await refresh();
    if(!identity)return google();
    if(!account || account.paused || account.needsGoogle || account.deletionPending || account.pending)return hub();
    if(account.profile){
      if(kind==='register'){
        const ui=screen('Already registered','This Google account has a player.',close);
        ui.add(button('Continue as '+account.profile.name,admit,true),button('Switch account',google));
      } else admit();
      return;
    }
    if(account.refused && kind!=='register')return hub();
    if(kind==='register')return createCharacter();
    return connectProfile();
  }
  async function requested(){
    await refresh();
    if(account?.pending && joining)await finishPlace();
    hub();
  }
  async function reviewPlayers(){
    const ui=screen('Registrations','',close);
    ui.status.textContent='Checking requests…';
    try{
      const {items}=await window.sqAdminAction({operation:'applications'});
      if(!ui.body.isConnected)return;
      ui.status.textContent=items.length?'':'No pending registrations.';
      for(const item of items){
        ui.add(button(item.name,()=>review(item)));
      }
    }catch{
      ui.status.textContent='Could not check registrations.';
      ui.add(button('Retry',reviewPlayers));
    }
  }
  function review(item){
    const ui=screen('Review player',item.name,reviewPlayers);
    ui.add(element('p',item.email||'Email unavailable'),
      element('p',item.host?'Invited by '+item.host:'Direct registration'),
      element('p',new Date(item.requested).toLocaleString('en-GB')),
      button('Approve',()=>decide(item,'approved'),true),
      button('Decline',()=>decide(item,'refused'),false,'sq-danger'));
  }
  function decide(item,decision){
    const yes=decision==='approved';
    const ui=screen(yes?'Approve player?':'Decline player?',item.name,()=>review(item));
    ui.add(element('p',yes?'This player can sign in and their provisional results will count.':
      'They will count as a guest in their games and must register again.'),
      button(yes?'Confirm approval':'Confirm decline',async()=>{
        await window.sqAdminAction({operation:'review_application',application:item.id,decision});
        window.__sqInvalidatePlayersFetchCache?.('review');
        window.__sqClearGamesTruthCache?.('review');
        if(ui.body.isConnected)await reviewPlayers();
      },true),button('Cancel',()=>review(item)));
  }
  document.querySelector('[data-review-players]')?.addEventListener('click',reviewPlayers);
  function application(){
    const ui=screen(account.pending?'Awaiting approval':'Registration declined',
      account.pending?'You can play with your host while Thom reviews your registration. On your own, choose Guest.':'Your earlier games now count as a guest. You can register again.',close);
    if(account.pending)ui.add(button('Check status',async()=>{
      await refresh();
      if(account?.profile&&!joining)admit();
    }));
    if(joining && account.pending)ui.add(button('Join match',finishPlace,true));
    if(!account.pending)ui.add(button('Register again',createCharacter,true));
    ui.add(button('Continue as guest',gate.asGuest),button('Sign out',signOut));
  }
  function hub() {
    if (!identity) {
      const {add,status} = screen('Player Hub','',close);
      if (problem) { status.textContent = problem; add(button('Retry',refresh)); }
      else {
        const privacy = element('a','Privacy policy','sq-policy-link');
        privacy.href = './privacy/';
        privacy.target = '_blank';
        privacy.rel = 'noopener noreferrer';
        add(button('Sign in with Google',google,true,'sq-connect'),privacy);
      }
      return;
    }
    if (account?.needsGoogle) {
      const {add} = screen('Player Hub','Switch to a verified Gmail or Google Workspace account.',close);
      add(button('Sign in with Google',google,true,'sq-connect'),button('Sign out',signOut,false,'sq-signout'));
      return;
    }
    if (account?.deletionPending) {
      const ui=personal('Finish deletion',close);
      ui.add(element('p','Your player is disconnected. Retry to finish removing your Hub login.'),
        button('Retry deletion',()=>deleteHub('keep'),false,'sq-danger'),button('Sign out',signOut));
      return;
    }
    if (account?.paused) {
      const ui=personal('Player Hub',close);
      caption(ui,'Account paused');
      ui.add(element('p','Resume to restore automatic player selection and QR entry. Your results are unchanged.'),
        button('Resume account',()=>pause(false),true),button('Delete account',removeAccount,false,'sq-danger'),button('Sign out',signOut));
      return;
    }
    if(account?.pending||account?.refused)return application();
    if (account && !account.profile) return choose();
    if (!gate.active && account?.profile && !joining){
      const ui=screen('Player Hub',joinMessage||'',close);
      ui.add(button('Continue as '+account.profile.name,admit,true),button('Sign out',signOut));
      return;
    }
    const showBio = !joining && document.body.classList.contains('sq-studio');
    if (showBio && account?.profile) return profilePage(account.profile);
    const {add,status} = screen(showBio ? 'Player Hub' : account?.profile?.name || 'Player Hub','',close);
    if (account?.profile) {
      const profile = account.profile;
      if (joining) {
        add(button('Join as '+profile.name,finishPlace,true),button('Sign out',signOut,false,'sq-signout'));
        return;
      }
      const results = element('div',null,'sq-recent');
      showScores(results);
      add(results,button('My stats',()=>{
        close();
        window.openPlayerStatsHub(profile.name,{fromAccount:true});
      },true));
      if (recent === false) add(button('Retry',refresh));
      add(button('Unlink player',unlink));
    }
    if (problem) { status.textContent = problem; add(button('Retry',refresh)); }
    add(button('Sign out',signOut,false,'sq-signout'));
  }
  window.SQ_PLAYER = Object.freeze({
    open() {
      hub();
    },
    refresh, token, currentProfile, register, finishPlace, entry:start, endSession,requested,
    proof(){return joining?{invite:joining.invite,proof:joining.proof}:{};},
    canCreate(id) { return !!account && !account.needsGoogle && !account.paused && !account.deletionPending && !account.pending && !account.profile && identity?.id === id; }
  });
  document.addEventListener('DOMContentLoaded', async () => {
    if (returning) {
      try {
        exchanging = true;
        if (!code || (await client().exchangeCodeForSession(code)).error) throw new Error();
      } catch {
        window.openPlayerHubGate();
        dialog.querySelector('[role=status]').textContent = 'Google sign-in was cancelled or expired. Please try again.';
        return;
      } finally { exchanging = false; }
    }
    await Promise.all([refresh(),reservePlace()]);
    if(returning && joining && (account?.profile||account?.pending))return finishPlace();
    if(invite||joining)return hub();
    if(returning && identity)return start(intent);
    if(returning)return hub();

  },{once:true});
})();
