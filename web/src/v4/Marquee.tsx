// v4 首页滚动带（#112）：一排内容匀速向左循环，两端渐隐。内容复制一份接在后面，滚到一半正好接上。
// 放最近上新的资源，点了进详情（常浩 2026-12-18）；没登录、没取到或太少时放占位的名字，点了进分享页。
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLatest, type ResourceSummary } from './api';
import { ResourceIcon, type ResourceIconName } from './resourceIcons';

/** 滚动速度照原站：一组 3938px 走 55 秒，约 71.6px/秒；内容长短变了速度不变 */
export const PX_PER_SECOND = 71.6;

/** again：不够长时重复放的，读屏和键盘跳过 */
export interface MarqueeItem { label: string; to: string; icon: ResourceIconName; again?: boolean }

/** 占位内容 */
export const PLACEHOLDER_ITEMS: MarqueeItem[] = (
  [
    ['周报助手', 'calendar'], ['会议纪要', 'notebook'], ['竞品速览', 'binoculars'], ['日报润色', 'pen'],
    ['数据透视', 'chart'], ['PRD 起草', 'file'], ['面试题库', 'messages'], ['英文邮件', 'mail'],
    ['需求拆解', 'tree'], ['用户访谈', 'mic'], ['SQL 生成', 'database'], ['汇报提纲', 'presentation'],
  ] as const
).map(([label, icon]) => ({ label, icon, to: '/v4/share' }));

/** 图标跟着第一个用途标签走 */
const TAG_ICONS: Record<string, ResourceIconName> = {
  'AI 协作': 'messages', 思考与决策: 'tree', 编程与开发: 'database', 产品与设计: 'file', 调研与分析: 'binoculars', 写作与表达: 'pen', 品牌与营销: 'presentation', 办公与效率: 'calendar', 学习与生活: 'notebook',
};
/** 少于这么多个就不换，免得同一个名字来回滚 */
const FEWEST = 4;
/** 一组固定这么多项，才铺得满一屏；图标也正好这么多个 */
const FULL = 12;

export function itemsOf(resources: Pick<ResourceSummary, 'id' | 'type' | 'title' | 'tags'>[]): MarqueeItem[] {
  if (resources.length < FEWEST) return PLACEHOLDER_ITEMS;
  // 一圈里图标不重复：标签对应的已经用掉，就拿还没用的
  const spare = new Set(PLACEHOLDER_ITEMS.map(i => i.icon));
  const once = resources.slice(0, FULL).map(r => {
    const own = TAG_ICONS[r.tags[0]];
    const icon = own && spare.has(own) ? own : [...spare][0];
    spare.delete(icon);
    return { label: r.title, to: `/v4/share/${r.id}`, icon };
  });
  return Array.from({ length: FULL }, (_, i) => ({ ...once[i % once.length], again: i >= once.length }));
}

function Group({ items, hidden }: { items: MarqueeItem[]; hidden?: boolean }) {
  return (
    <div className="v4-marquee-group" aria-hidden={hidden || undefined}>
      {items.map((item, i) => (
        <Link key={i} to={item.to} className="v4-marquee-item" tabIndex={hidden || item.again ? -1 : undefined} aria-hidden={item.again || undefined}>
          <ResourceIcon name={item.icon} />
          <span className="v4-marquee-name">{item.label}</span>
        </Link>
      ))}
    </div>
  );
}

export function Marquee() {
  const [items, setItems] = useState(PLACEHOLDER_ITEMS);
  useEffect(() => {
    let alive = true;
    // 首页不登录也能看，取不到就留着占位
    fetchLatest().then(rows => { if (alive) setItems(itemsOf(rows)); }, () => {});
    return () => { alive = false; };
  }, []);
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
