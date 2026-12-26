// v4 顶栏：logo、四页导航、右上角的登录或账号（#112、#150）。原站顶上的通告条不要（常浩 2026-12-18）；
// 右上角不放「上传分享」（常浩 2026-12-23）。「分享」没有下拉，点了直接进，上传按钮和 Prompt / Skill 切换都在分享页上；
// 顺序是首页、分享、发现、知识（常浩 2026-12-25，#176）。
// 左上角品牌标识：纯净平面晴空蓝方块伴侣 + A2 四色像素拆分重组（常浩 2026-12-26，#218）。
// 悬停：一块浅灰圆角底色在导航项之间滑动；带下拉的项箭头翻转，下拉面板跟着滑到当前项下面。
import { type KeyboardEvent, type MouseEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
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

const SPLIT_MS = 1120;
const reducedMotion = () => typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
const isPlainClick = (e: MouseEvent) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** 左上角品牌标识：纯净晴空蓝方块 + 对称白胶囊眼 + A2 四色像素拆分重组（#218） */
function BrandLogo({ pathname, navSplit }: { pathname: string; navSplit: boolean }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const hoverRef = useRef(false);
  const [blink, setBlink] = useState(false);
  const [splitKey, setSplitKey] = useState(0);
  const [splitting, setSplitting] = useState(() => pathname === '/v4' && navSplit && !reducedMotion());

  const playSplit = useCallback(() => {
    if (reducedMotion()) return;
    setSplitKey(k => k + 1);
    setSplitting(true);
  }, []);

  // 独立管理拆分复位定时，确保 React StrictMode cleanup 重跑后仍必定按时复位
  useEffect(() => {
    if (!splitting) return;
    const id = window.setTimeout(() => setSplitting(false), SPLIT_MS);
    return () => window.clearTimeout(id);
  }, [splitting, splitKey]);

  useEffect(() => {
    if (reducedMotion()) return;
    let alive = true;
    let raf = 0;
    let pendingPt: { x: number; y: number } | null = null;
    let blinkNext = 0;
    let blinkEnd = 0;
    let idleSplit = 0;

    const resetGaze = () => {
      pendingPt = null;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      const box = boxRef.current;
      if (!box) return;
      box.style.setProperty('--gx', '0px');
      box.style.setProperty('--gy', '0px');
    };

    const clearTimers = () => {
      window.clearTimeout(blinkNext);
      window.clearTimeout(blinkEnd);
      window.clearTimeout(idleSplit);
      blinkNext = 0;
      blinkEnd = 0;
      idleSplit = 0;
    };

    const applyGaze = () => {
      raf = 0;
      const pt = pendingPt;
      const box = boxRef.current;
      if (!alive || !pt || !box || document.hidden) return;
      if (reducedMotion()) {
        resetGaze();
        return;
      }
      const r = box.getBoundingClientRect();
      if (!r.width) return;
      const dx = pt.x - (r.left + r.width / 2);
      const dy = pt.y - (r.top + r.height / 2);
      const dist = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, dist / 250);
      box.style.setProperty('--gx', `${((dx / dist) * 2.3 * mag).toFixed(2)}px`);
      box.style.setProperty('--gy', `${((dy / dist) * 1.8 * mag).toFixed(2)}px`);
    };

    const scope = boxRef.current?.closest('.v4-root') ?? boxRef.current?.closest('header');
    const onMove = (e: Event) => {
      if (document.hidden || reducedMotion()) return;
      const pt = e as PointerEvent;
      pendingPt = { x: pt.clientX, y: pt.clientY };
      if (!raf) raf = window.requestAnimationFrame(applyGaze);
    };

    const scheduleBlink = () => {
      if (!alive || document.hidden || reducedMotion()) return;
      blinkNext = window.setTimeout(() => {
        if (!alive || document.hidden || reducedMotion()) return;
        if (!hoverRef.current) {
          setBlink(true);
          blinkEnd = window.setTimeout(() => {
            if (alive) setBlink(false);
          }, 135);
        }
        scheduleBlink();
      }, 3800 + Math.random() * 3400);
    };

    const scheduleIdleSplit = (first: boolean) => {
      if (!alive || document.hidden || reducedMotion()) return;
      const wait = first ? 9500 + Math.random() * 3500 : 18000 + Math.random() * 10000;
      idleSplit = window.setTimeout(() => {
        if (!alive || document.hidden || reducedMotion()) return;
        if (!hoverRef.current) playSplit();
        scheduleIdleSplit(false);
      }, wait);
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearTimers();
        resetGaze();
        setBlink(false);
      } else if (!reducedMotion()) {
        clearTimers();
        scheduleBlink();
        scheduleIdleSplit(false);
      }
    };

    scope?.addEventListener('pointermove', onMove, { passive: true });
    scope?.addEventListener('pointerleave', resetGaze);
    window.addEventListener('blur', resetGaze);
    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      scheduleBlink();
      scheduleIdleSplit(true);
    }

    return () => {
      alive = false;
      if (raf) window.cancelAnimationFrame(raf);
      clearTimers();
      scope?.removeEventListener('pointermove', onMove);
      scope?.removeEventListener('pointerleave', resetGaze);
      window.removeEventListener('blur', resetGaze);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playSplit]);

  return (
    <Link
      to="/v4"
      state={pathname !== '/v4' ? { logoSplit: true } : undefined}
      className={`v4-logo v4-buddy-logo${splitting ? ' fx-split' : ''}`}
      aria-label={`${SITE_NAME} 首页`}
      onMouseEnter={() => { hoverRef.current = true; }}
      onMouseLeave={() => { hoverRef.current = false; }}
      onClick={e => {
        if (isPlainClick(e)) playSplit();
      }}
    >
      <span key={splitKey} className="v4-split-bars" aria-hidden="true">
        <i className="p0" /><i className="p1" /><i className="p2" /><i className="p3" />
      </span>
      <span ref={boxRef} className={`v4-buddy-box${blink ? ' blink' : ''}`} aria-hidden="true">
        <span className="v4-buddy-eyes">
          <span className="v4-buddy-eye" />
          <span className="v4-buddy-eye" />
        </span>
        <span className="v4-buddy-sparks">
          <i className="s0" /><i className="s1" /><i className="s2" /><i className="s3" />
        </span>
      </span>
    </Link>
  );
}

/** account：右上角放什么——没登录是「登录」，登录后是头像和名字 */
export function TopNav({ account }: { account?: ReactNode } = {}) {
  const { pathname, state } = useLocation();
  const navType = useNavigationType();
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

  // 只在点击跳转（PUSH）时承接：state 会留在浏览历史里，刷新和后退（POP）不重播
  const navSplit = navType === 'PUSH' && Boolean((state as { logoSplit?: boolean } | null)?.logoSplit);
  return (
    <header className="v4-header">
      <BrandLogo pathname={pathname} navSplit={navSplit} />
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
