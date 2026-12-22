// GitHub Tidings 页的公用小件（issue #144）：数字写法、简介出处、头像、点阵走势。
import { useState } from 'react';
import { fmtDate } from '../lib/time';
import type { Project } from './api';

/** 12345 写成 1.2 万 */
export const count = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1)} 万` : n.toLocaleString('zh-CN'));
/** 新增的星：GitHub 清掉假星时会是负的 */
export const plus = (n: number) => (n < 0 ? count(n) : `+${count(n)}`);

/** 简介是谁写的；AI 写的都要标（AGENTS.md「AI 接入」） */
export const byline = ({ ai, line }: Project) => (ai ? `简介由 ${ai.by} 写于 ${fmtDate(ai.at)}` : line ? '简介是 GitHub 上的原文' : '');

/** 没有头像、头像没加载出来时，用来源的第一个字母 */
export function Avatar({ project: p, lazy }: { project: Project; lazy?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="v4-project-avatar" aria-hidden="true">
      {p.avatar && !broken ? <img src={p.avatar} alt="" loading={lazy ? 'lazy' : undefined} onError={() => setBroken(true)} /> : p.source[0].toUpperCase()}
    </span>
  );
}

const DAYS = 30;
const ROWS = 7;
/** 近 30 天每日新增：一天一列小方块，最多的那天 7 格；不足 30 天的靠右，那天没有数据就空着 */
export function PixelTrend({ daily }: { daily: Project['daily'] }) {
  const top = Math.max(1, ...daily.map(n => n ?? 0));
  const cells = daily.flatMap((n, i) => {
    const height = n && n > 0 ? Math.max(1, Math.round((n / top) * ROWS)) : 0;
    return Array.from({ length: height }, (_, y) => `M${(DAYS - daily.length + i) * 4} ${(ROWS - 1 - y) * 4}h3v3h-3z`);
  });
  return <svg className="v4-flow-trend" viewBox={`0 0 ${DAYS * 4 - 1} ${ROWS * 4 - 1}`} fill="currentColor" aria-hidden="true"><path d={cells.join('')} /></svg>;
}
