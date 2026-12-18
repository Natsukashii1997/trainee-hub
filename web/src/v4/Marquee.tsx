// v4 首页滚动带（#112）：一排内容匀速向左循环，两端渐隐。内容复制一份接在后面，滚到一半正好接上。
// 现在放占位的名字；以后换成 Prompt 卡片，点了进对应页面（常浩 2026-12-18）。
import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

/** 滚动速度照原站：一组 3938px 走 55 秒，约 71.6px/秒；内容长短变了速度不变 */
export const PX_PER_SECOND = 71.6;

export interface MarqueeItem { label: string; to: string }

/** 占位内容：等最近上新接上真数据后替换 */
export const PLACEHOLDER_ITEMS: MarqueeItem[] = [
  '周报助手', '会议纪要', '竞品速览', '日报润色', '数据透视', 'PRD 起草',
  '面试题库', '英文邮件', '需求拆解', '用户访谈', 'SQL 生成', '汇报提纲',
].map(label => ({ label, to: '/v4/share' }));

function Glyph() {
  // 3×3 的小像素块，呼应背景点阵
  const on = [0, 2, 4, 6, 8];
  return (
    <svg className="v4-marquee-glyph" viewBox="0 0 15 15" width="16" height="16" aria-hidden="true">
      {on.map(i => <rect key={i} x={(i % 3) * 5} y={Math.floor(i / 3) * 5} width="4" height="4" rx="0.5" />)}
    </svg>
  );
}

function Group({ items, hidden }: { items: MarqueeItem[]; hidden?: boolean }) {
  return (
    <div className="v4-marquee-group" aria-hidden={hidden || undefined}>
      {items.map(item => (
        <Link key={item.label} to={item.to} className="v4-marquee-item" tabIndex={hidden ? -1 : undefined}>
          <Glyph />
          {item.label}
        </Link>
      ))}
    </div>
  );
}

export function Marquee({ items = PLACEHOLDER_ITEMS }: { items?: MarqueeItem[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  useLayoutEffect(() => {
    const group = track.current?.firstElementChild as HTMLElement | null;
    const width = group?.getBoundingClientRect().width ?? 0;
    if (width > 0) setSeconds(width / PX_PER_SECOND);
  }, [items]);
  return (
    <div className="v4-marquee">
      <div className="v4-marquee-track" ref={track} style={seconds ? ({ '--v4-marquee-dur': `${seconds}s` } as CSSProperties) : undefined}>
        <Group items={items} />
        <Group items={items} hidden />
      </div>
    </div>
  );
}
