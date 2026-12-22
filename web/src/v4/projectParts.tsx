// GitHub Tidings 页的公用小件（issue #144）：数字写法、简介出处、头像、走势线。
import { useState } from 'react';
import { fmtDate } from '../lib/time';
import type { Project } from './api';

/** 12345 写成 1.2 万 */
export const count = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1)} 万` : n.toLocaleString('zh-CN'));
/** 新增的星：GitHub 清掉假星时会是负的 */
export const plus = (n: number) => (n < 0 ? count(n) : `+${count(n)}`);

/** 简介是谁写的；AI 写的都要标（AGENTS.md「AI 接入」） */
export const byline = ({ ai, line }: Project) => (ai ? `简介由 ${ai.by} 写于 ${fmtDate(ai.at)}` : line ? '简介是 GitHub 上的原文' : '');

/** 系统设了减少动态效果 */
export const isStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** 没有头像、头像没加载出来时，用来源的第一个字母 */
export function Avatar({ project: p }: { project: Project }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="v4-project-avatar" aria-hidden="true">
      {p.avatar && !broken ? <img src={p.avatar} alt="" loading="lazy" onError={() => setBroken(true)} /> : p.source[0].toUpperCase()}
    </span>
  );
}

/** 每日新增连成的平滑的线，画在 left–right、top–bottom 的框里；那天没有数据就直接连过去，不到两天的不画。x 是第几天在哪 */
export function trendLine(daily: Project['daily'], { left, right, top, bottom }: Record<'left' | 'right' | 'top' | 'bottom', number>) {
  const known = daily.filter(n => n !== null);
  if (known.length < 2) return null;
  const low = Math.min(0, ...known);
  const span = Math.max(1, ...known) - low;
  const x = (day: number) => left + (day / (daily.length - 1)) * (right - left);
  const pts = daily.flatMap((n, day) => (n === null ? [] : [[x(day), bottom - ((n - low) / span) * (bottom - top)]]));
  const at = (px: number, py: number) => `${px.toFixed(1)} ${Math.min(bottom, Math.max(top, py)).toFixed(1)}`;
  const path = pts.slice(1).reduce((line, b, i) => {
    const a = pts[i];
    const before = pts[i - 1] ?? a;
    const after = pts[i + 2] ?? b;
    return `${line}C${at(a[0] + (b[0] - before[0]) / 6, a[1] + (b[1] - before[1]) / 6)} ${at(b[0] - (after[0] - a[0]) / 6, b[1] - (after[1] - a[1]) / 6)} ${at(b[0], b[1])}`;
  }, `M${at(pts[0][0], pts[0][1])}`);
  const [cx, cy] = pts.at(-1)!;
  return { path, x, end: { cx, cy } };
}
