// 成员与带教关系（v3.0 第 7 页 M1，issue #48）：成员列表、每人的带教关系、指定或更换带教（C17）。
// 站名（module.name）本身带「岗」，不再拼。
// 版式沿用原型「成员与角色」：页头 + 成员表格；指定带教在右侧抽屉里做。数据来自后端 /api/views/admin/members，只给管理者（服务端判定）。
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, CardHead, Drawer, Empty, Icon, MetaPill, PageHead, Segmented, StatusPill, useSession, useToast } from '../components/ui';
import { command, ServerError, view } from '../data/server';
import { fmtDate } from '../lib/time';
import { AdminSheet } from './Admin';

type Scope = 'all' | 'station' | 'project';
export interface Relation {
  id: string; mentorId: string; mentorName: string; traineeId: string; traineeName: string;
  scope: Scope; stationId: string | null; stationName: string | null; projectId: string | null; projectName: string | null;
  startDate: string; endDate: string | null; state: 'active' | 'future' | 'ended';
}
export interface Member {
  id: string; name: string; role: 'trainee' | 'mentor'; isAdmin: boolean; cohort: string | null; joinedOn: string | null;
  station: { id: string; name: string; no: number } | null;
  relations: Relation[];
  stations: { id: string; no: number; name: string; startDate: string; endDate: string }[];
  /** role：在项目里是主责还是参与；leadName：主责姓名（项目评审人只按主责的项目带教推出） */
  projects: { id: string; name: string; status: string; role: 'lead' | 'member'; leadName: string | null }[];
}
export interface MembersView { today: string; mentors: { id: string; name: string; isAdmin: boolean }[]; members: Member[] }

const SCOPE_LABEL: Record<Scope, string> = { all: '全程', station: '某一站', project: '某个项目' };
/** 日期字段（YYYY-MM-DD，北京时间的那一天）转成能交给格式化函数的时刻 */
const day = (d: string) => fmtDate(`${d}T00:00:00+08:00`);
const errText = (e: unknown) => (e instanceof Error ? e.message : '没有成功，请稍后再试');
const roleText = (m: { role: Member['role']; isAdmin: boolean }) => (m.role === 'trainee' ? '管培生' : m.isAdmin ? '带教 · 管理' : '带教');
const scopeText = (r: Relation) => (r.scope === 'all' ? '全程' : r.scope === 'station' ? r.stationName ?? '某一站' : r.projectName ?? '某个项目');
const spanText = (r: Relation) =>
  r.state === 'future' ? `${day(r.startDate)} 起` : r.endDate ? `${day(r.startDate)} – ${day(r.endDate)}` : `${day(r.startDate)} 起至今`;
const sameObject = (r: Relation, scope: Scope, objectId: string) =>
  r.scope === scope && (scope === 'all' || (scope === 'station' ? r.stationId : r.projectId) === objectId);

/** 一段带教关系：范围 · 带教 · 起止；plain 时不显示范围（只有一位带教时，总纲第 4 节） */
function RelationLine({ r, who, plain }: { r: Relation; who: 'mentor' | 'trainee'; plain?: boolean }) {
  return (
    <span className="mb-rel">
      {!plain && <span className={`chip ${r.scope === 'all' ? 'acc' : r.scope === 'station' ? 'grow' : 'info'}`}>{r.scope === 'all' ? '全程' : r.scope === 'station' ? '站' : '项目'}</span>}
      {!plain && r.scope !== 'all' && <span className="mb-obj">{scopeText(r)}</span>}
      <b>{who === 'mentor' ? r.mentorName : r.traineeName}</b>
      <small className={r.state === 'future' ? 'mb-future' : undefined}>{spanText(r)}</small>
    </span>
  );
}

