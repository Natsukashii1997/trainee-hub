// AI News 的类别、标题重点拆行、来源清洗与纯净摘要提取。
import type { NewsItem } from './api';

export interface Kind {
  label: string;
  paint: string;
  order: number;
}

const KINDS: Record<string, Kind> = {
  'ai-models': { label: '模型', paint: 'blue', order: 1 },
  'ai-products': { label: '产品', paint: 'violet', order: 2 },
  industry: { label: '行业', paint: 'yellow', order: 3 },
  paper: { label: '论文', paint: 'green', order: 4 },
  tip: { label: '技巧', paint: 'sky', order: 5 },
  opinion: { label: '观点', paint: 'sky', order: 6 },
};
const OTHER: Kind = { label: '其他', paint: 'gray', order: 99 };

export const kindOf = (category: string): Kind => (Object.hasOwn(KINDS, category) ? KINDS[category] : OTHER);

export const categoryKey = (category: string): string => (Object.hasOwn(KINDS, category) ? category : 'other');

/** 保护英文型号中的空格（如 Opus 5.6、GPT-6.2）不断行，其余按容器宽度自然换行 */
export const keepModelNbsp = (text: string): string => text.replace(/([A-Za-z]) (?=[A-Z]*\d)/g, '$1\u00a0');

export interface SplitHeadline {
  lead: string;
  sub: string;
  key: 'lead' | 'sub';
}

const INTRO_COLON_RE = /(?:报告|复盘|访谈|指南|评测|回应|警告|预测|解读|观点|点评|回顾|宣布|称|透露|披露|指出)：$/;

/** 速读主卡标题重点拆行：统一字号，根据句式把核心信息设为加粗（冒号前引语轻字、冒号后结论加粗；逗号前主事件加粗、逗号后补充轻字） */
export function splitHeadline(title: string): SplitHeadline {
  const t = keepModelNbsp(title).trim();
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '《' || ch === '“' || ch === '（' || ch === '(') depth++;
    else if (ch === '》' || ch === '”' || ch === '）' || ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '，' || ch === '：')) {
      const lead = t.slice(0, i + 1).trim();
      const sub = t.slice(i + 1).trim();
      if (lead.length >= 6 && sub.length >= 6) {
        const keySecond = ch === '：' && (INTRO_COLON_RE.test(lead) || lead.length <= 14);
        return { lead, sub, key: keySecond ? 'sub' : 'lead' };
      }
    }
  }
  return { lead: t, sub: '', key: 'lead' };
}

/** 清洗来源名中的抓取技术后缀（如“（网页）”、“（RSS）”），保持对外产品观感简洁 */
export function cleanSource(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/（(?:发表成果\s*·\s*)?(?:网页|RSS)）/g, '')
    .replace(/\((?:RSS|Web)\)/gi, '')
    .replace(/：\s*/g, ' · ')
    .trim();
}

/** 提取纯净的新闻事实概括：去掉末尾可能重复拼接的选稿评语（reason） */
export function pureSummary(item: Pick<NewsItem, 'summary' | 'reason'>): string {
  const s = (item.summary ?? '').trim();
  const r = (item.reason ?? '').trim();
  const cleaned = r ? s.replace(r, '').trim() : s;
  return cleaned || s;
}
