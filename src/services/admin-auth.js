/* SC-004: persistent admin writes require a permanent Auth user and server enrollment. */
(function(){
  let authClient = null;
  let dialogPromise = null;
  function client(){
    if(authClient) return authClient;
    const config = window.SQ_SECURITY_CONFIG || {};
    const url = config.supabaseUrl || (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '');
    const key = config.publicKey || (typeof SUPABASE_ANON !== 'undefined' ? SUPABASE_ANON : '');
    if(!url || !key || !window.supabase?.createClient) throw new Error('Admin sign-in is unavailable. Please reload the app.');
    authClient = window.supabase.createClient(url,key,{auth:{storageKey:'sq.admin.auth.v1',flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
    authClient.auth.onAuthStateChange((_event,session)=>{ if(!session) clearHint(); });
    return authClient;
  }
  function clearHint(){ window.__sqAdminAuthed=false; window.dispatchEvent(new Event('sq:admin-exit')); }
  async function getToken(){
    const sdk=client();
    const {data,error}=await sdk.auth.getSession();
    if(error || !data?.session?.access_token){clearHint();throw new Error('Sign in as an enrolled administrator to make this change.');}
    const verified=await sdk.auth.getUser(data.session.access_token);
    const user=verified.data?.user;
    if(verified.error || !user || user.is_anonymous!==false || !user.email_confirmed_at || user.deleted_at){clearHint();throw new Error('An enrolled administrator account is required.');}
    return data.session.access_token;
  }
  async function verify(){
    await getToken();
    if(!window.SQ_SECURITY?.admin) throw new Error('The secure admin service is unavailable.');
    let result;
    try{result=await window.SQ_SECURITY.admin({operation:'status'});}catch(e){clearHint();if(e.status===403||e.code==='permission_denied')throw new Error('This account is not enrolled as an administrator.');throw e;}
    if(result?.ok!==true){clearHint();throw new Error('This account is not enrolled as an administrator.');}
    window.__sqAdminAuthed=true; // Presentation hint only; every write is checked on the server.
    return result;
  }
  function login(message=''){
    if(dialogPromise) return dialogPromise;
    dialogPromise=new Promise((resolve,reject)=>{
      const prior=document.activeElement;
      const overlay=document.createElement('div');overlay.className='modal-backdrop';overlay.id='sqAdminSignInOverlay';
      const modal=document.createElement('div');modal.className='modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','sqAdminSignInTitle');
      const header=document.createElement('header');
      const title=document.createElement('h3');title.id='sqAdminSignInTitle';title.textContent='Admin sign in';
      header.append(title);
      const body=document.createElement('section');
      const emailLabel=document.createElement('label');emailLabel.textContent='Email';emailLabel.htmlFor='sqAdminEmail';
      const email=document.createElement('input');email.id='sqAdminEmail';email.type='email';email.autocomplete='username';email.required=true;
      const passwordLabel=document.createElement('label');passwordLabel.textContent='Password';passwordLabel.htmlFor='sqAdminPassword';
      const password=document.createElement('input');password.id='sqAdminPassword';password.type='password';password.autocomplete='current-password';password.required=true;
      const error=document.createElement('p');error.setAttribute('role','status');error.setAttribute('aria-live','polite');
      const cancel=document.createElement('button');cancel.className='btn sq-close';cancel.textContent='Cancel';
      const enter=document.createElement('button');enter.className='btn primary';enter.textContent='Sign in';
      const google=document.createElement('button');google.className='btn primary sq-connect';google.textContent='Sign in with Google';
      const fallback=document.createElement('button');fallback.className='btn sq-password';fallback.textContent='Use admin password';
      const privacy=document.createElement('a');
      privacy.className='sq-policy-link';privacy.textContent='Privacy policy';
      privacy.href='./privacy/';privacy.target='_blank';privacy.rel='noopener noreferrer';
      const fields=[emailLabel,email,passwordLabel,password,enter];
      fields.forEach(el=>el.style.display='none');
      error.textContent=message;
      fallback.onclick=()=>{
        google.remove();fallback.remove();error.textContent='';
        fields.forEach(el=>el.style.removeProperty('display'));
        email.focus();
      };
      google.onclick=async()=>{
        google.disabled=true;
        try {
          sessionStorage.setItem('sq.entry.admin','1');
          const redirectTo=location.origin+location.pathname+'?sqAdminLogin=1';
          const result=await client().auth.signInWithOAuth({provider:'google',
            options:{redirectTo,queryParams:{prompt:'select_account'}}});
          if(result.error)throw result.error;
        } catch {
          google.disabled=false;
          error.textContent='Google sign-in is unavailable. Try again or use your admin password.';
        }
      };
      let closing=false;
      function close(value,failure){
        if(closing)return;closing=true;password.value='';overlay.remove();dialogPromise=null;
        if(prior?.isConnected)prior.focus();
        failure?reject(failure):resolve(value);
      }
      cancel.onclick=()=>close(null,new Error('Admin sign-in cancelled.'));
      async function submit(){
        if(enter.disabled)return;
        if(!email.checkValidity() || !password.value){error.textContent='Enter your email and password.';return;}
        enter.disabled=true;error.textContent='Signing in…';
        try{
          const response=await client().auth.signInWithPassword({email:email.value.trim(),password:password.value});
          password.value='';
          if(response.error)throw new Error('Sign-in failed. Check your account details.');
          if(closing){await client().auth.signOut({scope:'local'});return;}
          const result=await verify();
          if(closing){clearHint();await client().auth.signOut({scope:'local'});return;}
          close(result);
        }catch(e){
          clearHint();if(closing)return;error.textContent=e?.message || 'Sign-in failed.';
          try{await client().auth.signOut({scope:'local'});}catch(_){}
          password.focus();
        }finally{enter.disabled=false;}
      }
      enter.onclick=submit;
      overlay.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();cancel.click();}
        if(event.key==='Enter' && event.target.tagName==='INPUT'){event.preventDefault();submit();}
        if(event.key==='Tab'){
          const focusables=[google,fallback,email,password,cancel,enter,privacy].filter(el=>el.isConnected&&el.style.display!=='none'&&!el.disabled);
          const first=focusables[0],last=focusables.at(-1);
          if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
          else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        }
      });
      body.append(google,fallback,emailLabel,email,passwordLabel,password,cancel,enter,error,privacy);
      modal.append(header,body);overlay.append(modal);document.body.append(overlay);google.focus();
    });
    return dialogPromise;
  }
  async function requireAdmin(){try{return await verify();}catch(_){return login();}}
  async function signOut(){clearHint();await client().auth.signOut({scope:'local'});}
  // OAuth redirects return to the admin landing page only. Never replay a write.
  const entry=new URL(location.href);
  if(entry.searchParams.get('sqAdminLogin')==='1'){
    history.replaceState(history.state,'',entry.pathname);
    document.addEventListener('DOMContentLoaded',async()=>{
      const code=entry.searchParams.get('code');
      try{
        if(!code || (await client().auth.exchangeCodeForSession(code)).error) throw new Error();
        await verify();
      }catch{
        if(code)try{await signOut();}catch{}
        try{await login(code?'Admin access could not be verified. Use an enrolled account.':'Google sign-in cancelled.');}
        catch{return;}
      }
      const open=window.__sqOriginalOpenAdminHub || window.__openAdminHubUnsafe;
      if(typeof open==='function')open();
    },{once:true});
  }
  window.SQ_ADMIN_AUTH=Object.freeze({getToken,require:requireAdmin,signOut,verify});
  window.sqAdminAction=async function(body){
    if(!window.SQ_SECURITY?.admin)throw new Error('The secure admin service is unavailable.');
    await requireAdmin();
    return window.SQ_SECURITY.admin(body);
  };
  window.openAdminPasswordModal=async function(){
    try{
      await requireAdmin();
      const open=window.__sqOriginalOpenAdminHub || window.__openAdminHubUnsafe;
      if(typeof open==='function')return open();
    }catch(e){if(typeof toast==='function')toast(e?.message || 'Admin sign-in failed.');}
  };
})();
