// Offline browser QA only. Run: node tools/ui-smoke/secondary-server.js [source|dist] [--preview]
// The test harness intercepts all external requests. Never proxy to a Supabase project.
'use strict';

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

const repo = path.resolve(__dirname, '../..');
const preview = process.argv.includes('--preview');
const target = process.argv.slice(2).find(arg => arg !== '--preview') || 'source';
const port = Number(process.env.SQ_PORT || 8971);
const host = '127.0.0.1:' + port;
const rpcPath = '/rest/v1/rpc/sq_secondary_scorer';
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
};

// Manual preview only. The installed offline SC-004 fixture makes its own test
// credentials. Expose the controller fixture only to the primary document.
function previewFetch(rpc, primary) {
  const local = window.fetch.bind(window);
  window.fetch = async (input, options = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin === location.origin) return local(input, options);
    if (url.pathname === rpc) {
      const request = new Request(input, options);
      return local(rpc, {method: 'POST', body: await request.text(), signal: request.signal,
        headers: {'Content-Type': 'application/json'}});
    }
    if (primary && url.href === window.SQ_SECURITY_CONFIG?.endpoint) {
      const response = await local(input, options);
      const {action, body} = JSON.parse(options.body);
      if (response.ok && ['reserve_game', 'complete_game', 'cleanup_game', 'resume'].includes(action)) {
        const fixture = JSON.parse(localStorage.getItem('sc004.offline-ui-fixture.server.v1'));
        const match = new Map(fixture.matches).get(body.match_id);
        for (const [,slot] of match.slots) {
          const result = await local('/test/seed', {method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({...slot, roster: match.roster, mode: match.mode, capability: match.capability,
              single_game: match.match_format === 'single', target_wins: window.state?.match?.targetWins})});
          if (!result.ok) throw Error('Preview game unavailable');
        }
      }
      return response;
    }
    if (url.pathname.startsWith('/rest/v1/') && ['GET', 'HEAD'].includes(options.method || 'GET')) {
      return Response.json([], {headers: {'Content-Range':'*/0'}});
    }
    throw Error('External requests disabled in offline preview');
  };
}

async function previewPage(bytes, primary) {
  const init = [];
  if (primary) {
    const { installSecurityFixture } = require('./security-fixture');
    await installSecurityFixture({addInitScript: fn => init.push('(' + fn + ')();')});
  }
  init.push('(' + previewFetch + ')(' + JSON.stringify(rpcPath) + ',' + primary + ');');
  return bytes.toString()
    .replace(/<link [^>]*https:\/\/cdn\.jsdelivr\.net[^>]*>/g, '')
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+/, '/test/sdk.js')
    .replace('<head>', () => '<head><script>' + init.join('\n') + '</script>');
}

function send(res, status, data = {ok: false}) {
  res.writeHead(status, {'Content-Type': 'application/json'});
  res.end(JSON.stringify(data));
}

