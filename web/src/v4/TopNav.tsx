// v4 顶栏：logo、四页导航、右上角的登录或账号（#112、#150）。原站顶上的通告条不要（常浩 2026-12-18）；
// 右上角不放「上传分享」（常浩 2026-12-23）。「分享」没有下拉，点了直接进，上传按钮和 Prompt / Skill 切换都在分享页上；
// 顺序是首页、分享、发现、知识（常浩 2026-12-25，#176）。
// 悬停：一块浅灰圆角底色在导航项之间滑动；带下拉的项箭头翻转，下拉面板跟着滑到当前项下面。
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SITE_NAME } from './site';

interface MenuItem { title: string; desc: string; to: string; icon: ReactNode }
interface NavItem { label: string; to: string; menu?: MenuItem[] }

const ico = (d: string) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const NAV: NavItem[] = [
  { label: '首页', to: '/v4' },
  { label: '分享', to: '/v4/share' },
  {
    label: '发现', to: '/v4/discover', menu: [
      { title: 'AI News', desc: '每天的 AI 动态摘要。', to: '/v4/discover', icon: ico('M4 6h16v12H4zM8 10h8M8 14h5') },
      { title: 'GitHub Tidings', desc: '值得关注的开源项目。', to: '/v4/discover/github', icon: ico('M12 4a8 8 0 00-2.5 15.6c.4 0 .5-.2.5-.4v-1.5c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.2 1.9.9 2.3.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8a7.6 7.6 0 014 0c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.8-3.6 4 .3.3.6.8.6 1.5v2.2c0 .2.1.5.6.4A8 8 0 0012 4z') },
    ],
  },
  {
    label: '知识', to: '/v4/knowledge', menu: [
      { title: '知识库', desc: '整理过、互相链接的笔记。', to: '/v4/knowledge', icon: ico('M5 4h10l4 4v12H5zM14 4v5h5') },
      { title: 'FAQ', desc: '大家问过、答过的问题。', to: '/v4/knowledge/qa', icon: ico('M5 5h14v10H9l-4 4z') },
    ],
  },
];

interface Rect { left: number; width: number }

