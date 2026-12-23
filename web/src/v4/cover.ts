// 分享页卡片的封面、色板、GitHub 解析与 AI 标签辅助（issue #140）
import type { ResourceSummary, ResourceType } from './api';

/** 封面上放什么字：效果样例优先，没有就放介绍。去掉 Markdown 的标题号、加粗、反引号，留下换行 */
export function coverText(r: Pick<ResourceSummary, 'example' | 'summary'>): string {
  const text = (r.example.trim() ? r.example : r.summary).replace(/^#{1,6}\s+/gm, '').replace(/\*\*|`+/g, '').replace(/\n{3,}/g, '\n\n').trim();
  // 服务端只给开头 200 字，后面还有就说明一下
  return r.example.length >= 200 ? `${text}…` : text;
}

export type CoverSize = 'xl' | 'l' | 'm' | 's';
/** 字越少字号越大；汉字算 1，英文和数字算半个，每换一行按多占半行算 */
export function coverSize(text: string): CoverSize {
  const width = [...text].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.5 : 1), 0) + (text.split('\n').length - 1) * 6;
  if (width <= 16) return 'xl';
  if (width <= 40) return 'l';
  return width <= 90 ? 'm' : 's';
}

export type PromptStyle = 'short' | 'quote' | 'long';
/** Prompt 卡片按正文长短自动拉开高矮节奏（所有 Prompt 统一带“引号） */
export function promptStyleOf(text: string): PromptStyle {
  const clean = text.trim();
  const lines = clean.split('\n').length;
  if (clean.length <= 68 && lines <= 2) return 'short';
  if (clean.length <= 120 && lines <= 3) return 'quote';
  return 'long';
}

/** 底色取自 v4 的主色、深墨色和点阵四色（2 深锚点 + 4 清透粉彩），样式在 pages.css 的 .v4-tile[data-paint] */
export const PAINTS = ['blue', 'ink', 'sky', 'violet', 'green', 'yellow'] as const;
export type Paint = (typeof PAINTS)[number];

export const PAINT_META: { id: Paint; name: string; dot: string }[] = [
  { id: 'yellow', name: '暖阳柔米', dot: '#f8eab9' },
  { id: 'blue', name: '晴空蓝', dot: '#0070e0' },
  { id: 'ink', name: '深海墨蓝', dot: '#0b1b2b' },
  { id: 'sky', name: '冰川雾蓝', dot: '#d8edff' },
  { id: 'violet', name: '云雾丁香', dot: '#eadcff' },
  { id: 'green', name: '嫩芽浅绿', dot: '#def2cd' },
];

/** 按编号定颜色；和前面三张不重复，避免相邻撞色 */
export function paintsOf(ids: (string | null)[]): Paint[] {
  const used: number[] = [];
  return ids.map(id => {
    if (id === null) return PAINTS[0];
    let at = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PAINTS.length;
    while (used.slice(-3).includes(at)) at = (at + 1) % PAINTS.length;
    used.push(at);
    return PAINTS[at];
  });
}

export interface GithubRepo { owner: string; repo: string; display: string; url: string }
/** 从 GitHub 链接解析 owner/repo */
export function parseGithubUrl(raw: string): GithubRepo | null {
  const m = raw.trim().match(/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2].replace(/\.git$/, '');
  const trimmed = raw.trim();
  return { owner, repo, display: `${owner}/${repo}`, url: /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}` };
}

const TAG_KEYWORDS: Record<string, string[]> = {
  '写作与表达': ['周报', '邮件', '写作', '润色', '发言', '文案', '汇报', '挑刺', '纪要', '总结', '表达', '老板'],
  '调研与分析': ['竞品', '调研', '访谈', '分析', '报告', '洞察', '行业', '拆解', '提纲', '用户', '研究'],
  '数据处理': ['数据', 'excel', 'sql', '表格', '透视', '坪效', '同比', '环比', '统计', 'csv', 'pivot', '月报', '清洗'],
  '产品与设计': ['prd', '产品', '设计', '需求', '原型', 'ui', '交互', '体验', '评审', '验收', '海报'],
  '编程与开发': ['代码', '编程', '开发', 'skill', 'github', 'agent', '前端', 'python', 'bug', '重构', 'api', 'review', 'claude'],
  '销售与营销': ['客户', '销售', '拜访', '营销', '转化', '成交', '方案', '增长', '获客', '话术'],
  '办公与自动化': ['会议', '纪要', '自动化', '工作流', '飞书', '日程', '待办', '效率', '文档', '整理', 'weekly'],
  '日常与趣味': ['食谱', '旅游', '电影', '读书', '运动', '日常', '生活', '学习', '英语', '健身', '冰箱'],
};

/** 按标题和内容自动归类匹配的用途标签（仅从当前可用标签中挑选） */
export function guessTags(text: string, available: string[], type: ResourceType): string[] {
  const blob = text.trim().toLowerCase();
  if (blob.length < 2 || available.length === 0) return [];
  const scored = available.map(name => {
    const kw = TAG_KEYWORDS[name] ?? [name.toLowerCase()];
    return { name, score: kw.reduce((s, k) => s + (blob.includes(k) ? 1 : 0), 0) };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  if (scored.length > 0) return scored.slice(0, 2).map(x => x.name);
  const fallback = type === 'skill' ? '办公与自动化' : '写作与表达';
  return available.includes(fallback) ? [fallback] : [available[0]];
}

const TAG_PAINT: Record<string, Paint> = {
  '写作与表达': 'yellow',
  '调研与分析': 'ink',
  '数据处理': 'sky',
  '产品与设计': 'blue',
  '编程与开发': 'green',
  '销售与营销': 'sky',
  '办公与自动化': 'violet',
  '日常与趣味': 'green',
};

export function smartPaintFor(tags: string[], type: ResourceType): Paint {
  return (tags[0] && TAG_PAINT[tags[0]]) || (type === 'skill' ? 'sky' : 'yellow');
}

/** 卡片高 ÷ 宽的范围：最高 4:3 竖幅，再长的裁掉；最矮也要放得下两行标题 */
export const MIN_RATIO = 0.58;
export const MAX_RATIO = 4 / 3;
export const clampRatio = (ratio: number) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));

export interface Tone { dark: boolean; color: string }
/** 从像素（RGBA）算标题那一块的颜色：底色深就再压深、用白字，浅就再提亮、用深色字 */
export function toneOf(data: ArrayLike<number>): Tone {
  const sum = [0, 0, 0];
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] * a + 255 * (1 - a);
  }
  const avg = sum.map(v => v / n);
  const dark = 0.2126 * avg[0] + 0.7152 * avg[1] + 0.0722 * avg[2] < 150;
  const mix = avg.map(v => Math.round(dark ? v * 0.45 : v * 0.3 + 255 * 0.7));
  return { dark, color: mix.join(' ') };
}

/** 读截图露在卡片里的下面三成；画不了（没有 canvas）返回空，用默认的深色 */
export function readTone(img: HTMLImageElement): Tone | null {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!c || !img.naturalWidth) return null;
  const width = Math.min(img.naturalWidth, img.naturalHeight / MIN_RATIO);
  const height = Math.min(img.naturalHeight, img.naturalWidth * MAX_RATIO);
  c.drawImage(img, 0, height * 0.7, width, height * 0.3, 0, 0, 16, 8);
  return toneOf(c.getImageData(0, 0, 16, 8).data);
}