async function serve(root, file, res) {
  if (file === '/' || file === '/assets/scorer/') file += 'index.html';
  if (preview && file === '/test/sdk.js') {
    const sdk = await fs.readFile(path.join(__dirname, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
    return res.writeHead(200, {'Content-Type': mime['.js']}).end(sdk);
  }
  const type = mime[path.extname(file)];
  if (!type || (!/^\/[\w-]+\.html$/.test(file) && !/^\/(src|assets)\//.test(file)) ||
      file.split('/').some(part => part.startsWith('.') || part === 'node_modules')) {
    return send(res, 404);
  }
  const found = await fs.realpath(path.join(root, file)).catch(() => null);
  if (!found || found !== path.join(root, file)) return send(res, 404);
  let bytes = await fs.readFile(found);
  if (preview && (file === '/index.html' || file === '/assets/scorer/index.html')) {
    bytes = await previewPage(bytes, file === '/index.html');
  }
  // Direct visits cannot write to live. Only the offline primary needs the
  // original inline-037.js script's eval calls. Scorer pages never need eval.
  const policy = "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; " +
    "frame-ancestors 'none'; form-action 'none'; script-src 'self' 'unsafe-inline'" +
    (preview && file === '/index.html' ? " 'unsafe-eval'" : '');
  res.writeHead(200, {'Content-Type': type, 'Content-Security-Policy': policy});
  res.end(bytes);
}

// Mirror only the SC-004 state the offline browser fixture has already confirmed.
async function seed(db, body, res) {
  const { match_id, capability, game_id, game_number, mode, status = 'pending',
    single_game = ['vs_shadow', 'practice'].includes(mode), target_wins = 1,
    roster = mode === 'vs_shadow' ? [{name: 'QA'}] : [{name: 'QA A'}, {name: 'QA B'}] } = body;
  if (!uuid(match_id) || !uuid(game_id) || typeof capability !== 'string' || !/^sqmc1_[A-Za-z0-9_-]{43}$/.test(capability) ||
      !Number.isInteger(game_number) || game_number < 1 || game_number > 99 ||
      !['vs_shadow', 'practice', 'official', 'turbo'].includes(mode) ||
      !['pending', 'completed', 'cleaned'].includes(status) || typeof single_game !== 'boolean' ||
      ![1, 2, 3, 4, 5].includes(target_wins) || !Array.isArray(roster) || !roster.length || roster.length > 5) {
    return send(res, 400);
  }
  const hash = createHash('sha256').update(capability).digest('hex');
  const seeded = await db.transaction(async tx => {
    await tx.query('INSERT INTO public.matches(id,wins,target_wins) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [match_id, JSON.stringify(roster.map(() => 0)), target_wins]);
    await tx.query(`INSERT INTO private.sc004_controllers(match_id,token_hash,mode,single_game,roster)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (match_id) DO NOTHING`,
      [match_id, hash, mode, single_game, JSON.stringify(roster)]);
    const result = await tx.query(`INSERT INTO private.sc004_slots AS s(game_id,match_id,game_number,status)
      SELECT $1, match_id, $3, $4 FROM private.sc004_controllers WHERE match_id=$2 AND token_hash=$5
      ON CONFLICT (game_id) DO UPDATE SET status=excluded.status
      WHERE s.match_id=excluded.match_id AND s.game_number=excluded.game_number
        AND (s.status='pending' OR s.status=excluded.status)
      RETURNING game_id`, [game_id, match_id, game_number, status, hash]);
    return result.rows.length === 1;
  });
  return send(res, seeded ? 200 : 409, {ok: seeded});
}

async function request(db, root, req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const {host: requestHost, origin} = req.headers;
  if (requestHost !== host || (origin !== undefined && origin !== 'http://' + host) ||
      !req.url.startsWith('/') || req.url.startsWith('//')) return send(res, 403);
  const file = decodeURIComponent(req.url.split('?')[0]);
  if (/[\\\x00-\x1f]/.test(file)) return send(res, 400);
  if (['GET', 'HEAD'].includes(req.method)) return serve(root, file, res);
  if (req.method !== 'POST' || ![rpcPath, '/test/seed'].includes(req.url)) return send(res, 404);
  if (file === '/test/seed' && origin !== undefined && !preview) return send(res, 403);
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'])) return send(res, 415);
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) return send(res, 413);
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString());
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400);
  if (file === '/test/seed') return seed(db, body, res);
  const {p_action, p_match, p_secret, p_body} = body;
  if (typeof p_action !== 'string' || !uuid(p_match) || typeof p_secret !== 'string' ||
      p_body === undefined || Object.keys(body).length !== 4) return send(res, 400);
  const result = await db.transaction(async tx => {
    await tx.exec('SET LOCAL ROLE anon');
    return tx.query('SELECT public.sq_secondary_scorer($1::text,$2::uuid,$3::text,$4::jsonb) AS result',
      [p_action, p_match, p_secret, JSON.stringify(p_body)]);
  });
  send(res, 200, result.rows[0].result);
}

async function main() {
  if (!['source', 'dist'].includes(target)) throw Error('Expected source or dist');
  const root = await fs.realpath(target === 'dist' ? path.join(repo, 'dist') : repo);
  await fs.access(path.join(root, 'index.html'));
  const db = new PGlite();
  await db.exec(await fs.readFile(path.join(__dirname, 'secondary-scorer-fixture.sql'), 'utf8'));
  await db.exec(await fs.readFile(path.join(repo, 'supabase/migrations/20261212210000_secondary_scorer.sql'), 'utf8'));
  http.createServer((req, res) => request(db, root, req, res).catch(err => {
    if (err instanceof URIError || err instanceof SyntaxError) return send(res, 400);
    console.error('Secondary scorer fixture error', err.code || err.name);
    send(res, 500);
  })).listen(port, '127.0.0.1', () => console.log('Secondary scorer', preview ? 'offline preview' : 'QA', target, 'http://' + host));
}

main().catch(err => {
  console.error('Secondary scorer setup failed', err.message);
  process.exitCode = 1;
});
