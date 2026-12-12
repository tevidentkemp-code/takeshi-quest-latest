// Shared by the game and the small, independent throwpad document.
// Never follow redirects or derive the relay address from a pairing link.
(() => {
  'use strict';
  const endpoint = 'https://vvfqumgtasuacpggdmxx.supabase.co/rest/v1/rpc/sq_secondary_scorer';
  const publicKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ2ZnF1bWd0YXN1YWNwZ2dkbXh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI5NTk0MDMsImV4cCI6MjA3ODUzNTQwM30.8NblWOwEsY1FP1hxvO6isQ908NyxkTgntnZZiXIFPHE';
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('');

  async function rpc(action, match, secret, body, keepalive = false) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 2200);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: abort.signal, keepalive,
        headers: { 'Content-Type': 'application/json', apikey: publicKey },
        body: JSON.stringify({ p_action: action, p_match: match, p_secret: secret, p_body: body })
      });
      if (!response.ok) throw new Error('Relay unavailable');
      const result = await response.json();
      if (typeof result?.ok !== 'boolean') throw new Error('Invalid response');
      return result;
    } finally { clearTimeout(timer); }
  }

  // Single flight per device. A tap or state change wakes the loop immediately
  // or schedules one follow-up after the current request, never a second poll.
  function loop(step, failure) {
    let timer, busy = false, again = false, failures = 0;
    function schedule(delay = 0) {
      if (busy) { again = true; return; }
      clearTimeout(timer);
      if (delay !== null) timer = setTimeout(run, delay);
    }
    async function run() {
      busy = true;
      again = false;
      let delay;
      try {
        delay = await step();
        failures = 0;
      } catch {
        failure();
        delay = Math.min(5000, 350 * 2 ** Math.min(failures++, 4));
      } finally {
        busy = false;
        schedule(again ? 0 : delay);
      }
    }
    return schedule;
  }
  window.SQScorerTransport = Object.freeze({ rpc, loop, token });
})();
