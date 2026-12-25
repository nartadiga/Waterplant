// v1.1.0: supabase/schema.sql on a throwaway local PostgreSQL (skipped when PostgreSQL is not installed).
// A tiny stand-in for Supabase's auth schema (auth.users, auth.uid()) is created first; then the schema is
// applied twice (must be re-runnable) and RLS / LWW / ledger / audit behaviour is checked as 3 different users.
const {execFileSync,spawnSync}=require('child_process');const fs=require('fs');const os=require('os');const path=require('path');
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
function pgBin(){
  if(process.env.PG_BIN&&fs.existsSync(path.join(process.env.PG_BIN,'initdb')))return process.env.PG_BIN;
  try{const d=execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim();if(fs.existsSync(path.join(d,'initdb')))return d}catch(e){}
  const root='/usr/lib/postgresql';if(fs.existsSync(root))for(const v of fs.readdirSync(root).sort().reverse()){const d=path.join(root,v,'bin');if(fs.existsSync(path.join(d,'initdb')))return d}
  return null;
}
const BIN=pgBin();
if(!BIN){console.log('SKIP  PostgreSQL not installed (set PG_BIN to run this suite)');process.exit(process.env.IC_REQUIRE_PG?1:0)}
const asRoot=process.getuid&&process.getuid()===0;
function run(cmd,args,opt){
  if(asRoot){const q=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";return spawnSync('su',['postgres','-s','/bin/sh','-c',[cmd].concat(args).map(q).join(' ')],Object.assign({encoding:'utf8',cwd:'/'},opt||{}))}
  return spawnSync(cmd,args,Object.assign({encoding:'utf8'},opt||{}));
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'icpg-'));fs.chmodSync(dir,0o777);
const data=path.join(dir,'data'),port=String(54000+Math.floor(Math.random()*900));
const schema=fs.readFileSync(path.join(__dirname,'..','supabase','schema.sql'),'utf8');
fs.writeFileSync(path.join(dir,'schema.sql'),schema);
fs.writeFileSync(path.join(dir,'stub.sql'),`create schema auth; create table auth.users(id uuid primary key, email text);
create role anon; create role authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema public, auth to authenticated, anon; grant execute on function auth.uid() to authenticated;`);
const A="'00000000-0000-0000-0000-00000000000a'",B="'00000000-0000-0000-0000-00000000000b'",C="'00000000-0000-0000-0000-00000000000c'";
const as=u=>`select set_config('request.jwt.claim.sub',${u},false);`;
const W="current_setting('t.ws')::uuid";
fs.writeFileSync(path.join(dir,'checks.sql'),`
\\pset tuples_only on
\\pset format unaligned
grant select,insert,update,delete on all tables in schema public to authenticated;
insert into auth.users values (${A},'owner@x.test'),(${B},'emp@x.test'),(${C},'other@x.test');
set role authenticated;
${as(A)}
select set_config('t.ws', create_workspace('Ideal')::text, false);
select set_config('t.code', create_invite(${W},'employee'), false);
insert into records(workspace_id,collection,id,data,updated_at,device_id) values (${W},'materials','m1','{"name":"SLES","stock":100}','2026-12-01T10:00Z','A');
insert into record_secrets(workspace_id,collection,id,data,updated_at,device_id) values (${W},'materials','m1','{"price":2.13}','2026-12-01T10:00Z','A');
insert into records(workspace_id,collection,id,data,updated_at,device_id) values (${W},'invoices','i1','{"no":"INV-A-1"}','2026-12-01T10:00Z','A');
insert into records(workspace_id,collection,id,data,updated_at,device_id) values (${W},'batches','bt1','{"lot":"D-1","sold":0,"custody":0}','2026-12-01T10:00Z','A');
${as(B)}
select 'join|'||(join_workspace(current_setting('t.code'),'Sami') = ${W});
select 'emp_secrets|'||count(*) from record_secrets;
select 'emp_records|'||count(*) from records;
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'L1','materials','m1','stock',-10,'sale',now()) on conflict do nothing;
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'L1','materials','m1','stock',-10,'sale',now()) on conflict do nothing;
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'C1','batches','bt1','custody',40,'vanload',now()) on conflict do nothing;
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'C1','batches','bt1','custody',40,'vanload',now()) on conflict do nothing;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'vanLoads','vl1','{"no":"VL-1"}',now()); raise notice 'RES|emp_vanload|allowed'; exception when others then raise notice 'RES|emp_vanload|refused'; end $$;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'reps','r1','{}',now()); raise notice 'RES|emp_rep|allowed'; exception when others then raise notice 'RES|emp_rep|refused'; end $$;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'repPayouts','rp1','{}',now()); raise notice 'RES|emp_payout|allowed'; exception when others then raise notice 'RES|emp_payout|refused'; end $$;
${as(A)}
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'C2','batches','bt1','custody',-10,'settle',now()) on conflict do nothing;
select 'custody|'||(data->>'custody')::numeric from records where id='bt1';
insert into ledger(workspace_id,id,collection,record_id,field,delta,reason,created_at) values (${W},'L2','materials','m1','stock',-5,'sale',now()) on conflict do nothing;
select 'stock|'||(data->>'stock')::numeric from records where id='m1';
update records set data='{"name":"OLD","stock":999}', updated_at='2026-11-01T00:00Z' where id='m1';
select 'stale|'||(data->>'name')||'|'||(data->>'stock')::numeric from records where id='m1';
update records set data='{"name":"SLES 70","stock":999}', updated_at='2026-12-02T00:00Z', device_id='A' where id='m1';
select 'newer|'||(data->>'name')||'|'||(data->>'stock')::numeric from records where id='m1';
${as(B)}
do $$ begin update records set deleted=true, updated_at='2026-12-05' where id='i1'; raise notice 'RES|emp_delete|allowed'; exception when others then raise notice 'RES|emp_delete|refused'; end $$;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'formulas','f1','{}',now()); raise notice 'RES|emp_formula|allowed'; exception when others then raise notice 'RES|emp_formula|refused'; end $$;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'ownerDraws','od1','{}',now()); raise notice 'RES|emp_draw|allowed'; exception when others then raise notice 'RES|emp_draw|refused'; end $$;
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'rfqs','rq1','{}',now()); raise notice 'RES|emp_rfq|allowed'; exception when others then raise notice 'RES|emp_rfq|refused'; end $$;
do $$ begin insert into record_secrets(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'materials','m2','{}',now()); raise notice 'RES|emp_secret|allowed'; exception when others then raise notice 'RES|emp_secret|refused'; end $$;
insert into audit_log(workspace_id,id,at,role,action) values (${W},'a1',now(),'owner','sale');
delete from records where id='i1';
delete from ledger;
select 'emp_audit_read|'||count(*) from audit_log;
${as(C)}
select 'outsider|'||((select count(*) from records)+(select count(*) from record_secrets)+(select count(*) from workspaces)+(select count(*) from ledger));
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'customers','x','{}',now()); raise notice 'RES|outsider_write|allowed'; exception when others then raise notice 'RES|outsider_write|refused'; end $$;
${as(A)}
select 'audit_role|'||role from audit_log where id='a1';
select 'invoice_alive|'||count(*) from records where id='i1' and not deleted;
select 'ledger_rows|'||count(*) from ledger;
select 'owner_pull|'||count(*) from pull_changes(${W}, null);
${as(B)}
select 'emp_pull|'||count(*) from pull_changes(${W}, null);
${as(A)}
update records set deleted=true, updated_at='2026-12-06' where id='i1';
select 'owner_delete|'||deleted from records where id='i1';
select 'emails|'||string_agg(email,',' order by email) from workspace_members where workspace_id=${W};
select set_config('t.code2', create_invite(${W},'employee'), false);
select 'open_invites|'||count(*) from workspace_invites where workspace_id=${W} and used_at is null;
${as(B)}
do $$ begin perform remove_member(current_setting('t.ws')::uuid,'00000000-0000-0000-0000-00000000000a'); raise notice 'RES|emp_remove|allowed'; exception when others then raise notice 'RES|emp_remove|refused'; end $$;
do $$ begin perform revoke_invite(current_setting('t.code2')); raise notice 'RES|emp_revoke_inv|allowed'; exception when others then raise notice 'RES|emp_revoke_inv|refused'; end $$;
${as(A)}
do $$ begin perform remove_member(current_setting('t.ws')::uuid,'00000000-0000-0000-0000-00000000000a'); raise notice 'RES|self_remove|allowed'; exception when others then raise notice 'RES|self_remove|refused'; end $$;
do $$ begin perform set_member_role(current_setting('t.ws')::uuid,'00000000-0000-0000-0000-00000000000a','employee'); raise notice 'RES|self_demote|allowed'; exception when others then raise notice 'RES|self_demote|refused'; end $$;
select revoke_invite(current_setting('t.code2'));
select 'invites_after_revoke|'||count(*) from workspace_invites where workspace_id=${W} and used_at is null;
select set_member_role(${W},${B},'owner');
${as(B)}
select 'promoted_secrets|'||count(*) from record_secrets;
${as(A)}
select set_member_role(${W},${B},'employee');
select remove_member(${W},${B});
${as(B)}
select 'removed_sees|'||((select count(*) from records)+(select count(*) from record_secrets)+(select count(*) from workspace_members));
do $$ begin insert into records(workspace_id,collection,id,data,updated_at) values (current_setting('t.ws')::uuid,'customers','y','{}',now()); raise notice 'RES|removed_write|allowed'; exception when others then raise notice 'RES|removed_write|refused'; end $$;
reset role;
set role anon;
do $$ begin perform count(*) from records; raise notice 'RES|anon_read|allowed'; exception when others then raise notice 'RES|anon_read|refused'; end $$;
do $$ begin perform remove_member(gen_random_uuid(),gen_random_uuid()); raise notice 'RES|anon_rpc|allowed'; exception when insufficient_privilege then raise notice 'RES|anon_rpc|refused'; when others then raise notice 'RES|anon_rpc|other'; end $$;
`);
let started=false;
try{
  let r=run(path.join(BIN,'initdb'),['-D',data,'-A','trust','-U','postgres']);
  if(r.status!==0){console.log('SKIP  initdb failed: '+(r.stderr||'').split('\n')[0]);process.exit(process.env.IC_REQUIRE_PG?1:0)}
  r=run(path.join(BIN,'pg_ctl'),['-D',data,'-o','-k '+dir+' -p '+port+' -c listen_addresses=','-l',path.join(dir,'log'),'-w','start']);
  if(r.status!==0){console.log('SKIP  postgres did not start');process.exit(process.env.IC_REQUIRE_PG?1:0)}
  started=true;
  const psql=(f)=>run(path.join(BIN,'psql'),['-h',dir,'-p',port,'-U','postgres','-v','ON_ERROR_STOP=1','-q','-f',path.join(dir,f)]);
  ok(psql('stub.sql').status===0,'Supabase auth stand-in created');
  const s1=psql('schema.sql'),s2=psql('schema.sql');
  ok(s1.status===0,'schema.sql applies cleanly'+(s1.status?': '+s1.stderr.slice(0,300):''));
  ok(s2.status===0,'schema.sql can be run a second time (idempotent)'+(s2.status?': '+s2.stderr.slice(0,300):''));
  const c=psql('checks.sql');
  if(c.status!==0)console.log(c.stderr.slice(0,800));
  const out={};(c.stdout+'\n'+c.stderr).split('\n').forEach(l=>{const m=/(?:RES\|)?([a-z_]+)\|(.*)$/.exec(l.replace(/^.*NOTICE:\s*/,''));if(m&&!(m[1] in out))out[m[1]]=m[2].trim()});
  ok(out.join==='true','employee joins with a one-time invite code');
  ok(out.emp_secrets==='0'&&out.emp_records==='3','employee reads shared rows but none of record_secrets');
  ok(Number(out.stock)===85,'two sales (−10, −5) + a retried −10 → stock 85 (ledger is idempotent)');
  ok(/^SLES\|85/.test(out.stale||''),'an older edit is ignored (last-write-wins by updated_at)');
  ok(/^SLES 70\|85/.test(out.newer||''),'a newer edit wins, but stock is never overwritten by an edit');
  ok(out.emp_delete==='refused','employee cannot delete (tombstone) an invoice');
  ok(out.emp_formula==='refused','employee cannot write owner-managed collections (formulas)');
  ok(out.emp_draw==='refused','employee cannot write owner draws (v1.2.0)');
  ok(out.emp_rfq==='refused','employee cannot write supplier price comparisons (v1.4.0)');
  ok(Number(out.custody)===30,'custody is a ledger counter: +40 (retried once) −10 from another device → 30 (v1.2.0)');
  ok(out.emp_vanload==='allowed','employee can create load cards (van loads)');
  ok(out.emp_rep==='refused'&&out.emp_payout==='refused','employee cannot write reps (commission rates) or commission payouts');
  ok(out.emp_secret==='refused','employee cannot write secrets');
  ok(out.emp_audit_read==='0','employee cannot read the audit log');
  ok(out.outsider==='0'&&out.outsider_write==='refused','another account sees nothing and cannot write into the workspace');
  ok(out.audit_role==='employee','an employee cannot write an audit entry that claims the owner role');
  ok(out.invoice_alive==='1'&&out.ledger_rows==='4','hard DELETE through the API removes nothing (records, ledger)');
  ok(out.owner_pull==='5'&&out.emp_pull==='4','pull_changes: owner gets records + secrets, employee only records');
  ok(out.owner_delete==='true','the owner can delete (soft) an invoice');
  ok(out.anon_read==='refused','the anonymous key alone reads nothing');
  ok(out.emails==='emp@x.test,owner@x.test','member e-mails are recorded for the owner\'s member list');
  ok(out.open_invites==='1'&&out.invites_after_revoke==='0','owner sees unused invites and can revoke one');
  ok(out.emp_remove==='refused'&&out.emp_revoke_inv==='refused','an employee cannot remove members or revoke invites');
  ok(out.self_remove==='refused'&&out.self_demote==='refused','an owner cannot remove or demote themselves (a workspace always keeps an owner)');
  ok(out.promoted_secrets==='1','a member promoted to owner can read the secrets');
  ok(out.removed_sees==='0'&&out.removed_write==='refused','a removed member immediately sees nothing and cannot write');
  ok(out.anon_rpc==='refused','anonymous callers cannot execute the member-management functions');
}finally{
  if(started)run(path.join(BIN,'pg_ctl'),['-D',data,'-m','immediate','stop']);
  try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
}
console.log(`sql: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