export function MembersAdmin() {
  const { actor } = useSession();
  const [data, setData] = useState<MembersView | null>(null);
  const [error, setError] = useState<{ status: number; text: string } | null>(null);
  const [filter, setFilter] = useState<'all' | 'trainee' | 'mentor'>('all');
  const [pickId, setPickId] = useState<string | null>(null);
  const who = actor?.isAdmin ? actor.id : null;
  // 换了身份（演示模式切换示例身份）要重新取；没有管理权限时外壳直接拦下，不发请求
  const load = useCallback(async () => {
    if (!who) return;
    try { setData(await view<MembersView>('admin/members')); setError(null); } catch (e) {
      setData(null); setError({ status: e instanceof ServerError ? e.status : 0, text: errText(e) });
    }
  }, [who]);
  useEffect(() => { void load(); }, [load]);
  const close = useCallback(() => setPickId(null), []);

  const members = data?.members ?? [];
  const trainees = members.filter(m => m.role === 'trainee');
  const noDefault = trainees.filter(m => !m.relations.some(r => r.scope === 'all' && r.state === 'active'));
  const list = members.filter(m => filter === 'all' || m.role === filter);
  const picked = members.find(m => m.id === pickId) ?? null;
  // 只有一位带教时（总纲第 4 节）：每位成员默认与这位带教建立全程关系，界面不显示全程、站、项目带教的区分
  const single = (data?.mentors.length ?? 0) <= 1;

  return (
    <AdminSheet group="plan" title="成员与带教">
      <PageHead
        kicker={<>期次与排期<i aria-hidden="true" />{members.length} 人</>}
        title={noDefault.length ? <>有 <em>{noDefault.length} 位管培生</em>还没有全程带教</> : <>成员与带教关系</>}
        sub={single
          ? '带教关系是带教信息的唯一来源：成果的评审负责人、「我带的人」都从这里推出。现在只有一位带教，每位管培生都和这位带教建立全程关系。更换时旧关系在新关系开始那天结束，记录保留。'
          : '带教关系是带教信息的唯一来源：成果的评审负责人、项目带教、「我带的人」都从这里推出。全程带教是默认带教；某一站、某个项目可以另指定。更换时旧关系在新关系开始那天结束，记录保留。'}
        right={data && <><MetaPill>管培生 <b>{trainees.length}</b></MetaPill><MetaPill>带教 <b>{data.mentors.length}</b></MetaPill><MetaPill>管理者 <b>{data.mentors.filter(m => m.isAdmin).length}</b></MetaPill></>}
      />
      <section className="card" style={{ marginTop: 12 }} aria-label="全部成员">
        <CardHead title="全部成员" sub={data ? `${list.length} 人` : undefined}>
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: '全部' }, { value: 'trainee', label: '管培生' }, { value: 'mentor', label: '带教' }]} />
        </CardHead>
        {error ? <Empty icon="alert" title={error.status === 403 ? '没有权限查看' : '加载失败'}>{error.text}</Empty>
          : !data ? <p className="sub">加载中…</p>
          : (
            <table className="tbl mb-tbl">
              <thead><tr><th style={{ width: 200 }}>成员</th><th style={{ width: 120 }}>角色</th><th style={{ width: 150 }}>当前站</th><th>带教关系</th><th style={{ width: 120 }} aria-label="操作" /></tr></thead>
              <tbody>
                {list.map(m => {
                  const current = m.relations.filter(r => r.state !== 'ended');
                  const ended = m.relations.length - current.length;
                  const lacksDefault = m.role === 'trainee' && !current.some(r => r.scope === 'all' && r.state === 'active');
                  return (
                    <tr key={m.id}>
                      <td>
                        {m.role === 'trainee'
                          ? <Link to={`/growth/people/${m.id}`} className="row" style={{ gap: 10 }}><Avatar name={m.name} size="sm" /><span><b>{m.name}</b><span className="s">{m.cohort ?? '—'}</span></span></Link>
                          : <span className="row" style={{ gap: 10 }}><Avatar name={m.name} size="sm" /><span><b>{m.name}</b><span className="s">{m.relations.length ? `在带 ${new Set(m.relations.map(r => r.traineeId)).size} 人` : '现在没有带的人'}</span></span></span>}
                      </td>
                      <td><StatusPill tone={m.role === 'trainee' ? 'plain' : m.isAdmin ? 'acc' : 'info'}>{roleText(m)}</StatusPill></td>
                      <td>{m.station ? <span>{m.station.name}<span className="s">第 {m.station.no} 站</span></span> : <span className="muted">—</span>}</td>
                      <td>
                        <div className="mb-rels">
                          {current.map(r => <RelationLine key={r.id} r={r} who={m.role === 'trainee' ? 'mentor' : 'trainee'} plain={single} />)}
                          {lacksDefault && <span className="ad-admin">没有全程带教 · 由管理者兜底</span>}
                          {m.role === 'mentor' && !current.length && <span className="muted">—</span>}
                          {ended > 0 && <small className="muted">另有 {ended} 段已结束</small>}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {m.role === 'trainee' && <button type="button" className="btn sec sm" onClick={() => setPickId(m.id)}><Icon name="swap" />指定带教</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </section>
      <div className="ad-foot">
        {!single && <div className="note"><Icon name="info" /><span><b>全程带教</b>是默认带教，评审本人的成果、跟进整体进度；<b>某一站</b>的带教评审这一站的培养任务；<b>某个项目</b>的带教只在管培生是这个项目的主责时评审项目里的成果，给普通成员指定只让带教在「我带的人」里看到他。没有另指定时都由全程带教负责，全程带教也没有时由管理者兜底。</span></div>}
      </div>
      {picked && data && <AssignDrawer key={picked.id} m={picked} mentors={data.mentors} today={data.today} single={single} onClose={close} reload={load} />}
    </AdminSheet>
  );
}

/** 按 C17 的规则，预告在所选开始日这次指定会怎样（server/src/commands/growth.ts）：
 *  同一范围对象上，到开始日还生效的关系 = 没有结束日或结束日晚于开始日（结束日正好是开始日的已在那天被接替）；
 *  其中有比开始日更晚开始的 → 后端拒绝；所选带教已在其中 → 后端拒绝；其余的在开始日结束。 */
export function previewAssign(relations: Relation[], scope: Scope, objectId: string, startDate: string, mentorId: string) {
  const open = relations.filter(r => sameObject(r, scope, objectId) && (r.endDate === null || r.endDate > startDate));
  const later = open.filter(r => r.startDate > startDate);
  if (later.length) return { ok: false as const, kind: 'later' as const, open: later };
  if (open.some(r => r.mentorId === mentorId)) return { ok: false as const, kind: 'same' as const, open: open.filter(r => r.mentorId === mentorId) };
  return { ok: true as const, kind: open.length ? ('replace' as const) : ('new' as const), open };
}

/** 指定或更换带教（C17）：选范围和对象、带教、开始日；同一范围上到开始日还生效的关系在开始日结束。只有一位带教时只能指定全程带教（总纲第 4 节） */
function AssignDrawer({ m, mentors, today, single, onClose, reload }: { m: Member; mentors: MembersView['mentors']; today: string; single: boolean; onClose: () => void; reload: () => Promise<void> }) {
  const say = useToast();
  const [scopePick, setScope] = useState<Scope>('all');
  const scope: Scope = single ? 'all' : scopePick;
  const [stationId, setStationId] = useState(m.station?.id ?? m.stations[0]?.id ?? '');
  const [projectId, setProjectId] = useState(m.projects[0]?.id ?? '');
  const [mentorId, setMentorId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const objectId = scope === 'station' ? stationId : scope === 'project' ? projectId : '';
  const atStart = (x: string) => m.relations.some(r => sameObject(r, scope, objectId) && r.mentorId === x && (r.endDate === null || r.endDate > startDate) && r.startDate <= startDate);
  const mentorVal = mentorId || mentors.find(x => !atStart(x.id))?.id || mentors[0]?.id || '';
  const plan = previewAssign(m.relations, scope, objectId, startDate || today, mentorVal);
  const current = m.relations.filter(r => r.state !== 'ended');
  const history = m.relations.filter(r => r.state === 'ended');
  const project = m.projects.find(p => p.id === projectId);
  const objectName = scope === 'station' ? m.stations.find(s => s.id === stationId)?.name ?? '这一站' : scope === 'project' ? `「${project?.name ?? ''}」` : '全程';
  const when = startDate === today ? '今天' : day(startDate || today);
  const names = (rs: Relation[]) => rs.map(r => r.mentorName).join('、');
  const spans = (rs: Relation[]) => rs.map(spanText).join('；');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!mentorVal) { setErr('先选一位带教'); return; }
    if (!startDate) { setErr('选一个开始日'); return; }
    if (!plan.ok) return;
    setBusy(true);
    try {
      const input: Record<string, unknown> = { mentorId: mentorVal, traineeId: m.id, scope, startDate };
      if (scope === 'station') input.stationId = stationId;
      if (scope === 'project') input.projectId = projectId;
      const r = await command<{ endedIds: string[] }>('C17', input);
      const who = mentors.find(x => x.id === mentorVal)?.name ?? '';
      say(`${m.name}的${objectName}带教${r.endedIds.length ? '改为' : '指定为'}${who}${startDate === today ? '，今天生效' : `，${day(startDate)} 起生效`}`);
      onClose();
      await reload();
    } catch (e2) { setErr(errText(e2)); } finally { setBusy(false); }
  };

  // 这次指定对评审人的影响（server/src/mentor.ts）：项目评审人只按主责管培生的项目带教推出
  const effect = scope === 'all'
    ? '之前交的成果评审人不变；之后交的成果，没有另外指定站或项目带教的，由新带教评审。'
    : scope === 'station'
      ? '之前交的成果评审人不变；之后这一站培养任务的成果由新带教评审。'
      : project?.role === 'lead'
        ? `${m.name}是这个项目的主责：之前交的成果评审人不变，之后项目里交的成果由新带教评审。`
        : `${m.name}不是这个项目的主责（主责是${project?.leadName ?? '另一位管培生'}）：项目里成果的评审人按主责的带教推出，这次指定不改派评审，只让新带教在「我带的人」里看到${m.name}。`;

  return (
    <Drawer open onClose={onClose} width={460} title={single ? `${m.name} · 指定全程带教` : `${m.name} · 指定带教`}
      sub={[m.cohort, m.station ? `当前在${m.station.name}` : null].filter(Boolean).join(' · ')}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>取消</button><button type="submit" form="mb-assign" className="btn pri" disabled={busy || !plan.ok}><Icon name="check" />确认指定</button></>}>
      <div className="sec-l" style={{ marginTop: 0 }}><span>现在的带教关系</span></div>
      <div className="mb-rels">
        {current.length ? current.map(r => <RelationLine key={r.id} r={r} who="mentor" plain={single} />) : <span className="muted">还没有带教关系</span>}
      </div>
      <div className="divider" />
      <form id="mb-assign" className="stack" style={{ gap: 14 }} onSubmit={submit}>
        {single
          ? <div className="note"><Icon name="info" /><span>现在只有一位带教：每位管培生都和这位带教建立全程关系，不区分站和项目带教（总纲第 4 节）。出现第二位带教后，这里才能按站、按项目另指定。</span></div>
          : (
            <div className="field"><span>范围</span>
              <Segmented full value={scope} onChange={v => { setScope(v); setMentorId(''); setErr(''); }} options={[
                { value: 'all', label: SCOPE_LABEL.all },
                { value: 'station', label: SCOPE_LABEL.station, disabled: !m.stations.length, title: m.stations.length ? undefined : '还没有个人路径' },
                { value: 'project', label: SCOPE_LABEL.project, disabled: !m.projects.length, title: m.projects.length ? undefined : '还没有参与的项目' },
              ]} />
            </div>
          )}
        {scope === 'station' && (
          <label className="field"><span>哪一站</span>
            <select className="select" value={stationId} onChange={e => { setStationId(e.target.value); setMentorId(''); setErr(''); }}>
              {m.stations.map(s => <option key={s.id} value={s.id}>第 {s.no} 站 · {s.name} · {day(s.startDate)} – {day(s.endDate)}</option>)}
            </select>
          </label>
        )}
        {scope === 'project' && (
          <label className="field"><span>哪个项目</span>
            <select className="select" value={projectId} onChange={e => { setProjectId(e.target.value); setMentorId(''); setErr(''); }}>
              {m.projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.role === 'lead' ? '（主责）' : ''}</option>)}
            </select>
          </label>
        )}
        <div className="form-grid">
          <label className="field"><span>带教</span>
            <select className="select" value={mentorVal} onChange={e => { setMentorId(e.target.value); setErr(''); }}>
              {mentors.map(x => <option key={x.id} value={x.id}>{x.name}{x.isAdmin ? '（管理）' : ''}</option>)}
            </select>
          </label>
          <label className="field"><span>开始日</span><input className="input" type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setErr(''); }} /></label>
        </div>
        {plan.ok
          ? (
            <div className="note"><Icon name="info" /><span>
              {plan.kind === 'replace'
                ? <>到{when}，{objectName}由 <b>{names(plan.open)}</b> 带（{spans(plan.open)}），确认后这段关系在{when}结束，记录保留。</>
                : <>到{when}，{objectName}没有另外指定的带教，这次是新增，不会结束其他关系。</>}
              {effect}
            </span></div>
          )
          : (
            <div className="note warn" role="status"><Icon name="alert" /><span>
              {plan.kind === 'later'
                ? <>{objectName}已排好 <b>{names(plan.open)}</b> 从 {day(plan.open[0].startDate)} 开始带，比所选开始日晚，这样指定会被拒绝：开始日选在 {day(plan.open[0].startDate)} 或之后，或先调整那一条。</>
                : <>到{when}，<b>{names(plan.open)}</b> 已经在带{objectName}（{spans(plan.open)}），不用再指定。</>}
            </span></div>
          )}
        {err && <div className="errmsg" role="alert">{err}</div>}
      </form>
      {history.length > 0 && <>
        <div className="sec-l"><span>已结束的带教关系</span></div>
        <div className="mb-rels">{history.map(r => <RelationLine key={r.id} r={r} who="mentor" plain={single} />)}</div>
      </>}
    </Drawer>
  );
}
