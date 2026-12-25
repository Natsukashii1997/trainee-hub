import { Link } from 'react-router-dom';
import { Sheet, type Crumb } from '../components/Layout';
import { CardHead, Empty, Icon, MetaPill, PageHead, StatusPill, Tile, type Domain, type IconName } from '../components/ui';
import * as api from '../data/api';

/* 杂项：还没做的页面占位、二期 / 三期占位页。 */

// =====================================================================
// 还没做的页面（页面清单编号）：第一阶段要做的写明在哪张 issue 实现；
// v3.0 冻结的（issue 为 null）不出现在导航里，路由先留着，第二阶段前重切时再定（总纲 12.3）
// =====================================================================
const PENDING: Record<string, { title: string; level: 'A' | 'B' | 'C'; issue: number | null; crumbs: Crumb[]; desc: string }> = {
  P1: { title: '项目列表', level: 'A', issue: 74, crumbs: [{ label: '项目实践' }], desc: '项目名称、状态、主责、当前里程碑、受阻标记、项目带教；可创建项目。' },
  P2: { title: '项目详情', level: 'A', issue: 73, crumbs: [{ label: '项目实践', to: '/projects' }], desc: '项目目标与验收条件、里程碑列表与状态；新建里程碑时写任务标准；项目结论与结项。' },
  T5: { title: '阶段复盘', level: 'B', issue: null, crumbs: [{ label: '培养成长' }], desc: '自评 5 问、带教结论；自动汇总项目、成果、反馈和证据覆盖。' },
  K2: { title: '知识资料', level: 'B', issue: null, crumbs: [{ label: '知识与工具' }], desc: '资料卡片、四维标签筛选；模板与 SOP 筛选视图。' },
  K3: { title: '业务案例', level: 'B', issue: null, crumbs: [{ label: '知识与工具' }], desc: '案例列表与详情：来源项目、方法、验证结果、已知限制。' },
  K5: { title: 'FAQ', level: 'C', issue: null, crumbs: [{ label: '知识与工具' }], desc: '带教机器人审核入库的问答，随机器人接口一起做。' },
  M2: { title: '能力项', level: 'A', issue: null, crumbs: [{ label: '管理', to: '/admin' }], desc: '能力项列表与版本；维护能力项（C18）。' },
};

export function Pending({ page }: { page: keyof typeof PENDING }) {
  const p = PENDING[page];
  return (
    <Sheet crumbs={[...p.crumbs, { label: p.title }]}>
      <PageHead kicker={<>{page}<i aria-hidden="true" />{p.level} 级</>} title={p.title} sub={p.desc} right={<MetaPill>{p.issue ? `#${p.issue}` : '第一阶段不做'}</MetaPill>} />
      <div className="bento">
        <section className="card s12" aria-label="还没做">
          {p.issue
            ? <Empty size="lg" icon="flag" title={`这一页在 #${p.issue} 实现`}>入口已经在导航里，页面内容还没做。</Empty>
            : <Empty size="lg" icon="flag" title="第一阶段不做这一页">PRD v3.0 第一阶段只做任务闭环的 8 页，这一页先不出现在导航里，第二阶段前再定。</Empty>}
        </section>
      </div>
    </Sheet>
  );
}

// =====================================================================
// 二期 / 三期占位
// =====================================================================
type Feature = { icon: IconName; domain: Domain; title: string; desc: string; phase?: string };
const SOON: Record<'knowledge' | 'incentive' | 'admin', { phase: string; crumbs: { label: string; to?: string }[]; title: string; em: string; desc: string; features: Feature[]; why: string }> = {
  knowledge: {
    phase: '二期', crumbs: [{ label: '知识' }], title: '知识', em: '跟着任务走',
    desc: '资料本体留在飞书「管培生知识库」，工作台自动同步目录、以资料卡片展示，挂到阶段和任务上。打开时跳回飞书，权限由飞书判断。',
    features: [
      { icon: 'book', domain: 'ment', title: '资料库', desc: '按阶段、主题、类型、岗位四个维度筛选，点开跳飞书' },
      { icon: 'q', domain: 'week', title: 'FAQ', desc: '带教机器人审核入库的问答，可按标签筛选和搜索' },
      { icon: 'star', domain: 'team', title: '作品集', desc: '经本人同意的优秀产出，对外展示' },
    ],
    why: '一期先在任务详情和首页「当前岗位资料」里推送资料卡。',
  },
  incentive: {
    phase: '三期', crumbs: [{ label: '激励' }], title: '激励', em: '只奖励对团队的贡献',
    desc: '积分不奖励完成本职培训任务（那由考核负责），只奖励资产上架、被同事用过、分享会主讲、作品集入选这些对团队有用的事。',
    features: [
      { icon: 'award', domain: 'ai', title: '贡献榜', desc: '月榜和总榜，只按贡献积分排名；不做带教排行' },
      { icon: 'trend', domain: 'grow', title: '我的积分', desc: '每一分从哪来，管理员审核时可手动加权' },
      { icon: 'gift', domain: 'team', title: '兑换', desc: 'AI 工具额度、学习资源、特权荣誉；线上申请，线下发放' },
    ],
    why: '贡献从一期起就记在事件日志里，三期上线时按历史补算。',
  },
  admin: {
    phase: '二期', crumbs: [{ label: '管理后台', to: '/admin' }, { label: '内容与系统' }], title: '内容与系统', em: '二期开放',
    desc: '公告、标签、知识库同步和积分规则的后台设置，随二期、三期功能一起上线。机器人接口密钥已并入一期的「AI 与接入」。',
    features: [
      { icon: 'mega', domain: 'team', title: '公告发布', desc: '只由管理员发，进团队动态' },
      { icon: 'filter', domain: 'week', title: '标签维护', desc: '主题、类型、岗位三个固定列表，贡献者只能选' },
      { icon: 'sync', domain: 'ment', title: '知识库同步', desc: '同步飞书知识库目录，新资料待标注' },
      { icon: 'award', domain: 'ai', title: '积分规则与加权', desc: '各类贡献的分值与上限，审核时可手动加权', phase: '三期' },
    ],
    why: '一期能用的后台：审核队列、成员与角色、期次、轮岗排期、工作日日历、路径模板、周期任务规则、AI 与接入。',
  },
};

