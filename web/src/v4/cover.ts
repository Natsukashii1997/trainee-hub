// 分享页卡片的封面、色板、GitHub 地址解析（issue #140、#158）
import { type Paint, PAINTS, type ResourceSummary, type ResourceType } from './api';
import { shortVars } from './variables';

/** 封面上放什么字：效果样例优先，没有就放 Prompt 正文的开头，都没有就放介绍。去掉 Markdown 的标题号、加粗、反引号和变量的类型，留下换行 */
export function coverText(r: Pick<ResourceSummary, 'example' | 'excerpt' | 'summary'>): string {
  const from = r.example.trim() ? r.example : r.excerpt;
  const text = shortVars(from.trim() ? from : r.summary).replace(/^#{1,6}\s+/gm, '').replace(/\*\*|`+/g, '').replace(/\n\s*\n/g, '\n\n').trim();
  // 服务端只给开头 200 字，后面还有就说明一下
  return from.length >= EXCERPT ? `${text}…` : text;
}
/** 服务端给的样例、正文开头最多这么多字 */
export const EXCERPT = 200;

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

/** 底色取自 v4 的主色、深墨色和点阵色系（2 深锚点 + 6 清透粉彩，共 8 色），样式在 pages.css 的 .v4-tile[data-paint] */
export const PAINT_META: { id: Paint; name: string; dot: string }[] = [
  { id: 'yellow', name: '暖阳柔米', dot: '#f8eab9' },
  { id: 'blue', name: '品牌钴蓝', dot: '#0070e0' },
  { id: 'ink', name: '深海墨蓝', dot: '#0b1b2b' },
  { id: 'sky', name: '晴空淡蓝', dot: '#d8edff' },
  { id: 'violet', name: '柔雾薰衣草', dot: '#eadcff' },
  { id: 'green', name: '清露薄荷', dot: '#def2cd' },
  { id: 'peach', name: '朝霞柔杏', dot: '#fbd9c2' },
  { id: 'white', name: '纯净瓷白', dot: '#ffffff' },
];

/** 上传的人选过底色就用选的；没选过的（以前上传的）按编号定，和前面三张不重复，避免相邻撞色 */
export function paintsOf(cards: { id: string; paint: Paint | null }[]): Paint[] {
  const used: number[] = [];
  return cards.map(({ id, paint }) => {
    if (paint) {
      used.push(PAINTS.indexOf(paint));
      return paint;
    }
    let at = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PAINTS.length;
    while (used.slice(-3).includes(at)) at = (at + 1) % PAINTS.length;
    used.push(at);
    return PAINTS[at];
  });
}

export interface GithubRepo { repo: string; display: string; url: string }
/** 站内功能页，不是仓库 */
const NOT_OWNER = new Set(['about', 'apps', 'collections', 'enterprise', 'explore', 'features', 'login', 'marketplace', 'notifications', 'orgs', 'pricing', 'search', 'settings', 'sponsors', 'topics', 'trending', 'users']);
/** 只认 github.com 的仓库地址；和后端 server/src/v4/github.ts 是同一套规则，存下来的以后端整理的为准 */
export function parseGithubUrl(raw: string): GithubRepo | null {
  const s = raw.trim();
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?github\.com$/.test(u.hostname) || u.port || u.username || u.password) return null;
  const [owner = '', name = '', kind, ...rest] = u.pathname.split('/').filter(Boolean);
  const repo = name.replace(/\.git$/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner) || NOT_OWNER.has(owner.toLowerCase()) || !/^[\w.-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) return null;
  const inside = (kind === 'tree' || kind === 'blob') && rest.length ? `/${[kind, ...rest].join('/')}` : '';
  const url = `https://github.com/${owner}/${repo}${inside}`;
  return url.length <= 500 ? { repo, display: `${owner}/${repo}`, url } : null;
}

/** 没手动选底色时，跟着第一个用途标签走 */
const TAG_PAINT: Record<string, Paint> = {
  'AI 协作': 'sky',
  '思考与决策': 'violet',
  '编程与开发': 'green',
  '产品与设计': 'blue',
  '调研与分析': 'ink',
  '写作与表达': 'yellow',
  '品牌与营销': 'sky',
  '办公与效率': 'violet',
  '学习与生活': 'yellow',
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
