// v4 页面共用的小件（issue #114）：加载与空状态、标签、收藏、取用、资源卡片。
import { type KeyboardEvent as KeyEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { type Help, recordGithub, type ResourceStatus, type ResourceSummary, type ResourceType, setFavorite, STATUS_TEXT, takeResource, TYPE_TEXT } from './api';
import { burstPixels } from './ambient';
import { Bookmark, Loading } from './motion';
import { useAct } from './session';

/** 点开的小面板：点别处或按 Esc 收起。box 挂在按钮和面板外面那一层 */
export function usePopup() {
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
  return { open, setOpen, box };
}

/** 收起前先放完退场动画（样式里的 .leaving、.shut），再真的收；减少动态效果时立刻收。now 变了说明已经收完或又打开了，重新算 */
export const LEAVE_MS = 180;
export function useLeave(done: () => void, now?: unknown) {
  const [leaving, setLeaving] = useState(false);
  const timer = useRef(0);
  useEffect(() => { setLeaving(false); return () => window.clearTimeout(timer.current); }, [now]);
  const leave = () => {
    if (leaving) return;
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return done();
    setLeaving(true);
    timer.current = window.setTimeout(() => {
      // 正常情况下收完就卸载或 now 变了；都没有（途中退回了别的位置）就恢复原样，不留在看不见的样子
      timer.current = window.setTimeout(() => setLeaving(false), LEAVE_MS);
      done();
    }, LEAVE_MS);
  };
  return { leaving, leave };
}

/** 盖在页面上的面板：Tab 只在面板里打转，不走到被盖住的页面上 */
export function keepFocus(e: KeyEvent, panel: HTMLElement) {
  if (e.key !== 'Tab') return;
  // 折起来的内容里的按钮到不了，不算
  const stops = [...panel.querySelectorAll<HTMLElement>('a[href], :is(button, input, textarea, select):not(:disabled), summary, [tabindex="0"]')]
    .filter(el => el.checkVisibility?.() ?? true);
  const at = document.activeElement;
  const to = e.shiftKey ? (at === stops[0] || at === panel ? stops.at(-1) : undefined) : at === stops.at(-1) ? stops[0] : undefined;
  if (to) { e.preventDefault(); to.focus(); }
}

/** 取数的三种样子：加载中、出错可重试（back：再给一个回分享页的出口）、有数据 */
export function Loaded<T>({ load, children, back }: { load: { data: T | null; error: string; reload: () => Promise<void> }; children: (data: T) => ReactNode; back?: boolean }) {
  if (load.error) {
    return (
      <div className="v4-state" role="alert">
        <p>{load.error}</p>
        <div className="v4-row">
          <button type="button" className="v4-btn-s" onClick={() => void load.reload()}>重试</button>
          {back && <Link className="v4-btn-s" to="/v4/share">去分享页</Link>}
        </div>
      </div>
    );
  }
  if (load.data === null) return <p className="v4-state" role="status"><Loading /></p>;
  return <>{children(load.data)}</>;
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="v4-state v4-empty"><p>{children}</p>{action}</div>;
}

/** 列表末尾：还有没显示的就给「加载更多」 */
export function More({ shown, total, busy, onMore }: { shown: number; total: number; busy: boolean; onMore: () => void }) {
  if (shown >= total) return null;
  return <div className="v4-more"><button type="button" className="v4-btn-s" disabled={busy} onClick={onMore}>加载更多（还有 {total - shown} 条）</button></div>;
}

export const helpText = (week: Help['week']) => `本周帮助了 ${week.people} 位朋友${week.noted ? `，其中 ${week.noted} 位留了心得` : ''}`;

export const TypeBadge = ({ type }: { type: ResourceType }) => <span className="v4-badge">{TYPE_TEXT[type]}</span>;
export const StatusBadge = ({ status }: { status: ResourceStatus }) => <span className={`v4-badge ${status}`}>{STATUS_TEXT[status]}</span>;

/** icon：只放图标的圆按钮，给分享页的瀑布流卡片用 */
export function FavoriteButton({ id, title, on, onChange, icon }: { id: string; title: string; on: boolean; onChange: (on: boolean) => void; icon?: boolean }) {
  const { busy, act } = useAct();
  /** 刚点的那一下：图标先变，存好或失败后以真的为准 */
  const [want, setWant] = useState<boolean | null>(null);
  return (
    <button type="button" className={`${icon ? 'v4-round' : 'v4-btn-s'} v4-fav${on ? ' on' : ''}`} title={icon ? (on ? '取消收藏' : '收藏') : undefined} disabled={busy} aria-pressed={on} aria-label={`收藏「${title}」`}
      onClick={() => { setWant(!on); void act(async () => { await setFavorite(id, !on); onChange(!on); }).finally(() => setWant(null)); }}>
      <Bookmark on={want ?? on} size={16} line={1.5} />
      {!icon && (on ? '已收藏' : '收藏')}
    </button>
  );
}

export function TakeButton({ resource, primary, icon }: { resource: ResourceSummary; primary?: boolean; icon?: ReactNode }) {
  const { busy, act } = useAct();
  const verb = resource.type === 'prompt' ? '复制' : '下载';
  if (resource.githubUrl) {
    return (
      <a className={`v4-btn-s${primary ? ' primary' : ''}`} href={resource.githubUrl} target="_blank" rel="noreferrer" aria-label={`前往 GitHub 下载「${resource.title}」`}
        onClick={e => { const el = e.currentTarget; void act(async () => { await recordGithub(resource.id); burstPixels(el); }); }}>去 GitHub 下载</a>
    );
  }
  return (
    <button type="button" className={icon ? 'v4-round' : `v4-btn-s${primary ? ' primary' : ''}`} title={icon ? verb : undefined} disabled={busy} aria-label={`${verb}「${resource.title}」`}
      onClick={e => { const el = e.currentTarget; void act(async () => { const msg = await takeResource(resource); burstPixels(el); return msg; }); }}>
      {icon ?? verb}
    </button>
  );
}

/** 列表卡片：与分享页同源的方点/菱形类型标识 + 左侧引线摘录，去掉嵌套灰框与同色胶囊堆叠 */
export function ResourceCard({ resource: r, onFavorite, showStatus, extra }: {
  resource: ResourceSummary; onFavorite: (on: boolean) => void; showStatus?: boolean; extra?: ReactNode;
}) {
  return (
    <article className="v4-card v4-res-card">
      <div className="v4-card-top">
        <span className={`v4-card-kind${r.type === 'skill' ? ' is-skill' : ''}`}>
          <i aria-hidden="true" />
          {TYPE_TEXT[r.type]}
        </span>
        {r.original && <span className="v4-card-orig">原创</span>}
        {showStatus && <span className="v4-card-top-end"><StatusBadge status={r.status} /></span>}
      </div>
      <h2 className="v4-card-title"><Link to={`/v4/share/${r.id}`}>{r.title}</Link></h2>
      {r.summary && <p className="v4-card-sum">{r.summary}</p>}
      {r.exampleImage && <img className="v4-card-image" src={r.exampleImage} alt={`「${r.title}」的效果样例`} loading="lazy" />}
      {(r.example || r.excerpt) && !r.exampleImage && (
        <div className="v4-card-example">
          <p className="v4-card-label">{r.example ? '效果样例' : '正文'}</p>
          <p className="v4-card-text">{r.example || r.excerpt}</p>
        </div>
      )}
      <p className="v4-card-meta">{[r.authorName, ...r.tags, r.helpCount > 0 && `帮到 ${r.helpCount} 人`].filter(Boolean).join(' · ')}</p>
      <div className="v4-row v4-card-actions">
        <TakeButton resource={r} />
        <FavoriteButton id={r.id} title={r.title} on={r.favorited} onChange={onFavorite} />
        {extra}
      </div>
    </article>
  );
}