/** account：右上角放什么——没登录是「登录」，登录后是头像和名字 */
export function TopNav({ account }: { account?: ReactNode } = {}) {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [pill, setPill] = useState<Rect | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [anchorInstant, setAnchorInstant] = useState(true);
  const prevAnchor = useRef<number | null>(null);
  // 底色第一次出现时不从别处滑过来，直接在当前项上淡入
  const [instant, setInstant] = useState(true);
  const leaveTimer = useRef<number>(0);

  const activeIdx = NAV.findIndex(item => item.to !== '/v4' && (pathname === item.to || pathname.startsWith(`${item.to}/`)));

  useLayoutEffect(() => {
    const nav = navRef.current;
    const el = activeIdx >= 0 ? itemRefs.current[activeIdx] : null;
    if (!nav || !el) { prevAnchor.current = null; setAnchor(null); return; }
    const a = el.getBoundingClientRect();
    const b = nav.getBoundingClientRect();
    const next = a.left - b.left + a.width / 2 - 7;
    setAnchorInstant(prevAnchor.current === null);
    prevAnchor.current = next;
    setAnchor(next);
  }, [activeIdx, pathname]);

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
  const menuOf = (i: number | null) => (i === null ? undefined : NAV[i].menu);
  const menu = menuOf(hover);
  // 收起时面板要淡出 150ms：这段时间里继续显示上一次的内容，不闪一个空框
  const lastMenu = useRef<number | null>(null);
  if (menu) lastMenu.current = hover;
  // 只用键盘时：四项共用一个面板，在页面结构里排在四项后面。按 Tab 从当前项走进它的下拉，走完到下一项；Shift+Tab 从第一条退回当前项
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || hover === null || !menu) return;
    const links = [...menuRef.current!.querySelectorAll('a')];
    const at = document.activeElement;
    let to: HTMLElement | null | undefined;
    if (!e.shiftKey && at === itemRefs.current[hover]) to = links[0];
    else if (!e.shiftKey && at === links.at(-1)) to = itemRefs.current[hover + 1];
    else if (e.shiftKey && at === links[0]) to = itemRefs.current[hover];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };

  const maskId = useId();
  return (
    <header className="v4-header">
      <Link to="/v4" className="v4-logo v4-sail-logo" aria-label={`${SITE_NAME} 首页`}>
        <svg viewBox="-34 -34 68 68" width="28" height="28" fill="none" aria-hidden="true">
          <defs>
            <mask id={maskId}>
              <rect x="-36" y="-36" width="72" height="72" fill="#ffffff" />
              <path className="ts-ripple" d="M -18.2 15.8 C -12.6 12.1, -6.2 12.1, -0.4 15.0 C 5.6 18.0, 12.2 18.0, 18.0 14.8 C 18.7 14.4, 19.3 15.1, 18.8 15.8 C 13.0 19.6, 5.4 20.0, -1.0 16.9 C -6.6 14.2, -12.2 14.2, -17.6 17.0 C -18.3 17.3, -18.9 16.3, -18.2 15.8 Z" fill="#000000" />
            </mask>
          </defs>
          <circle className="ts-sun" cx="-16.4" cy="-18.2" r="5.0" fill="#f5c400" />
          <g className="ts-sails">
            <path d="M 3.0 -29.6 C 3.6 -30.2, 4.6 -30.0, 5.2 -29.4 C 15.8 -19.0, 21.8 -7.8, 21.6 3.0 C 21.6 4.0, 20.7 4.7, 19.7 4.5 C 13.4 3.2, 7.2 3.3, 2.4 4.6 C 1.5 4.8, 0.8 4.1, 1.0 3.2 C 3.2 -6.8, 3.6 -17.8, 2.5 -28.6 C 2.4 -29.0, 2.6 -29.3, 3.0 -29.6 Z" fill="#0070e0" />
            <path d="M -2.2 -19.8 C -1.6 -20.5, -0.6 -20.2, -0.5 -19.3 C 0.4 -11.4, 0.2 -3.6, -0.8 3.2 C -0.9 4.0, -1.7 4.5, -2.5 4.3 C -6.2 3.3, -10.0 3.1, -13.6 3.6 C -14.6 3.7, -15.3 2.9, -15.0 2.0 C -13.2 -4.8, -8.8 -12.4, -2.2 -19.8 Z" fill="#0b1b2b" />
          </g>
          <path className="ts-sea" d="M -26.6 7.4 C -18.2 4.5, -9.6 5.1, -0.5 8.4 C 8.4 11.6, 17.5 11.8, 26.6 8.3 C 28.2 7.7, 29.2 8.7, 28.4 10.2 A 30.5 30.5 0 0 1 -28.4 10.2 C -29.1 8.7, -28.2 7.9, -26.6 7.4 Z" fill="#0b1b2b" mask={`url(#${maskId})`} />
        </svg>
      </Link>
      <nav
        className="v4-nav"
        ref={navRef}
        onMouseLeave={leave}
        onKeyDown={onKeyDown}
        onBlur={e => {
          if (!navRef.current?.contains(e.relatedTarget as Node | null)) leave();
        }}
        aria-label="主导航"
      >
        <span
          className={`v4-pill${hover !== null ? ' on' : ''}${instant ? ' instant' : ''}`}
          style={pill ? { transform: `translateX(${pill.left}px)`, width: pill.width } : undefined}
          aria-hidden="true"
        />
        <span
          className={`v4-nav-anchor${anchor !== null ? ' on' : ''}${anchorInstant ? ' instant' : ''}`}
          style={anchor !== null ? { transform: `translateX(${anchor}px)` } : undefined}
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
            aria-current={item.to !== '/v4' && (pathname === item.to || pathname.startsWith(`${item.to}/`)) ? 'true' : undefined}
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
          ref={menuRef}
          className={`v4-menu${menu ? ' on' : ''}${instant ? ' instant' : ''}`}
          style={pill ? { transform: `translateX(calc(${pill.left + pill.width / 2}px - 50%))` } : undefined}
          onMouseEnter={() => window.clearTimeout(leaveTimer.current)}
          role="menu"
          aria-hidden={!menu}
        >
          {(menu ?? menuOf(lastMenu.current) ?? []).map(m => (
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
      {account && <div className="v4-header-account">{account}</div>}
    </header>
  );
}
