/* Player sessions are independent of the public read client and admin sign-in. */
(() => {
  'use strict';
  const entry = new URL(location.href);
  const scan = entry.hash.match(/^#sqJoin=([0-9a-f-]{36})$/i)?.[1];
  const invite = !!scan || entry.searchParams.get('sqJoin') === '1';
  const returning = entry.searchParams.get('sqLogin') === '1';
  const code = returning && entry.searchParams.get('code');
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
        if (account.profile) void scores(account.profile,turn);
      } catch {
        if (turn !== generation) return;
        errorText = 'Your character could not be loaded. Retry before registering.';
      }
    }
    problem = errorText;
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
    const {error} = await client().signInWithOAuth({provider:'google',
      options:{redirectTo:home+'?sqLogin=1', queryParams:{prompt:'select_account'}}});
    if (error) throw error;
  }
  function emailLogin() {
    const {add} = screen('Log in with email','We’ll send you a sign-in code.');
    const email = element('input');
    email.type='email';
    email.autocomplete='email';
    email.required=true;
    email.placeholder='Email address';
    email.setAttribute('aria-label',email.placeholder);
    const next=button('Send code',()=>{
      if (email.reportValidity()) confirmEmail(true,email.value.trim());
    },true);
    email.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();next.click();}};
    add(email,next);
    email.focus();
  }
  function confirmEmail(autoSend, signupAddress='') {
    const address = signupAddress || identity.email;
    const {add,status} = screen('Check your email','Enter the code sent to ' + address,signupAddress ? emailLogin : close);
    const input = element('input');
    input.required = true;
    input.type = 'text';
    input.placeholder = 'Email code';
    input.setAttribute('aria-label',input.placeholder);
    input.autocomplete = 'one-time-code';
    input.inputMode = 'numeric';
    input.pattern = '[0-9]{6,10}';
    const resend = button('Resend code',send);
    async function send() {
      resend.disabled = true;
      status.textContent = 'Sending…';
      try {
        const {error} = await client().signInWithOtp({email:address,options:{shouldCreateUser:!!signupAddress}});
        if (error) throw error;
        status.textContent = '';
      } catch {
        status.textContent = 'Could not send a code. Try Resend code in a minute.';
      } finally { resend.disabled = false; }
    }
    const submit = button('Confirm', async () => {
      if (!input.reportValidity() || (signupAddress ? !!identity : address !== identity?.email)) return;
      status.textContent = 'Checking…';
      try {
        exchanging = true;
        const {error} = await client().verifyOtp({email:address,token:input.value.trim(),type:'email'});
        if (error) status.textContent = 'Invalid or expired code. Try again or request a new one.';
        else await refresh();
      } finally { exchanging=false; input.value=''; }
    },true);
    input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit.click(); } };
    add(input,submit,resend);
    if (!signupAddress) add(button('Sign out',signOut,false,'sq-signout'));
    if (autoSend) void send();
    input.focus();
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
      button('Create new player',createCharacter,false,'sq-new'),button('Sign out',signOut,false,'sq-signout'));
  }
  async function connectProfile() {
    const {body,add,status} = screen('Link player','',choose);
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
      },true);
      list.onchange=()=>{pin.value='';status.textContent='';};
      pin.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();proceed.click();}};
      status.textContent='';
      add(element('p','Choose your profile and enter the friends PIN.'),list,pin,proceed);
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
    if (!identity || !account || account.needsEmailCode || account.profile) return hub();
    close();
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
    if (!joining || !account?.profile) return;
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
    const {error} = await client().signOut({scope:'local'});
    if (error) throw error;
    await refresh();
  }
  function hub(autoSend=false) {
    if (!identity) {
      const {add,status} = screen('Player Hub','',close);
      if (problem) { status.textContent = problem; add(button('Retry',refresh)); }
      else add(button('Log in with Google',google,true,'sq-connect'),button('Log in with email',emailLogin,false,'sq-email'));
      return;
    }
    if (account?.needsEmailCode) return confirmEmail(autoSend === true);
    if (account && !account.profile) return choose();
    const {add,status} = screen(account?.profile?.name || 'Player Hub','',close);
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
    refresh, token, currentProfile, register, finishPlace,
    canCreate(id) { return !!account && !account.needsEmailCode && !account.profile && identity?.id === id; }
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
    if (returning && joining && account?.profile) return finishPlace();
    if (returning || invite || joining) hub(returning);
  },{once:true});
})();
