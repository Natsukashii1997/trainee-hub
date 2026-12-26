import type pg from 'pg';
import { EMOJI, protectText, safeLinks, scrubQa } from '../coach/safeQa.ts';
import { obj, str } from './feishuApp.ts';
import { bad, type Body, jsonOf, text } from './input.ts';
import { hasWords, wordsOf, offsetOf } from './paging.ts';
import { ApiError, tx } from './resources.ts';
import { sha256hex, type Member } from './session.ts';


type Agent = { id: string; name: string; owner: string; tenant: string };
const forbidden = () => new ApiError(403,'未绑定该账号或接入端');
const conflict = () => new ApiError(409,'这条消息已经对应另一份记录');
const capabilities = {coachQaPolicy:'all-questions-v1',coachQaAudience:'owner-only-v1'} as const;
// 只识别完整的文档追加指令。普通问答提到操作步骤时仍按问答处理。
const proposalCommand = /^我确认是本人撰写并同意追加 [0-9a-f]{20} v[1-9]\d{0,9}$/u;
const idOf = (s: unknown) => {
  if (!/^om_[\w-]{1,150}$/.test(str(s))) throw bad('消息编号无效');
  return str(s);
};
const at = (n: unknown) => {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1_500_000_000_000 || n > Date.now() + 300000) throw bad('时间无效');
  return new Date(n);
};
const number = (s: unknown) => typeof s === 'number' && Number.isSafeInteger(s) && s >= 0 && s <= 2147483647 ? s : null;

async function binding(c: pg.PoolClient|pg.Pool, agent: Agent) {
  const {rows:[row]} = await c.query(
    `select b.reviewer_hash from coach_binding b join member m on b.owner_id=m.id join agent_key k on k.id=b.key_id
     where b.key_id=$1 and b.owner_id=$2 and m.tenant_key=$3 and m.is_admin and m.disabled_at is null and k.revoked_at is null and k.created_by=m.id and k.purpose='feishu' for share of b,m,k`,
    [agent.id,agent.owner,agent.tenant]);
  if (!row) throw forbidden();
  return row;
}
export async function isCoachOwner(pool:pg.Pool,member:Member){
  return member.isAdmin && Boolean((await pool.query(`select 1 from coach_binding b join agent_key k on k.id=b.key_id and k.created_by=b.owner_id where b.owner_id=$1 and k.revoked_at is null and k.purpose='feishu'`,[member.id])).rowCount);
}

