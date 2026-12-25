// 用上线前的表结构放入合成记录，再执行正式迁移，验证上一版的查询也不会读到本人内容。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { migrationFiles } from '../migrate.ts';
import { sha256hex } from './session.ts';
import { listQa, usage } from './qa.ts';
import { listKnowledge } from './knowledge.ts';
import { queueWiki } from './wikiAuto.ts';

test('Coach 升级隔离历史原料，保留版本和无关文档。退回上一版也只能查到共享记录',async t=>{
  const url=process.env.TEST_DATABASE_URL;
  assert.equal(checkTestUrl(url),null);
  const schema='audience_'+randomUUID().replaceAll('-','');
  const pool=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  assert.equal(await checkConnectedTestDb(pool),null);
  await pool.query('create schema '+schema);
  t.after(async()=>{
    try{
      assert.equal(await checkConnectedTestDb(pool),null);
      await pool.query('drop schema '+schema+' cascade');
    }finally{await pool.end();}
  });
  const files=migrationFiles();
  const migration=readFileSync(files.find(f=>f.version==='0030_coach_audience')!.file,'utf8');
  for(const m of files.filter(f=>f.version<'0030'))await pool.query(readFileSync(m.file,'utf8'));
  const owner=randomUUID(), key=randomUUID();
  await pool.query("insert into member (id,open_id,union_id,tenant_key,name,is_admin) values ($1,'ou_web','on_root','example','同名',true)",[owner]);
  await pool.query("insert into agent_key (id,name,key_hash,created_by) values ($1,'test',$2,$3)",[key,sha256hex('example'),owner]);
  await pool.query('insert into coach_binding(key_id,owner_id,reviewer_hash) values($1,$2,$3)',[key,owner,sha256hex('ou_bot')]);
  const old=(name:string,who:string)=>pool.query(`insert into qa_entry(id,agent_name,external_id,key_id,asker_open_id,question,answer,asked_at)
    values($1,'test',$1,$2,$3,$1,'合成答复',now())`,[name,key,who]);
  await old('privateUnion','on_root');
  await old('ordinary','on_student');
  const prior=async(name:string,who:string)=>{
    const code=sha256hex('example|'+who);
    await pool.query(`insert into coach_entry(id,agent_name,external_id,key_id,asker_open_id,question,answer,asked_at)
      values($1,'test',$1,$2,$3,$1,'合成答复',now())`,[name,key,code]);
    await pool.query(`insert into coach_turn(qa_id,question_id,owner_id,asker_code,asker_name,conversation,channel,delivery,approved_at,private)
      values($1,$1,$2,$3,'同名','example','p2p','sent',now(),false)`,[name,owner,code]);
  };
  await prior('privateTurn','ou_bot');await prior('sharedTurn','ou_student');
  await assert.rejects(pool.query(migration),/无法验证存量问答/);
  assert.equal((await pool.query("select to_regclass('coach_owner_qa') as id")).rows[0].id,null);
  await old('privateOpen','ou_bot');
  for(const id of ['privateUnion','ordinary']){
    await pool.query("insert into wiki_source (id,title,content,added_by,qa_id,status) values ($1,$1,$1,$2,$1,'done')",[id,owner]);
    await pool.query("insert into wiki_page (id,title,content,status) values($1,$1,$1,'published')",[id]);
    await pool.query("insert into wiki_page_version(page_id,version,title,topic,summary,content,saved_by) values($1,1,$1,'','',$1,$2)",[id,owner]);
    await pool.query("insert into wiki_page_source (page_id,source_id) values ($1,$1)",[id]);
  }
  // 模拟旧时混合页面，保留飞书原料。普通文档应能独立重建同题页面。
  await pool.query("insert into wiki_source (id,title,content,added_by,doc_id,status) values ('document','文档','正常内容',$1,'document','done')",[owner]);
  await pool.query("insert into wiki_page_source(page_id,source_id) values ('privateUnion','document')");
  const unchanged=await pool.query('select * from qa_entry order by id');
  await pool.query(migration);
  // 旧代码直接更新 qa_entry，退回去也不能修改本人的历史处理结果。
  assert.equal((await pool.query("update qa_entry set resolution='越界' where id='privateOpen'")).rowCount,0);
  assert.deepEqual((await pool.query('select * from qa_entry_all order by id')).rows,unchanged.rows);
  const count=async(sql:string)=>(await pool.query('select count(*)::int n from '+sql)).rows[0].n;
  assert.equal(await count('visible_qa'),2);
  assert.equal(await count("coach_turn where approved_at is not null"),1);
  assert.equal(await count("coach_turn_all where approved_at is not null"),2);
  assert.equal((await listQa(pool,{limit:1})).total,2);
  assert.equal((await listQa(pool,{reader:owner,limit:1})).total,5);
  assert.equal((await listQa(pool,{words:['private'],limit:5})).total,0);
  assert.equal((await listQa(pool,{id:'privateOpen',limit:1})).total,0);
  assert.equal((await listQa(pool,{reader:owner,id:'privateOpen',limit:1})).total,1);
  assert.equal((await usage(pool)).weeks.reduce((n,w)=>n+w.asked,0),2);
  assert.equal((await usage(pool,owner)).weeks.reduce((n,w)=>n+w.asked,0),5);
  for(const table of ['wiki_source','wiki_page','wiki_page_version']){
    const total=table==='wiki_source'?3:2;
    assert.equal(await count(table),total-1);
    assert.equal(await count(table+'_all'),total);
  }
  assert.equal((await listKnowledge(pool,{words:['private'],limit:6,excerpt:2000})).total,0);
  assert.equal((await listKnowledge(pool,{words:['ordinary'],limit:6})).total,1);
  await pool.query("update wiki_page set summary='更正' where id='privateUnion'");
  assert.equal(await count("wiki_page_all where summary='更正'"),0);
  assert.equal((await pool.query("update wiki_page set summary='更正' where id='ordinary'")).rowCount,1);
  // 写入同名共享页只取普通文档原料，受限标题不再形成可探测的重名冲突。
  await pool.query("update wiki_source set content='普通文档修订' where doc_id='document'");
  await pool.query("insert into wiki_page(id,title,content,status) values('rebuild','PRIVATEUNION','普通文档修订','published')");
  await pool.query("insert into wiki_page_source(page_id,source_id) values ('rebuild','document')");
  const found=await listKnowledge(pool,{words:['privateUnion'],limit:6,excerpt:2000});
  assert.equal(found.total,1);
  assert.equal(found.cards[0].content,'普通文档修订');
  assert.equal(await count("wiki_page_all where id='privateUnion' and content='privateUnion'"),1);
  await assert.rejects(pool.query("insert into wiki_page(title,content) values('PrivateUnion','重复')"),/wiki_page_title_idx/);
  await queueWiki(pool,'example',{wanted:'claude',executor:'claude',backup:null,handover:'',problem:''});
  assert.equal(await count("ai_task where input::text like '%privateUnion%'"),0);
});
