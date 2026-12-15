// Runs before the scorer or its caches. The server verifies every protected request.
(() => {
  'use strict';
  const root=document.documentElement;
  const url=new URL(location.href);
  const clean=url.origin+url.pathname;
  let guest=false,skip=false,adminReturn=false;
  try {
    adminReturn=url.searchParams.get('sqAdminLogin')==='1' && sessionStorage.getItem('sq.entry.admin')==='1';
    sessionStorage.removeItem('sq.entry.admin');
    const once=sessionStorage.getItem('sq.entry.once');
    sessionStorage.removeItem('sq.entry.once');
    guest=once==='guest' && !url.search && !url.hash;
    skip=!!once || !!sessionStorage.getItem('sq.opening.entered');
  } catch {}
  let admitted=guest;
  if(guest){
    // No inherited directory, recovery queue or durable scores on a shared device.
    const memory=()=>{
      const map=new Map();
      return {get length(){return map.size},key:i=>[...map.keys()][i]??null,
        clear:()=>map.clear(),getItem:k=>map.get(String(k))??null,
        setItem:(k,v)=>map.set(String(k),String(v)),removeItem:k=>map.delete(String(k))};
    };
    try{
      for (const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{value:memory()});
      root.dataset.sqGuest='true';
    }catch{ location.replace(clean); throw Error('Could not isolate this session'); }
  } else root.dataset.sqLocked='true';

  // Defer initial game reads until sign-in completes. Do not cache denials as an empty roster.
  let unlock;
  const allowed=new Promise(resolve=>{unlock=resolve;});
  const original=window.fetch.bind(window);
  window.fetch=async (input,init)=>{
    const target=new URL(input instanceof Request?input.url:input,location.href);
    if(target.origin==='https://vvfqumgtasuacpggdmxx.supabase.co'){
      if(guest){
        const method=String(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
        if(method!=='GET'&&method!=='HEAD')return new Response(null,{status:403});
        return new Response(method==='HEAD'?null:'[]',{status:200,headers:{'Content-Type':'application/json'}});
      }
      if(target.pathname.startsWith('/rest/v1/')){
        if(!admitted)await allowed;
        if(!admitted)throw new Error('Session ended');
        const headers=new Headers(init?.headers||(input instanceof Request?input.headers:{}));
        headers.set('Authorization','Bearer '+await window.SQ_PLAYER.token());
        return original(input,{...init,headers,redirect:'error'});
      }
    }
    return original(input,init);
  };
  function leave(){
    admitted=false;
    root.dataset.sqLocked='true';
    location.replace(clean);
  }
  window.SQ_ENTRY=Object.freeze({
    guest, adminReturn, skip:skip||url.searchParams.has('sqLogin')||url.searchParams.has('sqAdminLogin')||url.hash.startsWith('#sqJoin='),
    get active(){return admitted},
    enter(){
      if(guest||admitted)return;
      admitted=true;
      unlock();
      delete root.dataset.sqLocked;
      window.dispatchEvent(new Event('sq:entered'));
    },
    leave,
    async asGuest(){
      try{
        await Promise.all([window.SQ_PLAYER.endSession(),window.SQ_ADMIN_AUTH.signOut()]);
      }catch{
        if(localStorage.getItem('sq.player.auth.v1')||localStorage.getItem('sq.admin.auth.v1'))
          throw Error('Sign out unavailable');
      }
      sessionStorage.removeItem('sq.join.v1');
      localStorage.removeItem('sq.join.v1');
      sessionStorage.setItem('sq.entry.once','guest');
      location.replace(clean);
    }
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)leave()});
})();
