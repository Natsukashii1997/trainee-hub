import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import {createApp} from '../app.ts';
import {checkTestUrl,checkConnectedTestDb} from '../testdb.ts';
import {migrate} from '../migrate.ts';
import {SESSION_COOKIE,createSession,sha256hex,upsertMember} from './session.ts';
import {queueWiki} from './wikiAuto.ts';

test('Coach 接收端 + PostgreSQL + 成员与本人权限 + Wiki 源',async t=>{
  const url=process.env.TEST_DATABASE_URL;
  assert.equal(checkTestUrl(url),null);
  const schema='coach_test_'+randomUUID().replaceAll('-','');
  const pool=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  t.after(async()=>{ await pool.end(); });
  assert.equal(await checkConnectedTestDb(pool),null);
  await pool.query('create schema '+schema);
  t.after(async()=>{const c=new pg.Pool({connectionString:url});try{
    assert.equal(await checkConnectedTestDb(c),null);
    await c.query('drop schema '+schema+' cascade');
  }finally{await c.end();}});
  await migrate(pool);
  const server=createApp(pool,{demo:false,feishu:{config:null}});
  await new Promise<void>((ok,err)=>{server.once('error',err);server.listen(0,'127.0.0.1',ok)});
  t.after(()=>{server.close()});
  const host='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api/v4';
  const users: Record<string,string>={};
  const ids:Record<string,string>={};
  for(const who of ['owner','admin','reader']){
    const m=await upsertMember(pool,{openId:'ou_site_'+who,unionId:null,tenantKey:'example',name:who,avatarUrl:null},who!=='reader');
    assert.ok(m);ids[who]=m.id;users[who]=SESSION_COOKIE+'='+await createSession(pool,m.id);
  }
  let key='th_agent_'+'x'.repeat(43);
  const kid=(await pool.query("insert into agent_key(name,key_hash,created_by) values('Coach-Test',$1,$2) returning id",[sha256hex(key),ids.owner])).rows[0].id;
  const req=async(path:string,user='bot',body?:unknown,status=200)=>{
    const headers:Record<string,string>={'content-type':'application/json'};
    if(user==='bot') headers.authorization='Bearer '+key; else if(user) headers.cookie=users[user];
    const res=await fetch(host+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
    const data=await res.json() as {total:number;qaTotal:number;entries:{askerId:string;threadId:string;sources:unknown[];reactions:string[];[field:string]:unknown}[]};
    assert.equal(res.status,status,path+' '+res.status+' '+JSON.stringify(data).slice(0,200));return data;
  };
  const push=(body:unknown,status=200)=>req('/agent/coach/turn','bot',body,status);
  const now=Date.now()-60000;
  const b={schema:1,project:'feishu-codex-2',question:{at:now,question:'怎样识别卡点',messageId:'om_q',chatId:'oc_chat',chatType:'group',askerOpenId:'ou_asker',askerName:'示例甲'}};
  const a={...b,answer:{messageId:'om_q',at:now+1000,delivery:'sent',replyIds:['om_part1','om_part2'],answer:'先核实目标。',model:'fixture',elapsedMs:950,sources:Array.from({length:25},(_,i)=>({title:'原文'+i,url:'https://example.feishu.cn/wiki/page'+i}))}};
  const voter=(emoji='Hundred',active=true,offset=5000,mid='om_part2')=>({messageId:mid,emoji,active,at:now+offset,operatorOpenId:'ou_reviewer'});
  const react=(...reactions:unknown[])=>push({...a,reactions});
  const owner=()=>req('/coach/featured','owner');
  await push(b,403);
  await pool.query('insert into coach_binding(key_id,owner_id,reviewer_hash) values($1,$2,$3)',[kid,ids.owner,sha256hex('ou_reviewer')]);
  await t.test('同名同创建者的另一把密钥也不能写入或查精选',async()=>{
    const bound=key;
    key='th_agent_'+'y'.repeat(43);
    await pool.query("insert into agent_key(name,key_hash,created_by) values('Coach-Test',$1,$2)",[sha256hex(key),ids.owner]);
    await push(a,403);
    await req('/agent/coach/standards?q=测试','bot',undefined,403);
    key=bound;
  });
  await t.test('未答也记，重复投递相同，普通记录不自动成为知识',async()=>{
    await Promise.all([push(b),push(b)]);
    await req('/agent/qa','bot',{externalId:'legacy',question:'旧接口'},403);
    const pending=await req('/qa','reader');
    assert.equal(pending.total,1);assert.equal(pending.entries[0].delivery,'pending');
    await push(a);await push(b);
    const all=await req('/qa','reader');
    assert.equal(all.total,1);assert.equal(all.entries[0].answer,'先核实目标。');assert.equal(all.entries[0].sources.length,25);
    assert.equal(all.entries[0].askerName,'示例甲');
    assert.doesNotMatch(JSON.stringify(all),/om_part|ou_asker|oc_chat|approvedAt/);
    assert.equal((await req('/coach/records','owner')).entries[0].askerName,'示例甲');
    assert.equal((await owner()).total,0);
    await pool.query("update coach_entry set updated_at=now()-interval '1 day'");
    await queueWiki(pool,'example',{wanted:'claude',executor:'claude',backup:null,handover:'',problem:''});
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
  });
  await t.test('原密钥可反馈，同名密钥不可改反馈，反馈不改变精选',async()=>{
    const externalId='coach-v1-'+sha256hex(b.question.messageId);
    const path='/agent/qa/feedback';
    await req(path,'bot',{externalId,feedback:'useful'});
    const bound=key;
    key='th_agent_'+'y'.repeat(43);
    try {
      await req(path,'bot',{externalId,feedback:'useless'},404);
    } finally { key=bound; }
    assert.equal((await req('/qa','reader')).entries[0].feedback,'useful');
    assert.equal((await owner()).total,0);
  });
  await t.test('通用反馈、其他管理员、其他人和其他消息均不能确认',async()=>{
    await req('/coach/featured','reader',undefined,403);
    await req('/coach/records','admin',undefined,403);
    await req('/coach/featured','admin',undefined,403);
    await req('/coach/featured','',undefined,401);
    await push({...a,reactions:[{...voter(),operatorOpenId:'ou_other'}]},403);
    await push({...a,reactions:[voter('LOVE')]},403);
    await push({...a,reactions:[voter('OK',true,5000,'om_q')]},403);
    await push({...a,answer:{...a.answer,answer:'换原文'}},409);
    assert.equal((await owner()).total,0);
  });
  await t.test('同一答复分卡只精选一次，去重、乱序与撤销，保留原记录',async()=>{
    await react(voter());await react(voter());
    await react(voter('OK',true,6000,'om_part1'));
    await pool.query("update coach_entry set updated_at=now()-interval '1 day'");
    await queueWiki(pool,'example',{wanted:'claude',executor:'claude',backup:null,handover:'',problem:''});
    const list=await owner();
    const row=(await req('/coach/records','owner')).entries[0];
    assert.match(row.askerId,/^[a-f0-9]{64}$/);
    assert.match(row.threadId,/^[a-f0-9]{64}$/);
    assert.equal(list.entries[0].askerId,row.askerId);
    assert.equal(list.entries[0].threadId,row.threadId);
    assert.doesNotMatch(JSON.stringify(row),/ou_asker|oc_chat|om_part|om_q/);
    assert.doesNotMatch(JSON.stringify(await req('/qa','owner')),/askerId|threadId/);
    assert.doesNotMatch(JSON.stringify(await req('/search?q=卡点','reader')),/askerId|threadId/);
    await req('/agent/qa/feedback','bot',{externalId:'coach-v1-'+sha256hex(b.question.messageId),feedback:'useless'});
    assert.equal((await owner()).total,1);
    assert.equal(list.total,1);assert.equal(list.entries[0].reactions.length,2);
    assert.equal((await pool.query('select * from coach_decision')).rowCount,1);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
    assert.equal((await req('/agent/coach/standards?q=卡点')).entries.length,1);
    await react(voter('Hundred',false,7000)); await react(voter());
    assert.equal((await owner()).total,1);
    await react(voter('OK',false,8000,'om_part1'));
    assert.equal((await owner()).total,0);
    assert.equal((await req('/agent/coach/standards?q=卡点')).entries.length,0);
    assert.equal((await req('/qa','reader')).total,1);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
    await react(voter('HEART',true,9000));await react(voter('THUMBSUP',true,9500));
    assert.equal((await owner()).total,1);assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
    await push({...a,recalled:true});await react(voter('HEART',true,11000));
    assert.equal((await owner()).total,0);assert.equal((await req('/qa','reader')).total,0);
  });
  await t.test('敏感问题不进入成员列表、搜索或知识整理',async()=>{
    const q={...b.question,messageId:'om_2',question:'示例甲的薪酬',chatType:'p2p'};
    await push({...b,question:q});
    assert.equal((await req('/qa','reader')).total,0);
    assert.equal((await req('/search?q=薪酬','reader')).qaTotal,0);
    assert.equal((await req('/coach/records','owner')).total,2);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
  });
  await t.test('正常私聊可见，底层标识不返回，撤销密钥后管理接口关闭',async()=>{
    const question={...b.question,messageId:'om_privatechat',chatType:'p2p'};
    await push({...b,question});
    const list=await req('/qa','reader');
    assert.equal(list.total,1);
    assert.equal(list.entries[0].channel,'p2p');
    assert.equal(list.entries[0].askerName,'示例甲');
    assert.doesNotMatch(JSON.stringify(list),/ou_asker|oc_chat|om_privatechat|th_agent_/);
    const first=(await req('/coach/records?channel=group','owner')).entries[0];
    await push({...b,question:{...b.question,messageId:'om_follow',rootId:'om_q',askerOpenId:'ou_other'}});
    const byPerson=await req('/coach/records?asker='+first.askerId,'owner');
    const byThread=await req('/coach/records?thread='+first.threadId,'owner');
    assert.equal(byPerson.total,3);
    assert.equal(byThread.total,2);
    assert.ok(byPerson.entries.every(r=>r.askerId===first.askerId));
    assert.ok(byThread.entries.every(r=>r.threadId===first.threadId));
    assert.equal(new Set(byThread.entries.map(r=>r.askerId)).size,2);
    assert.equal((await req('/coach/records?asker='+first.askerId+'&thread='+first.threadId,'owner')).total,1);
    await pool.query("update coach_entry set updated_at=now()-interval '1 day'");
    // 回退后旧版列表、旧版搜索和自动整理都只读 qa_entry。
    assert.equal((await pool.query('select * from qa_entry')).rowCount,0);
    assert.equal((await pool.query('select * from coach_entry')).rowCount,4);
    assert.equal((await pool.query('select * from visible_qa')).rowCount,2);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
    await pool.query('update agent_key set revoked_at=now() where id=$1',[kid]);
    await req('/coach/records','owner',undefined,403);
    await push(b,401);
  });
});
