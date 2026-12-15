// Disposable fixture only, after the entry and portrait migrations. Supply a 256px lossy WebP as base64.
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
export async function checkAdminPortraits(db,image){
  const actor=async(admin=false)=>{
    const u=uuid(), sid=uuid();
    await db.exec(`insert into auth.users(id,email) values ('${u}','test@example.test');insert into auth.sessions values ('${sid}','${u}',null);`);
    if(admin)await db.exec(`insert into private.sc004_admins values ('${u}',true,null);`);
    return [u,sid];
  };
  const call=async ([u,sid],action,body={},token=null,issue=null)=>(await db.query('select public.sq_sc004_command($1,$2,$3,$4,$5,$6) result',[action,token,{request_id:uuid(),...body},issue,u,sid])).rows[0].result;
  const host=await actor(),admin=await actor(true), id=uuid();
  const person={id,name:'Sam'};
  await db.exec(`insert into players(id,name) values ('${id}','Sam');insert into private.sq_player_links(user_id,player_id) values ('${host[0]}','${id}');`);
const applicant=await actor(), read=who=>call(who,'link_status',{portraits:true}), act=b=>call(admin,'admin_action',b)
await assert.rejects(call(host,'admin_action',{operation:'portrait_list'}),{code:'42501'})
await assert.rejects(call(applicant,'create_player',{name:'Bob',avatar_id:2}),{code:'42501'})
const req=await call(applicant,'create_player',{name:'Bob',avatar_id:11})
const decision={operation:'review_application',decision:'approved',application:req.id,vvip:true,portrait:3}
await act(decision)
await act({...decision,portrait:2})
let bob=await read(applicant)
assert.equal(bob.vvip,true)
assert.equal(bob.profile.avatar_id,3)
const patch=(who,link_id,portrait,first_name)=>call(who,'hub_edit',{link_id,first_name,last_name:'',nickname:'',avatar_id:10,portrait})
await patch(applicant,bob.linkId,9,'Bob')
let sam=await read(host)
await assert.rejects(patch(host,sam.linkId,9,'Sam'),{code:'42501'})
await patch(host,sam.linkId,29,'Sam')
console.log('PASS role, registration, approval replay, picker enforcement')
const add={operation:'portrait_add',image,special:true}
const upload=await act(add)
assert.equal((await act(add)).id,upload.id)
const pub=await act({...add,special:false})
assert.deepEqual((await read(host)).choices,[pub.id])
assert.deepEqual((await read(applicant)).choices,[upload.id,pub.id])
await assert.rejects(patch(host,sam.linkId,upload.id,'Sam'),{code:'42501'})
await patch(applicant,bob.linkId,upload.id,'Bob')
assert.equal((await read(applicant)).display[req.id],upload.id)
const save={operation:'portrait_save',player_id:req.id,profile:{first_name:'Bob',initials:'BB'},vvip:false,portrait:11,request_id:uuid()}
await act(save)
await assert.rejects(act({...save,vvip:true}),{code:'23505'})
await assert.rejects(patch(applicant,bob.linkId,upload.id,'Bob'),{code:'42501'})
assert.equal((await read(applicant)).display[req.id],undefined)
assert.equal((await act({operation:'portrait_list'})).access[req.id].vvip,false)
await db.exec('update private.sc004_write_control set held=true')
await assert.rejects(act(add),{code:'55000'})
console.log('PASS upload, duplicate, visibility, custom save, demotion, stale access, replay, hold')
}