// 新事件带上可重复提交的该轮快照。问答与卡片绑定只写一次，晚到的 pending 不能覆盖 sent。
export async function saveCoach(pool:pg.Pool,agent:Agent,b:Body) {
  return tx(pool,async c=>{
    const pin=await binding(c,agent);
    if(b.project!=='feishu-codex-2'||b.schema!==1)throw bad('接入项目不匹配');
    const q=obj(b.question),a=obj(b.answer),qid=idOf(q.messageId);
    const time=at(q.at),who=text(q,'askerOpenId','提问人',100,true);
    const chat=text(q,'chatId','会话',150,true);
    if(!/^ou_[\w-]+$/.test(who)||!/^oc_[\w-]+$/.test(chat)||!['p2p','group'].includes(str(q.chatType)))throw bad('会话或提问人不匹配');
    // 提问身份和审核身份都来自同一已绑定的答疑应用。客户端只能核对，不能指定权限。
    const audience=pin.reviewer_hash===sha256hex(who)?'owner':'members';
    if(b.audience!==undefined){
      if(b.audience!=='members'&&b.audience!=='owner')throw bad('未知的可见范围');
      if(b.audience!==audience)throw forbidden();
    }
    const person=sha256hex(agent.tenant+'|'+who);
    const identity=scrubQa(text(q,'askerName','姓名',100));
    const thread=str(q.threadId)||str(q.rootId)||str(q.parentId)||(q.chatType==='p2p'?who:qid);
    const conversation=sha256hex(agent.tenant+'|'+chat+'|'+thread);
    const prompt=text(q,'question','问题',50000,true);
    const question=protectText(prompt,identity);
    // 隔离标记保存在该轮记录上，重投和迟到的快照均不得解除它。
    if(b.private!==undefined&&typeof b.private!=='boolean')throw bad('隔离标记需要布尔值');
    const isolated=b.private===true||proposalCommand.test(prompt);
    const outcome=b.answer ? str(a.delivery):'pending';
    if(!['pending','sent','failed','uncertain'].includes(outcome)||(b.answer&&a.messageId!==qid))throw bad('回答不属于这个问题');
    const delivered=outcome==='sent';
    const answer=delivered?protectText(text(a,'answer','答案',120000,true),identity):'';
    const links=delivered?safeLinks(a.sources).map(l=>({...l,title:protectText(l.title,identity)})):[];
    const cards=delivered&&Array.isArray(a.replyIds)?a.replyIds.map(idOf):[];
    if(delivered&&(!cards.length||cards.length!==new Set(cards).size||cards.includes(qid)))throw bad('缺少有效的回答卡片');
    const answered=b.answer?at(a.at):null;
    if (answered && answered < time) throw bad('回答早于提问');
    const hash=sha256hex(jsonOf([question,answer,links,cards]));
    const ext='coach-v1-'+sha256hex(qid);
    await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[ext]);
    let rec=(await c.query('select t.*,e.question,e.asked_at from coach_turn_all t join coach_entry e on e.id=t.qa_id where question_id=$1 for update',[qid])).rows[0];
    if (rec && (rec.question!==question || +rec.asked_at!==+time || rec.channel!==q.chatType)) throw conflict();
    if(rec){
      const only=(await c.query('select owner_id from coach_owner_qa where qa_id=$1',[rec.qa_id])).rows[0];
      if((only?.owner_id??null)!==(audience==='owner'?agent.owner:null))throw conflict();
    }else{
      const inserted=await c.query(`insert into coach_entry(agent_name,external_id,key_id,question,asked_at,asker_open_id)
        values($1,$2,$3,$4,$5,$6) on conflict do nothing returning id`,[agent.name,ext,agent.id,question,time,person]);
      if(!inserted.rowCount)throw conflict();
      rec=(await c.query(`insert into coach_turn_all(qa_id,question_id,owner_id,asker_code,asker_name,conversation,parent_id,channel,private)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,[inserted.rows[0].id,qid,agent.owner,person,identity,conversation,str(q.parentId),q.chatType,isolated])).rows[0];
      if(audience==='owner')await c.query('insert into coach_owner_qa (qa_id,owner_id) values ($1,$2)',[rec.qa_id,agent.owner]);
    }
    const id=rec.qa_id;
    if(rec.asker_code!==person||rec.owner_id!==agent.owner||rec.conversation!==conversation)throw conflict();
    if(rec.delivery==='sent'&&delivered&&rec.payload_hash!==hash)throw conflict();
    if(isolated && !rec.private) await c.query('update coach_turn_all set private=true where qa_id=$1',[id]);
    if(rec.delivery!=='sent'&&answered&&!rec.recalled&&(delivered||!rec.answered_at||answered>rec.answered_at)){
      await c.query(`update coach_turn_all set delivery=$2,answered_at=$3,elapsed_ms=$4,effort=$5,model_configured=$6,revision=$7,
        payload_hash=$8 where qa_id=$1`,
        [id,outcome,answered,number(a.elapsedMs),scrubQa(text(a,'effort','推理档',40)),a.modelConfigured===true,scrubQa(text(a,'revision','规则版本',100)),hash]);
      if(delivered){
        await c.query('update coach_entry set answer=$2,sources=$3,model=$4,updated_at=now() where id=$1',[id,answer,jsonOf(links),scrubQa(text(a,'model','模型',100))]);
        const add=await c.query(`insert into coach_card(message_id,qa_id,part)
          select mid,$1,i-1 from unnest($2::text[]) with ordinality s(mid,i) on conflict do nothing`,[id,cards]);
        if(add.rowCount!==cards.length)throw conflict();
      }
    }
    if(!rec.recalled && Array.isArray(b.reactions))for(const raw of b.reactions){
      const vote=obj(raw),emoji=str(vote.emoji),mid=idOf(vote.messageId);
      if(!str(vote.operatorOpenId)||pin.reviewer_hash!==sha256hex(str(vote.operatorOpenId))||typeof vote.active!=='boolean'||
        !EMOJI.some(k=>k===emoji)||!delivered||!cards.includes(mid))throw forbidden();
      const changed=at(vote.at);
      if(changed<time)throw bad('表情早于提问');
      await c.query(`insert into coach_vote(message_id,emoji,active,action_at) values($1,$2,$3,$4)
        on conflict(message_id,emoji) do update set active=excluded.active,action_at=excluded.action_at
        where coach_vote.action_at<excluded.action_at or (coach_vote.action_at=excluded.action_at and not excluded.active and coach_vote.active)`,
        [mid,emoji,vote.active,changed]);
    }
    const recalled=rec.recalled||b.recalled===true;
    const {rows:[updated]}=await c.query(`update coach_turn_all t set recalled=$2, approved_at=case when not $2 and not t.private and delivery='sent'
      then (select min(v.action_at) from coach_card k join coach_vote v on v.message_id=k.message_id where k.qa_id=t.qa_id and v.active) end
      where t.qa_id=$1 returning t.*`,[id,recalled]);
    if(Boolean(rec.approved_at)!==Boolean(updated.approved_at)){
      await c.query('insert into coach_decision(qa_id,approved,answer_hash,reason) values($1,$2,$3,$4)',[id,!!updated.approved_at,updated.payload_hash,recalled?'recalled':'reaction']);
      await c.query('update coach_turn_all set approval_changed_at=now() where qa_id=$1',[id]);
    }
    // 与 qa_audience 使用相同条件，可见性仅限实际受众，以本次事务最终保存的状态为准。
    return {id,delivery:updated.delivery,approved:!!updated.approved_at,recalled,audience,visible:!updated.private&&!updated.recalled};
  });
}

export async function coachList(pool:pg.Pool,member:Member,url:URL,featured:boolean){
  if(!await isCoachOwner(pool,member))throw forbidden();
  const channel=url.searchParams.get('channel')||'';
  if(channel&&!['group','p2p'].includes(channel))throw bad('未知渠道');
  const askerName=url.searchParams.get('askerName')?.trim()||'';
  const args=[member.id,wordsOf(url),url.searchParams.get('asker')||'',url.searchParams.get('thread')||'',channel,askerName];
  const from=`from coach_turn_all t join coach_entry e on e.id=t.qa_id
    where t.owner_id=$1 ${featured?'and not t.private and not t.recalled and t.approved_at is not null':''}
    and ${hasWords('$2',"concat_ws(' ', e.question,e.answer,t.asker_name)")}
    and ($3='' or t.asker_code=$3) and ($4='' or t.conversation=$4) and ($5='' or t.channel=$5) and ($6='' or t.asker_name=$6)`;
  const [{rows}, totalRes, askersRes] = await Promise.all([
    pool.query(`select e.id,e.question,e.answer,e.sources,e.asked_at as "askedAt",t.answered_at as "answeredAt",
     e.model,t.effort,t.elapsed_ms as "elapsedMs",t.model_configured as "modelConfigured",t.revision,t.channel,t.delivery,t.private,
     t.asker_name as "askerName",t.asker_code as "askerId",t.conversation as "threadId",t.recalled,t.approved_at as "approvedAt",
     array(select distinct v.emoji from coach_vote v join coach_card k using(message_id) where k.qa_id=e.id and v.active order by v.emoji) as reactions
    ${from} order by ${featured?'t.approved_at desc,':''}e.asked_at desc,e.id limit 50 offset $7`,[...args,offsetOf(url)]),
    pool.query<{n:number}>('select count(*)::int n '+from,args),
    featured
      ? pool.query<{name:string}>(`select distinct t.asker_name as name from coach_turn_all t where t.owner_id=$1 and not t.private and not t.recalled and t.approved_at is not null and t.asker_name is not null and btrim(t.asker_name)<>'' order by t.asker_name`,[member.id])
      : Promise.resolve(null),
  ]);
  return {entries:rows,total:totalRes.rows[0].n,...(askersRes?{askers:askersRes.rows.map(r=>r.name)}:{})};
}

export async function coachingReferences(pool:pg.Pool,agent:Agent,url:URL){
  await binding(pool,agent);
  const terms=wordsOf(url);
  if(terms.length===1&&terms[0]==='coach_binding_check_v1')return {...capabilities,entries:[]};
  if(!terms.length)throw bad('请提供关键词');
  const {rows}=await pool.query(`select e.question,e.answer,e.sources,t.approved_at as "approvedAt"
    from coach_turn t join coach_entry e on t.qa_id=e.id where t.approved_at is not null and not t.private and not t.recalled and t.owner_id=$2
    and ${hasWords('$1',"concat_ws(' ',e.question,e.answer)")} order by t.approved_at desc limit 4`,[terms,agent.owner]);
  return {...capabilities,entries:rows};
}
