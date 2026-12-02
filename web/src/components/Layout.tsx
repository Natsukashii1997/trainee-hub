import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Avatar, Empty, Icon, Mark, useSession, useToast, type Domain, type IconName } from './ui';
import { HealthStatus } from './Health';

/* 应用外壳（V3「柔光」）：左侧玻璃侧栏 + 右侧主区。顶栏由各页面通过 <Sheet> 渲染。
   导航按 PRD v3.0 总纲第 8 节「信息架构」：第一阶段只放带教的首页（待我判断）、我带的人，项目，管理区的成员与带教关系；
   不设独立的日程、待办、知识资料、AI 资产入口，v2.1 冻结的原型页不出现在导航里（#49）。这些页面的路由先留着，第二阶段前重切时再定去留。
   顶栏：搜索与通知（C 占位）、演示身份切换（只在演示模式出现）。 */

type Item = { to: string; icon: IconName; label: string; domain?: Domain; match?: string };
type Group = { title: string; items: Item[] };

/** 侧栏分组（总纲第 8 节）。第 6 页「反馈」做好后在「培养成长」里加入口（#76）；第二阶段的入口（路径与排期、路径模板、工作日日历、AI 与接入等）到时再加。 */
export function navGroups(role: 'trainee' | 'mentor', isAdmin: boolean): Group[] {
  const g: Group[] = [
    { title: '工作台', items: [{ to: '/', icon: 'home', label: '首页', domain: 'acc' }] },
    { title: '项目实践', items: [{ to: '/projects', icon: 'flag', label: role === 'trainee' ? '我的项目' : '项目', domain: 'acc', match: '/projects' }] },
  ];
  if (role === 'mentor') g.push({ title: '培养成长', items: [{ to: '/growth/mentees', icon: 'team', label: '我带的人', domain: 'grow', match: '/growth/mentees' }] });
  if (isAdmin) g.push({ title: '管理', items: [{ to: '/admin/members', icon: 'user', label: '成员与带教' }] });
  return g;
}

export function Sidebar() {
  const { actor } = useSession();
  const { pathname } = useLocation();
  if (!actor) return null;
  const isOn = (n: Item) => (n.to === '/' ? pathname === '/' : n.match ? pathname.startsWith(n.match) : pathname === n.to);
  const link = (n: Item) => (
    <NavLink key={n.to} to={n.to} end className={() => (isOn(n) ? 'on' : '')} aria-current={isOn(n) ? 'page' : undefined}>
      <span className={`t ${n.domain ? `d-${n.domain}` : 'd-week'}`}><Icon name={n.icon} /></span>{n.label}
    </NavLink>
  );
  const roleLabel = actor.role === 'trainee' ? '管培生' : actor.isAdmin ? '带教 · 管理' : '带教';
  const who = <><Avatar name={actor.name} /><span><b>{actor.name}</b><small>{roleLabel}</small></span></>;
  return (
    <aside className="side" aria-label="主导航">
      <Link to="/" className="brand"><Mark /><div><b>管培生工作台</b><small>TRAINEE HUB</small></div></Link>
      <div className="side-scroll">
        {navGroups(actor.role, actor.isAdmin).map(g => (
          <div key={g.title}>
            <div className="grp">{g.title}</div>
            <nav className="nav" style={{ marginTop: 0 }} aria-label={g.title}>{g.items.map(link)}</nav>
          </div>
        ))}
      </div>
      {/* 管培生的成长档案第三阶段才做（总纲 12.3），底部只显示身份；带教点进「我带的人」 */}
      {actor.role === 'trainee' ? <div className="me">{who}</div> : <Link className="me" to="/growth/mentees" aria-label={`${actor.name}，进入我带的人`}>{who}</Link>}
    </aside>
  );
}

/** 页面级错误边界：页面按需加载，单个页面出错（含模块加载失败）只影响主区，侧栏照常可用 */
class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="main">
        <div className="card" style={{ marginTop: 56 }}>
          <Empty size="lg" icon="alert" title="这个页面暂时打不开">{this.state.error.message}</Empty>
        </div>
      </main>
    );
  }
}
/** 套在独立页面（如登录）外面：错误边界 + 按需加载的等待态 */
export function PageFrame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <PageBoundary key={pathname}><Suspense fallback={<main className="main" aria-busy="true" />}>{children}</Suspense></PageBoundary>;
}

