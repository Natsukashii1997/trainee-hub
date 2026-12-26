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
  const req=async(path:string,user='bot',body?:unknown,status=200,method=body?'POST':'GET')=>{
    const headers:Record<string,string>={'content-type':'application/json'};
    if(user==='bot') headers.authorization='Bearer '+key; else if(user) headers.cookie=users[user];
    const res=await fetch(host+path,{headers,method,body:body?JSON.stringify(body):undefined});
    const data=await res.json() as {
      total:number;qaTotal:number;qa:unknown[];id:string;visible:boolean;approved:boolean;recalled:boolean;coachQaPolicy:string;audience:string;weeks:{asked:number}[];
      entries:{askerId:string;threadId:string;sources:unknown[];reactions:string[];[field:string]:unknown}[];
    };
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
    // 追问时间线用的两个编号只给负责人本人的问答列表，别的人、别的接口都不带（issue #198）
    const mine=(await req('/qa','owner')).entries[0];
    assert.deepEqual([mine.askerId,mine.threadId],[row.askerId,row.threadId]);
    assert.doesNotMatch(JSON.stringify(mine),/ou_asker|oc_chat|om_part|om_q|approvedAt|reactions/);
    for(const who of ['reader','admin'])assert.doesNotMatch(JSON.stringify(await req('/qa',who)),/askerId|threadId/);
    assert.doesNotMatch(JSON.stringify(await req('/search?q=卡点','owner')),/askerId|threadId/);
    // FAQ 里能按提问人的名字搜，谁都一样；站内搜索不按人名
    const byName=encodeURIComponent(String(mine.askerName));
    for(const who of ['owner','reader'])assert.equal((await req('/qa?q='+byName,who)).entries[0].id,mine.id);
    assert.equal((await req('/search?q='+byName,'reader')).qaTotal,0);
    assert.doesNotMatch(JSON.stringify(await req('/agent/search?q=卡点')),/askerId|threadId/);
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
  await t.test('已有私有标记不能被后续快照清除，不进入成员列表、搜索或知识整理',async()=>{
    const q={...b.question,messageId:'om_2',question:'示例甲的薪酬',chatType:'p2p'};
    assert.equal((await push({...b,question:q,private:true})).visible,false);
    assert.equal((await push({...b,question:q,private:false})).visible,false);
    assert.equal((await req('/qa','reader')).total,0);
    assert.equal((await req('/search?q=薪酬','reader')).qaTotal,0);
    assert.equal((await req('/coach/records','owner')).total,2);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
  });
  await t.test('正常私聊可见，底层标识不返回',async()=>{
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
  });
  await t.test('绑定检查只返回能力和空列表，普通查询也带能力标记',async()=>{
    const policy='all-questions-v1';
    const probe=await req('/agent/coach/standards?q=coach_binding_check_v1');
    assert.deepEqual(probe,{entries:[],coachQaPolicy:policy,coachQaAudience:'owner-only-v1'});
    assert.equal((await req('/agent/coach/standards?q=卡点')).coachQaPolicy,policy);
    await req('/agent/coach/standards?q=coach_binding_check_v1','reader',undefined,401);
    await req('/qa','',undefined,401);
    await req('/search?q=隐私','',undefined,401);
    await req('/coach/records','reader',undefined,403);
  });
  const fixture=(tag:string,chatType:string,prompt:string)=>{
    const messageId='om_case_'+tag;
    const reply='om_card_'+tag;
    return {
      ...b,question:{...b.question,messageId,chatType,askerName:'示例乙',question:prompt},
      answer:{...a.answer,messageId,replyIds:[reply],answer:'通用答复',sources:[] as {title:string;url:string}[]},
    };
  };
  await t.test('群聊和私聊同样返回实名、问题、答复和检索结果，字段清理不隐藏整轮',async()=>{
    for (const channel of ['group','p2p']) {
      const tag='normal'+channel;
      const body=fixture(tag,channel,tag+' 隐私 别记 保密 薪酬 已隐去 ou_sample');
      body.question.askerName='保密示例乙';
      const fake='th_agent_'+'z'.repeat(43);
      body.answer.answer='答复'+tag+' 密钥 '+fake+' oc_sample om_sample on_sample cli_sample';
      body.answer.sources=[
        {title:'薪酬 保密 '+fake+' ou_sample',url:'https://example.feishu.cn/wiki/sample'},
        {title:'未允许的站点',url:'https://example.invalid/wiki/sample'},
        {title:'带参数',url:'https://example.feishu.cn/wiki/sample?key=1'},
      ];
      const receipt=await push(body);
      assert.equal(receipt.visible,true);
      assert.equal(receipt.approved,false);
      assert.equal((await push(body)).id,receipt.id);
      const results=await req('/qa?q='+tag,'reader');
      assert.equal(results.total,1);
      const entry=results.entries[0];
      assert.equal(entry.id,receipt.id);
      assert.equal(entry.channel,channel);
      assert.equal(entry.askerName,body.question.askerName);
      assert.equal(entry.askedAt,new Date(now).toISOString());
      assert.match(String(entry.question),/隐私 别记 保密 薪酬 已隐去 （已隐去）/);
      assert.match(String(entry.answer),/密钥 （已隐去）/);
      assert.deepEqual(entry.sources,[{title:'薪酬 保密 （已隐去） （已隐去）',url:'https://example.feishu.cn/wiki/sample'}]);
      for(const word of [tag,'答复'+tag]){
        const search=await req('/search?q='+encodeURIComponent(word),'reader');
        assert.equal(search.qaTotal,1);assert.deepEqual(search.qa,[entry]);
      }
      assert.doesNotMatch(JSON.stringify(entry),/th_agent_|(?:ou|oc|on|om|cli)_|askerId|threadId|approvedAt|未允许的站点|带参数/);
    }
    assert.equal((await req('/search?q=别记','reader')).qaTotal,2);
  });
  await t.test('姓名、资料标题、已清理凭据分别出现，不改变成员可见性',async()=>{
    const byName=fixture('byname','group','第一类普通问题');
    byName.question.askerName='薪酬示例';
    const byTitle=fixture('bytitle','p2p','第二类普通问题');
    byTitle.answer.sources=[{title:'保密',url:'https://example.feishu.cn/docx/title'}];
    const cleaned=fixture('cleaned','p2p','第三类普通问题');
    cleaned.answer.answer='字段示例（已隐去）';
    for(const body of [byName,byTitle,cleaned]){
      const {answer:_,...pending}=body;
      assert.equal((await push(pending)).visible,true);
      const sent=await push(body);
      assert.equal(sent.visible,true);
      assert.equal((await push(pending)).visible,true);
      const list=await req('/qa?q='+encodeURIComponent(body.question.question),'reader');
      assert.equal(list.total,1);assert.equal(list.entries[0].delivery,'sent');
    }
  });
  await t.test('只有正式答复的本人表态才能精选，取消、撤回和迟到事件均回读实际状态',async()=>{
    const body=fixture('featured','p2p','薪酬案例 coach_binding_check_v1');
    const vote=(active:boolean,offset:number)=>({...body,reactions:[voter('HEART',active,offset,body.answer.replyIds[0])]});
    const featured=()=>req('/coach/featured?q=薪酬案例','owner');
    const standards=()=>req('/agent/coach/standards?q=薪酬案例');
    assert.equal((await push(body)).visible,true);
    await push({...body,reactions:[{...vote(true,3000).reactions[0],operatorOpenId:'ou_other'}]},403);
    await push({...body,reactions:[voter('HEART',true,3000,body.question.messageId)]},403);
    assert.equal((await featured()).total,0);
    const picked=await push(vote(true,5000));
    assert.equal(picked.approved,true);assert.equal(picked.visible,true);
    assert.equal((await featured()).total,1);
    assert.equal((await standards()).entries.length,1);
    assert.deepEqual(await req('/agent/coach/standards?q=coach_binding_check_v1'),
      {entries:[],coachQaPolicy:'all-questions-v1',coachQaAudience:'owner-only-v1'});
    const off=await push(vote(false,8000));
    assert.equal(off.approved,false);assert.equal(off.visible,true);
    assert.equal((await push(vote(true,6000))).approved,false);
    assert.equal((await featured()).total,0);
    assert.equal((await standards()).entries.length,0);
    assert.equal((await req('/search?q=薪酬案例','reader')).qaTotal,1);
    assert.equal((await push(vote(true,9000))).approved,true);
    const gone=await push({...body,recalled:true});
    assert.equal(gone.visible,false);assert.equal(gone.recalled,true);assert.equal(gone.approved,false);
    assert.equal((await push(vote(true,10000))).visible,false);
    assert.equal((await req('/qa?q=薪酬案例','reader')).total,0);
    assert.equal((await req('/search?q=薪酬案例','reader')).qaTotal,0);
    assert.equal((await featured()).total,0);assert.equal((await standards()).entries.length,0);
  });
  await t.test('后台提案指令隔离，普通讨论仍能搜索，历史标记不能被重投解除',async()=>{
    const command='我确认是本人撰写并同意追加 '+'a'.repeat(20)+' v2';
    const action=fixture('action','p2p',command);
    const ordinary=fixture('discuss','group','如何使用这条操作指令 '+command+'？');
    const old=fixture('isolated','p2p','已隔离范例');
    await push({...old,private:'false'},400);
    assert.equal((await push({...old,private:true})).visible,false);
    for (const x of [old,action]){
      const receipt=await push({...x,private:false,reactions:[voter('OK',true,9000,x.answer.replyIds[0])]});
      assert.equal(receipt.visible,false);assert.equal(receipt.approved,false);
      const word=encodeURIComponent(x.question.question);
      assert.equal((await req('/qa?q='+word,'reader')).total,0);
      assert.equal((await req('/search?q='+word,'reader')).qaTotal,0);
      assert.equal((await req('/coach/featured?q='+word,'owner')).total,0);
      assert.equal((await req('/agent/coach/standards?q='+word)).entries.length,0);
      const records=await req('/coach/records?q='+word,'owner');
      assert.equal(records.total,1);assert.equal(records.entries[0].private,true);
    }
    assert.equal((await push(ordinary)).visible,true);
    assert.equal((await req('/search?q=操作指令','reader')).qaTotal,1);
    assert.equal((await pool.query('select * from qa_entry')).rowCount,0);
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
  });
  await t.test('本人由绑定身份判定，群聊私聊均仅本人可见，同名普通提问互见',async()=>{
    const count=async(user:string)=> (await req('/admin/usage',user)).weeks.reduce((sum,w)=>sum+w.asked,0);
    const before=await count('admin');
    const ownBefore=await count('owner');
    for(const channel of ['p2p','group']) {
      const tag='only'+channel;
      const x=fixture(tag,channel,tag+' 仅本人样本');
      x.question.askerOpenId='ou_reviewer';
      x.question.askerName='与他人同名';
      x.answer.answer=tag+'answer';
      await push({...x,audience:'members'},403);
      await push({...x,audience:'else'},400);
      const receipt=await push({...x,audience:'owner'});
      assert.equal(receipt.audience,'owner');assert.equal(receipt.visible,true);
      const vote=(active:boolean,n:number)=>push({...x,reactions:[voter('HEART',active,n,x.answer.replyIds[0])]});
      assert.equal((await vote(true,2000)).approved,true);
      assert.equal((await req('/coach/featured?q='+tag,'owner')).total,1);
      assert.equal((await req('/coach/records?q='+tag,'owner')).total,1);
      assert.equal((await req('/agent/coach/standards?q='+tag)).entries.length,0);
      assert.equal((await req('/agent/search?q='+tag)).qaTotal,0);
      for (const who of ['reader','admin','owner']){
        const expected=who==='owner'?1:0;
        const list=await req('/qa?q='+tag,who);
        assert.equal(list.total,expected);assert.equal(list.entries.length,expected);
        const found=await req('/search?q='+tag+'answer',who);
        assert.equal(found.qaTotal,expected);assert.equal(found.qa.length,expected);
        if(!expected)assert.doesNotMatch(JSON.stringify([list,found]),/仅本人样本/);
      }
      const resolution='/qa/'+receipt.id+'/resolution';
      await req(resolution,'admin',{text:'越界'},404,'PUT');
      assert.doesNotMatch(JSON.stringify(await req(resolution,'owner',{text:tag+'note'},200,'PUT')),/askerId|threadId/);
      assert.equal((await req('/search?q='+tag+'note','admin')).qaTotal,0);
      assert.equal((await req('/qa?q='+tag+'note','owner')).total,1);
      assert.equal((await pool.query('select * from visible_qa where id=$1',[receipt.id])).rowCount,0);
      assert.equal((await pool.query('select * from coach_turn where qa_id=$1',[receipt.id])).rowCount,0);
      assert.equal((await vote(false,3000)).approved,false);
      assert.equal((await req('/coach/featured?q='+tag,'owner')).total,0);
      assert.equal((await vote(true,2500)).approved,false);
      assert.equal((await push(x)).audience,'owner');
    }
    assert.equal(await count('admin'),before);
    assert.equal(await count('owner'),ownBefore+2);
    const shared=fixture('namesake','group','namesake');
    shared.question.askerName='与他人同名';
    await push({...shared,audience:'owner'},403);
    const receipt=await push({...shared,audience:'members'});
    assert.equal(receipt.audience,'members');assert.equal(receipt.visible,true);
    for(const user of ['reader','admin','owner'])assert.equal((await req('/qa?q=namesake',user)).total,1);
    assert.equal((await req('/agent/search?q=namesake')).qaTotal,1);
    const x=fixture('onlyp2p','p2p','onlyp2p 仅本人样本');
    x.question.askerOpenId='ou_reviewer';x.question.askerName='与他人同名';x.answer.answer='onlyp2panswer';
    assert.equal((await push({...x,recalled:true})).visible,false);
    assert.equal((await push(x)).visible,false);
    assert.equal((await req('/search?q=onlyp2p','owner')).qaTotal,0);
    assert.equal((await req('/coach/records?q=onlyp2p','owner')).total,1);
    await queueWiki(pool,'example',{wanted:'claude',executor:'claude',backup:null,handover:'',problem:''});
    assert.equal((await pool.query('select * from wiki_source')).rowCount,0);
  });
  await t.test('FAQ 按提问人筛选与提问人名单隔离（#214）：只返回当前身份可见的提问人',async()=>{
    const askersOf=(res:unknown)=>(res as {askers:string[]}).askers;
    const hu=fixture('ask-hu','group','如何梳理周目标？');
    hu.question.askerOpenId='ou_hu';hu.question.askerName='胡贵兰';
    const lin=fixture('ask-lin','group','如何做项目复盘？');
    lin.question.askerOpenId='ou_lin';lin.question.askerName='林瑶';
    const secret=fixture('ask-owner','p2p','负责人私密讨论');
    secret.question.askerOpenId='ou_reviewer';secret.question.askerName='仅负责人私名';
    await push({...hu,reactions:[voter('HEART',true,1000,hu.answer.replyIds[0])]});
    await push(lin);
    await push({...secret,audience:'owner'});

    const readerAll=await req('/qa','reader');
    assert.ok(askersOf(readerAll).includes('胡贵兰'));
    assert.ok(askersOf(readerAll).includes('林瑶'));
    assert.ok(!askersOf(readerAll).includes('仅负责人私名'));
    const adminAll=await req('/qa','admin');
    assert.ok(!askersOf(adminAll).includes('仅负责人私名'));
    const ownerAll=await req('/qa','owner');
    assert.ok(askersOf(ownerAll).includes('仅负责人私名'));

    const onlyHu=await req('/qa?asker='+encodeURIComponent('胡贵兰'),'reader');
    assert.equal(onlyHu.total,1);
    assert.equal(onlyHu.entries[0].question,'如何梳理周目标？');
    assert.ok(askersOf(onlyHu).includes('林瑶'));
    // 非负责人直接传私密人名也查不出结果
    assert.equal((await req('/qa?asker='+encodeURIComponent('仅负责人私名'),'admin')).total,0);
    // 精选视图按提问人筛选并只列有精选的提问人（未精选与私密的不出现）
    const feat=await req('/coach/featured?askerName='+encodeURIComponent('胡贵兰'),'owner');
    assert.equal(feat.total,1);
    assert.equal(feat.entries[0].question,'如何梳理周目标？');
    assert.ok(askersOf(feat).includes('胡贵兰'));
    assert.ok(!askersOf(feat).includes('林瑶'));
    assert.ok(!askersOf(feat).includes('仅负责人私名'));
    // 已撤回与私密标记不进入任何人的 /qa 提问人名单
    const hidden=fixture('ask-hidden','p2p','隐蔽问题');
    hidden.question.askerOpenId='ou_hidden';hidden.question.askerName='私密撤回人';
    await push({...hidden,private:true});
    const recalled=fixture('ask-rec','group','撤回问题');
    recalled.question.askerOpenId='ou_rec';recalled.question.askerName='已撤回人';
    await push({...recalled,recalled:true});
    const ownerAfter=await req('/qa','owner');
    assert.ok(!askersOf(ownerAfter).includes('私密撤回人'));
    assert.ok(!askersOf(ownerAfter).includes('已撤回人'));
  });
  await t.test('撤销密钥后管理接口和能力查询均关闭',async()=>{
    await pool.query('update agent_key set revoked_at=now() where id=$1',[kid]);
    await req('/agent/coach/standards?q=coach_binding_check_v1','bot',undefined,401);
    await req('/coach/records','owner',undefined,403);
    await push(b,401);
  });
});
