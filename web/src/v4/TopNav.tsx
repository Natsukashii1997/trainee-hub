// v4 顶部：通告条 + 顶栏（logo、四页导航、右侧主按钮）（#112）。
// 悬停：一块浅灰圆角底色在导航项之间滑动；带下拉的项箭头翻转，下拉面板跟着滑到当前项下面。
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

interface MenuItem { title: string; desc: string; to: string; icon: ReactNode }
interface NavItem { label: string; to: string; menu?: MenuItem[] }

const ico = (d: string) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const NAV: NavItem[] = [
  { label: '首页', to: '/v4' },
  {
    label: '分享', to: '/v4/share', menu: [
      { title: 'Prompt', desc: '复制就能用，也能填表生成。', to: '/v4/share?type=prompt', icon: ico('M5 7h14M5 12h9M5 17h6') },
      { title: 'Skill', desc: '下载即用的工作流程包。', to: '/v4/share?type=skill', icon: ico('M4 8l8-4 8 4-8 4-8-4zM4 8v8l8 4 8-4V8') },
      { title: '上传资源', desc: '把好用的东西分享给全组。', to: '/v4/share/new', icon: ico('M12 16V5M7 10l5-5 5 5M5 19h14') },
    ],
  },
  {
    label: '知识', to: '/v4/knowledge', menu: [
      { title: '知识库', desc: '飞书知识库里的文档索引。', to: '/v4/knowledge', icon: ico('M5 4h10l4 4v12H5zM14 4v5h5') },
      { title: '问答记录', desc: '大家问过、答过的问题。', to: '/v4/knowledge/qa', icon: ico('M5 5h14v10H9l-4 4z') },
    ],
  },
  {
    label: '发现', to: '/v4/discover', menu: [
      { title: 'AI News', desc: '每天的 AI 动态摘要。', to: '/v4/discover', icon: ico('M4 6h16v12H4zM8 10h8M8 14h5') },
      { title: 'GitHub Tidings', desc: '值得关注的开源项目。', to: '/v4/discover/github', icon: ico('M12 4a8 8 0 00-2.5 15.6c.4 0 .5-.2.5-.4v-1.5c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.2 1.9.9 2.3.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8a7.6 7.6 0 014 0c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.8-3.6 4 .3.3.6.8.6 1.5v2.2c0 .2.1.5.6.4A8 8 0 0012 4z') },
    ],
  },
];

export function Banner() {
  const [open, setOpen] = useState(() => localStorage.getItem('v4-banner-closed') !== '1');
  if (!open) return null;
  return (
    <div className="v4-banner">
      <p className="v4-banner-text">Skill 现在上传即用，拖进来就能分享给全组。</p>
      <span className="v4-banner-sep" aria-hidden="true" />
      <Link className="v4-banner-link" to="/v4/share?type=skill">
        了解更多
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </Link>
      <button
        type="button"
        className="v4-banner-close"
        aria-label="关闭通告"
        onClick={() => {
          localStorage.setItem('v4-banner-closed', '1');
          setOpen(false);
        }}
      >
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.3" /></svg>
      </button>
    </div>
  );
}

interface Rect { left: number; width: number }

export function TopNav() {
  const navRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [pill, setPill] = useState<Rect | null>(null);
  // 底色第一次出现时不从别处滑过来，直接在当前项上淡入
  const [instant, setInstant] = useState(true);
  const leaveTimer = useRef<number>(0);

  useLayoutEffect(() => {
    if (hover === null) return;
    const el = itemRefs.current[hover];
    const nav = navRef.current;
    if (!el || !nav) return;
    const a = el.getBoundingClientRect();
    const b = nav.getBoundingClientRect();
    setPill({ left: a.left - b.left, width: a.width });
  }, [hover]);

  const enter = (i: number) => {
    window.clearTimeout(leaveTimer.current);
    setInstant(hover === null);
    setHover(i);
  };
  const leave = () => {
    leaveTimer.current = window.setTimeout(() => setHover(null), 120);
  };
  const menu = hover === null ? undefined : NAV[hover].menu;

  return (
    <header className="v4-header">
      <Link to="/v4" className="v4-logo" aria-label="TraineeOS 首页" />
      <nav className="v4-nav" ref={navRef} onMouseLeave={leave} aria-label="主导航">
        <span
          className={`v4-pill${hover !== null ? ' on' : ''}${instant ? ' instant' : ''}`}
          style={pill ? { transform: `translateX(${pill.left}px)`, width: pill.width } : undefined}
          aria-hidden="true"
        />
        {NAV.map((item, i) => (
          <Link
            key={item.label}
            to={item.to}
            ref={el => { itemRefs.current[i] = el; }}
            className={`v4-nav-item${hover === i ? ' hover' : ''}`}
            onMouseEnter={() => enter(i)}
            onFocus={() => enter(i)}
            aria-haspopup={item.menu ? 'true' : undefined}
            aria-expanded={item.menu ? hover === i : undefined}
          >
            <span>{item.label}</span>
            {item.menu && (
              <svg className="v4-chevron" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                <path d={hover === i ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'} fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            )}
          </Link>
        ))}
        <div
          className={`v4-menu${menu ? ' on' : ''}${instant ? ' instant' : ''}`}
          style={pill ? { transform: `translateX(calc(${pill.left + pill.width / 2}px - 50%))` } : undefined}
          onMouseEnter={() => window.clearTimeout(leaveTimer.current)}
          role="menu"
          aria-hidden={!menu}
        >
          {(menu ?? []).map(m => (
            <Link key={m.title} to={m.to} className="v4-menu-item" role="menuitem" onClick={() => setHover(null)}>
              <span className="v4-menu-icon">{m.icon}</span>
              <span className="v4-menu-text">
                <span className="v4-menu-title">{m.title}</span>
                <span className="v4-menu-desc">{m.desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </nav>
      <Link to="/v4/share/new" className="v4-cta">
        上传分享
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </Link>
    </header>
  );
}
