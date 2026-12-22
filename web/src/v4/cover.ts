// 分享页卡片的封面（issue #140）：没截图的按文字长短定字号和底色，有截图的按截图底部的颜色定标题深浅。
import type { ResourceSummary } from './api';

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

/** 底色取自 v4 的主色和点阵四色，样式在 pages.css 的 [data-paint] */
export const PAINTS = ['blue', 'ink', 'sky', 'violet', 'green', 'yellow'] as const;
export type Paint = (typeof PAINTS)[number];
/** 按编号定颜色；和前面三张没截图的撞了就往后挪，免得一片都是同一个颜色。有截图的（null）不占颜色 */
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
    // 透明的地方露出来的是白底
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
  // 竖长图只露出上面一截，横长图只露出左边一截（object-position: left top）
  const width = Math.min(img.naturalWidth, img.naturalHeight / MIN_RATIO);
  const height = Math.min(img.naturalHeight, img.naturalWidth * MAX_RATIO);
  c.drawImage(img, 0, height * 0.7, width, height * 0.3, 0, 0, 16, 8);
  return toneOf(c.getImageData(0, 0, 16, 8).data);
}