/** 登录后的外壳：没登录（或非演示模式）转去登录页；连不上后端时说明怎么启动 */
export function AppLayout() {
  const { status } = useSession();
  if (status === 'loading') return <div className="app" aria-busy="true" />;
  if (status === 'anon' || status === 'closed') return <Navigate to="/login" replace />;
  if (status === 'offline') {
    return (
      <div className="app" style={{ gridTemplateColumns: '1fr' }}>
        <main className="main">
          <div className="card" style={{ marginTop: 56 }}>
            <Empty size="lg" icon="alert" title="连不上后端服务">
              工作台的数据都来自本机后端。请在项目目录运行 <code>TRAINEE_HUB_DEMO=1 npm run dev:all</code>，再刷新这一页。
            </Empty>
          </div>
        </main>
      </div>
    );
  }
  return <div className="app"><Sidebar /><PageFrame><Outlet /></PageFrame><HealthStatus /></div>;
}

/** 演示身份切换（页面清单 G3）：只在演示模式出现，在示例管培生和示例带教之间切换。
    用自绘的弹出列表而不是原生 select：样式能跟 V3 一致，也能用真实点击检查（全局坑 G-11）。 */
function IdentitySwitch() {
  const { demo, actor, identities, switchTo } = useSession();
  const say = useToast();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!demo || !actor) return null;
  const label = (i: { role: string; isAdmin: boolean }) => (i.role === 'trainee' ? '管培生' : i.isAdmin ? '带教 · 管理' : '带教');
  const pick = (id: string) => {
    setOpen(false);
    if (id === actor.id) return;
    switchTo(id).then(() => say(`已切换为${identities.find(i => i.id === id)?.name ?? ''}`), (err: Error) => say(err.message));
  };
  return (
    <div className="idsw" ref={box}>
      <button type="button" className="idsw-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`演示身份：${actor.name}（${label(actor)}），点击切换`} onClick={() => setOpen(o => !o)}>
        <span className="idsw-k">演示身份</span><Avatar name={actor.name} size="sm" /><b>{actor.name}</b><small>{label(actor)}</small><Icon name="down" />
      </button>
      {open && (
        <div className="idsw-menu" role="menu" aria-label="切换示例身份">
          {identities.map(i => (
            <button key={i.id} type="button" role="menuitemradio" aria-checked={i.id === actor.id} className={i.id === actor.id ? 'on' : undefined} onClick={() => pick(i.id)}>
              <Avatar name={i.name} size="sm" /><span className="idsw-t"><b>{i.name}</b><small>{label(i)}</small></span>{i.id === actor.id && <Icon name="check" />}
            </button>
          ))}
          <div className="idsw-foot">演示模式 · 只用虚构的示例数据</div>
        </div>
      )}
    </div>
  );
}

export type Crumb = { label: string; to?: string };
/** 主区：顶栏（面包屑、演示身份、搜索与通知占位、主按钮）+ 可选二级标签 + 内容。action 传 null 或不传都不显示主按钮。 */
export function Sheet({ crumbs, tabs, action, children }: { crumbs: Crumb[]; tabs?: { to: string; label: string; tag?: string }[]; action?: ReactNode; children: ReactNode }) {
  const say = useToast();
  const trail: Crumb[] = crumbs[0]?.label === '工作台' ? crumbs : [{ label: '工作台', to: '/' }, ...crumbs];
  return (
    <main className="main">
      <header className="top">
        <nav className="crumb" aria-label="面包屑">
          {trail.map((cr, i) => (
            <span key={`${cr.label}-${i}`} style={{ display: 'contents' }}>
              {i > 0 && <Icon name="right" />}
              {i === trail.length - 1 ? <b aria-current="page">{cr.label}</b> : cr.to ? <Link to={cr.to}>{cr.label}</Link> : <span>{cr.label}</span>}
            </span>
          ))}
        </nav>
        <IdentitySwitch />
        <button className="ibtn" type="button" aria-label="搜索（以后）" title="全局搜索：以后做" onClick={() => say('全局搜索以后做')}><Icon name="search" /></button>
        <button className="ibtn" type="button" aria-label="通知（以后）" title="通知中心：以后做" onClick={() => say('通知中心以后做')}><Icon name="bell" /></button>
        {action ?? null}
      </header>
      {tabs && (
        <nav className="tabs" aria-label="二级导航">
          {tabs.map(t => <NavLink key={t.to} to={t.to} end>{t.label}{t.tag && <span className="tag">{t.tag}</span>}</NavLink>)}
        </nav>
      )}
      <div className="content">{children}</div>
    </main>
  );
}
