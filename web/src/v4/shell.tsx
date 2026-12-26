// v4 各页共用的骨架（issue #173）：页头、浅雾色内容带、分段切换、搜索框、返回。
// 切换页面时顶栏、标题、第一行控件和内容带的位置靠这里保持一致，页面里不要另写一套。
import { type FormEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

/** 页头第一行：左边标题和切换（返回挂在页边），右边操作；sub 是第二行，放筛选、说明和数量。line：下面没有内容带时画一条分隔线 */
export function PageHead({ title, back, beside, actions, sub, line }: {
  title?: ReactNode; back?: ReactNode; beside?: ReactNode; actions?: ReactNode; sub?: ReactNode; line?: boolean;
}) {
  return (
    <div className={`v4-head${line ? ' line' : ''}`}>
      <div className="v4-head-row">
        <div className="v4-head-left">
          {back}
          {title && <h1 className="v4-h1">{title}</h1>}
          {beside}
        </div>
        {actions && <div className="v4-head-right">{actions}</div>}
      </div>
      {sub && <div className="v4-head-sub">{sub}</div>}
    </div>
  );
}

/** 通栏的浅雾色内容带，白卡片放在上面。panels：里面每个 v4-section 各成一张白卡片 */
export const Band = ({ children, panels }: { children: ReactNode; panels?: boolean }) => (
  <div className={`v4-band v4-band-list${panels ? ' v4-panels' : ''}`}>
    <div className="v4-mist-aurora" aria-hidden="true" />
    {children}
  </div>
);

/** 返回上一层：圆按钮挂在标题左边的页边上，不占标题的位置，二级页和一级页的标题才能对齐 */
export const Back = ({ to, children }: { to: string; children: string }) => (
  <Link className="v4-back" to={to} aria-label={children} title={children}>
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 18l-6-6 6-6" />
    </svg>
  </Link>
);

/** 分段切换：白色滑块停在选中的一段下面 */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; disabled?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const names = options.map(([, text]) => text).join('|');
  useLayoutEffect(() => {
    const sync = () => {
      const on = box.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      setThumb(on ? { left: on.offsetLeft, width: on.offsetWidth } : null);
    };
    sync();
    // 字体晚到会改变每段的宽度，跟着重新量
    if (typeof ResizeObserver === 'undefined' || !box.current) return;
    const watch = new ResizeObserver(sync);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [value, names]);
  return (
    <div ref={box} className="v4-seg" role="group" aria-label={label}>
      {thumb && <span className="v4-seg-thumb" style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }} aria-hidden="true" />}
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} disabled={disabled} onClick={() => { if (v !== value) onChange(v); }}>{text}</button>
      ))}
    </div>
  );
}

/** 搜索框：回车搜索，有字时右边能清空。value 是正在搜的词 */
export function SearchBox({ label, placeholder, value, onSearch, wide }: { label: string; placeholder: string; value: string; onSearch: (q: string) => void; wide?: boolean }) {
  const [text, setText] = useState(value);
  const [last, setLast] = useState(value);
  // 后退、清空条件时地址里的词变了，框里跟着变
  if (value !== last) { setLast(value); setText(value); }
  return (
    <form className={`v4-searchbox${wide ? ' wide' : ''}`} role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); onSearch(text.trim()); }}>
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" />
      </svg>
      <input type="search" aria-label={label} placeholder={placeholder} maxLength={100} value={text} onChange={e => setText(e.target.value)} />
      {(text || value) && (
        <button type="button" className="v4-searchbox-clear" aria-label="清空搜索" onClick={() => { setText(''); if (value) onSearch(''); }}>
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </form>
  );
}
