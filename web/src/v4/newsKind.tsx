// AI News 的类别和标题断行（issue #142）。
import { Fragment, type ReactNode } from 'react';

/** 类别的叫法和颜色；颜色在 pages.css 的 [data-paint]，取自主色和点阵四色 */
export interface Kind { label: string; paint: string }
const KINDS: Record<string, Kind> = {
  'ai-models': { label: '模型', paint: 'blue' },
  'ai-products': { label: '产品', paint: 'violet' },
  industry: { label: '行业', paint: 'yellow' },
  paper: { label: '论文', paint: 'green' },
  tip: { label: '技巧', paint: 'sky' },
  opinion: { label: '观点', paint: 'sky' },
};
/** 对方以后可能加新类别，不认识的归到其他 */
const OTHER: Kind = { label: '其他', paint: 'gray' };
export const kindOf = (category: string): Kind => (Object.hasOwn(KINDS, category) ? KINDS[category] : OTHER);

const CJK = /[\u4e00-\u9fff]/;
/** 标题按词断行：词中间不断开，「Opus 5.6」这类型号不拆成两行。浏览器不支持分词就原样显示 */
export function phrases(title: string): ReactNode {
  if (!('Segmenter' in Intl)) return title;
  const parts: string[] = [''];
  let prev = '';
  for (const { segment } of new Intl.Segmenter('zh', { granularity: 'word' }).segment(title.replace(/([A-Za-z]) (?=[A-Z]*\d)/g, '$1\u00a0'))) {
    const canBreak = prev && (CJK.test(segment) || CJK.test(prev)) && !/^[，。：、；！？）》」”%\s]/.test(segment) && !/[（《「“\s]$/.test(prev);
    if (canBreak) parts.push(segment);
    else parts[parts.length - 1] += segment;
    prev = segment;
  }
  return parts.map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>);
}
