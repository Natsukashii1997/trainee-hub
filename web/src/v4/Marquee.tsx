// v4 首页滚动带（#112）：一排内容匀速向左循环，两端渐隐。内容复制一份接在后面，滚到一半正好接上。
// 现在放占位的名字；以后换成 Prompt 卡片，点了进对应页面（常浩 2026-12-18）。
import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResourceIcon, type ResourceIconName } from './resourceIcons';

/** 滚动速度照原站：一组 3938px 走 55 秒，约 71.6px/秒；内容长短变了速度不变 */
export const PX_PER_SECOND = 71.6;

export interface MarqueeItem { label: string; to: string; icon: ResourceIconName }

/** 占位内容：等最近上新接上真数据后替换 */
export const PLACEHOLDER_ITEMS: MarqueeItem[] = (
  [
    ['周报助手', 'calendar'], ['会议纪要', 'notebook'], ['竞品速览', 'binoculars'], ['日报润色', 'pen'],
    ['数据透视', 'chart'], ['PRD 起草', 'file'], ['面试题库', 'messages'], ['英文邮件', 'mail'],
    ['需求拆解', 'tree'], ['用户访谈', 'mic'], ['SQL 生成', 'database'], ['汇报提纲', 'presentation'],
  ] as const
).map(([label, icon]) => ({ label, icon, to: '/v4/share' }));

function Group({ items, hidden }: { items: MarqueeItem[]; hidden?: boolean }) {
  return (
    <div className="v4-marquee-group" aria-hidden={hidden || undefined}>
      {items.map(item => (
        <Link key={item.label} to={item.to} className="v4-marquee-item" tabIndex={hidden ? -1 : undefined}>
          <ResourceIcon name={item.icon} />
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