export function Soon({ which }: { which: keyof typeof SOON }) {
  api.useDataVersion();
  const s = SOON[which];
  const contrib = api.leaderboard().reduce((n, x) => n + x.count, 0);
  return (
    <Sheet crumbs={s.crumbs} action={which === 'admin' ? null : undefined}>
      <style>{CSS}</style>
      <PageHead
        kicker={<>{s.phase}上线<i aria-hidden="true" />现在还不能用</>}
        title={<>{s.title}：<em>{s.em}</em></>}
        sub={s.desc}
        right={<MetaPill>{s.phase}</MetaPill>}
      />
      <div className="bento">
        {s.features.map(f => (
          <section key={f.title} className={`card ${s.features.length === 4 ? 's3' : 's4'} sn-f stretch`} aria-label={f.title}>
            <div className="row"><Tile icon={f.icon} domain={f.domain} size="lg" /><StatusPill tone="plain">{f.phase ?? s.phase}</StatusPill></div>
            <h3>{f.title}</h3>
            <p>{f.desc}</p>
            <div className="sn-ghost" aria-hidden="true"><i /><i /><i /></div>
          </section>
        ))}
        <section className={`card dark ${s.features.length % 3 === 2 ? 's4' : 's12'} sn-now`} aria-label="现在可以做什么">
          <div className="row" style={{ gap: 8, fontSize: 12, color: '#C9CCE0' }}><span className="sn-dt"><Icon name="flag" /></span>一期现在</div>
          <p>{s.why}</p>
          {which === 'incentive' && <div className="sn-big"><span className="bignum">{contrib}</span><small>条贡献已记录</small></div>}
          <div className="row" style={{ gap: 8, marginTop: 'auto', paddingTop: 14, flexWrap: 'wrap' }}>
            {which === 'knowledge' && <Link className="btn sec sm" to="/growth/me"><Icon name="grow" />去我的路径看资料</Link>}
            {which === 'incentive' && <Link className="btn sec sm" to="/ai"><Icon name="spark" />去贡献一个 AI 资产</Link>}
            {which === 'admin' && <><Link className="btn sec sm" to="/admin/review"><Icon name="shield" />审核队列</Link><Link className="btn sec sm" to="/admin/rotation"><Icon name="swap" />轮岗排期</Link></>}
            <Link className="btn ghost sm sn-home" to="/"><Icon name="home" />回到首页</Link>
          </div>
        </section>
      </div>
      {which !== 'admin' && (
        <section className="card flat" style={{ marginTop: 12 }} aria-label="分期">
          <CardHead title="分期" sub="PRD 第 12 节" />
          <div className="sn-phases">
            <div className="on"><b>一期</b><span>成长路径与带教、待办与日程、AI 资产与审核、个人档案、管理后台基础</span></div>
            <div className={s.phase === '二期' ? 'cur' : ''}><b>二期</b><span>知识库与 FAQ、考核、团队公告与活动、作品集、通知中心、全局搜索</span></div>
            <div className={s.phase === '三期' ? 'cur' : ''}><b>三期</b><span>积分、排行、兑换、徽章、用例墙、AI 学习路径</span></div>
          </div>
        </section>
      )}
    </Sheet>
  );
}

const CSS = `
.sn-f{display:flex;flex-direction:column;gap:6px;min-height:200px;overflow:hidden}
.sn-f .chip{margin-left:auto}
.sn-f h3{margin-top:12px;font-size:15px;font-weight:600}
.sn-f p{font-size:12.5px;line-height:1.7;color:var(--ink2)}
.sn-ghost{margin-top:auto;padding-top:14px;display:grid;gap:6px}
.sn-ghost i{display:block;height:8px;border-radius:5px;background:rgba(21,25,38,.05)}
.sn-ghost i:nth-child(1){width:86%}.sn-ghost i:nth-child(2){width:64%}.sn-ghost i:nth-child(3){width:42%}
.sn-now{display:flex;flex-direction:column;min-height:200px;padding:20px 22px}
.sn-now>p{margin-top:12px;font-size:13.5px;line-height:1.75;color:#E4E6F3;max-width:640px}
.sn-dt{width:24px;height:24px;border-radius:8px;display:grid;place-items:center;background:var(--ai);color:#2A1C00}
.sn-dt .ico{width:13px;height:13px}
.sn-big{margin-top:12px;display:flex;align-items:baseline;gap:8px}
.sn-big small{font-size:12px;color:#C9CCE0}
.sn-now .btn.ghost{color:#C9CCE0}
.sn-now .btn.ghost:hover{background:rgba(255,255,255,.08);color:#fff}
.sn-phases{margin-top:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sn-phases>div{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.55);display:grid;gap:4px}
.sn-phases b{font-size:13px;font-weight:600}
.sn-phases span{font-size:12px;color:var(--mute);line-height:1.6}
.sn-phases .on{background:var(--grow-soft)}
.sn-phases .on b{color:var(--grow-ink)}
.sn-phases .cur{background:#fff;box-shadow:0 0 0 1.5px var(--acc)}
.sn-phases .cur b{color:var(--acc-ink)}
`;
