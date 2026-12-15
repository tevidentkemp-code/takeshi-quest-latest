import {test} from 'node:test';
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
const base=sql('20261003161850_sc004_scoped_authority_additive');
const part=(start,end)=>base.slice(base.indexOf(start),base.indexOf(end,base.indexOf(start)));
const db=new PGlite();
const call=async(action,body,token=null,issue=null)=>(await db.query(
  'select public.sq_sc004_command($1,$2,$3,$4) as result',[action,token,{request_id:uuid(),...body},issue])).rows[0].result;
const profile=name=>({name,id:uuid()});
const a=profile('Ada'), b=profile('Bob'), guest={name:'Guest 3'};
const make=async (mode,roster,rules={})=>{
  const token=randomBytes(32).toString('hex');
  const created=await call('create_match',{mode,roster,rules,match_format:'series'},null,token);
  const send=(action,body)=>call(action,{...body,match_id:created.match_id},token);
  return {created,send};
};
test('Classic mixed rosters, completion, view isolation and replay',async t=>{
  t.after(()=>db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA private;
    CREATE TABLE public.players(id uuid PRIMARY KEY,name text,deleted_at timestamptz);
    CREATE TABLE public.matches(id uuid PRIMARY KEY,total_games int,players jsonb,wins jsonb,history jsonb,mode text,is_practice boolean,target_wins int);
    CREATE TABLE public.match_players(match_id uuid,player_index int,player_id uuid,player_name text);
    CREATE TABLE public.games(id uuid PRIMARY KEY,match_id uuid,game_number int,state jsonb,stats jsonb,totals int[],finished boolean,mode text,is_practice boolean,created_at timestamptz DEFAULT now(),archived_at timestamptz);
    CREATE TABLE public.high_scores_sp(name text,score int,ts timestamptz,player_id uuid,game_id uuid);
    CREATE TABLE public.high_scores(LIKE public.high_scores_sp);
    ${part('CREATE TABLE private.sc004_controllers','CREATE TABLE private.sc004_admins')}
    ${part('CREATE TABLE private.sc004_requests','ALTER TABLE private.sc004_controllers')}
    UPDATE private.sc004_write_control SET held=false;
    CREATE FUNCTION private.sc004_controller_now() RETURNS timestamptz LANGUAGE sql AS 'SELECT now()';
    ${part('CREATE OR REPLACE FUNCTION private.sc004_assert_controller','CREATE TABLE private.sc004_public_requests')}
    ${part('CREATE FUNCTION private.sc004_validate_rules','CREATE FUNCTION private.sc004_training(')}
    ${part('CREATE OR REPLACE FUNCTION public.sq_sc004_command(', 'GRANT EXECUTE ON FUNCTION public.sq_sc004_command')}
    GRANT EXECUTE ON FUNCTION public.sq_sc004_command TO service_role;
    ${['v_player_game_scores_official_clean','v_player_round_scores_mode_clean','v_ach_david_goliath'].map(name=>
      "CREATE VIEW public."+name+" WITH (security_invoker=true) AS SELECT p.player_obj->>'name' AS player FROM games g CROSS JOIN LATERAL jsonb_array_elements(g.state->'players') p(player_obj) WHERE NULLIF(btrim(p.player_obj->>'name'),'') IS NOT NULL AND g.mode='official';").join('\n')}
    CREATE VIEW v_round_high_scores_official_clean_app AS SELECT player_board.p_idx FROM
      (SELECT *,mode AS mode_key,state AS state_json FROM games) g
      CROSS JOIN LATERAL jsonb_array_elements(g.state_json->'players') WITH ORDINALITY player_board(p,p_idx)
      WHERE g.finished IS TRUE AND g.archived_at IS NULL AND g.mode_key='official';
  `);
  await db.exec(sql('20261214211900_official_pairs'));
  for(const p of [a,b])await db.query('insert into players values($1,$2,null)',[p.id,p.name]);
  for(const roster of [[a,guest],[guest,{name:'Guest 4'}],[a,a,guest],[a,profile('Fake'),guest]]){
    await assert.rejects(make('official',roster),{code:'22023'});
  }
  const roster=[a,guest,b,{name:'Guest 4'},{name:'Guest 5'}];
  const rules={gameFormat:'match_play',gameVariant:'classic'};
  const {created,send}=await make('official',roster,rules);
  assert.equal(created.mode,'official');
  assert.equal((await send('update_roster',{roster:[a,guest]})).mode,'practice');
  const restored=await send('update_roster',{roster});
  assert.equal(restored.mode,'official');
  const slot=await send('reserve_game',{game_number:1});
  const board=roster.map((_,i)=>Array.from({length:14},()=>({darts:[{kind:'S',points:i+1},null,null],roundTotal:i+1})));
  const payload={game_id:slot.game_id,state:{players:restored.roster,mode:'official',board},totals:[14,28,42,56,70]};
  assert.ok((await send('complete_game',payload)).ok);
  assert.ok((await send('complete_game',payload)).ok);
  const rows=async text=>(await db.query(text)).rows;
  const games=await rows('select * from games');
  assert.equal(games.length,1);
  assert.equal(games[0].mode,'official');
  assert.deepEqual(games[0].totals,payload.totals);
  assert.deepEqual((await rows('select wins from matches'))[0].wins,[0,0,0,0,1]);
  assert.deepEqual((await rows('select name from high_scores_sp order by name')).map(r=>r.name),['Ada','Bob']);
  for(const view of ['v_player_game_scores_official_clean','v_player_round_scores_mode_clean','v_ach_david_goliath','v_round_high_scores_official_clean_app'])
    assert.equal((await rows('select * from '+view)).length,2);
  await db.query("insert into games(id,mode,state) values($1,'official',$2)",[uuid(),{players:[{name:'Legacy'}]}]);
  assert.equal((await rows('select * from v_player_game_scores_official_clean')).length,3);
  for (const mode of ['practice','turbo']) {
    const game=await make(mode,roster);
    assert.equal((await game.send('update_roster',{roster})).mode,mode);
  }
  assert.equal((await make('official',[a,b])).created.mode,'official');
  await db.exec(readFileSync('supabase/rollbacks/official_pairs.sql','utf8'));
  await assert.rejects(make('official',roster,rules),{code:'22023'});
  assert.equal((await make('official',[a,b])).created.mode,'official');
  assert.equal((await rows('select * from v_player_game_scores_official_clean')).length,3);
});
