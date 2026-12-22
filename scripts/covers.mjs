// 精选卡片的封面（issue #144）：给项目取一张图，再从图里算出卡片的底色、主色和铺法，由 export-projects.mjs 调用。
// 图用系统自带的 sips 读写，所以取图只能在 Mac 上跑；算颜色的是普通函数，tests/covers.test.mjs 直接拿像素试。
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** 卡片宽 408，图按两倍屏取 */
const WIDTH = 816;
const SRGB = '/System/Library/ColorSync/Profiles/sRGB Profile.icc';
const raw = (repo, path) => `https://raw.githubusercontent.com/${repo}/HEAD/${path}`;

/**
 * 人工挑的：没有自传封面，或自传的不适合当封面（太小、整页论文）的，用它 README 里的图。
 * 其余的先看自传封面，没有就用作者头像。crop 是只取其中一块：左、上、右、下，占整张的比例
 */
const CHOSEN = {
  'stablyai/orca': { url: raw('stablyai/orca', 'docs/assets/readme-hero.jpg') },
  'mattpocock/skills': { url: 'https://res.cloudinary.com/total-typescript/image/upload/v1777382277/skills-repo-dark_2x.png' },
  'affaan-m/ECC': { url: raw('affaan-m/ECC', 'assets/hero.png') },
  'nextlevelbuilder/ui-ux-pro-max-skill': { url: raw('nextlevelbuilder/ui-ux-pro-max-skill', 'screenshots/website.png') },
  'AUTOMATIC1111/stable-diffusion-webui': { url: raw('AUTOMATIC1111/stable-diffusion-webui', 'screenshot.png') },
  'harry0703/MoneyPrinterTurbo': { url: raw('harry0703/MoneyPrinterTurbo', 'docs/webui.jpg') },
  'Graphify-Labs/graphify': { url: raw('Graphify-Labs/graphify', 'docs/graphify-logo.png') },
  'TauricResearch/TradingAgents': { url: raw('TauricResearch/TradingAgents', 'assets/demo.gif'), crop: [0, 0, 0.62, 0.58] },
};

/** 项目自己的图在哪：人工挑的，或作者在 GitHub 设置里传的封面；都没有返回空 */
async function pictureOf(repo, get) {
  if (CHOSEN[repo]) return CHOSEN[repo];
  const page = await (await get(`https://github.com/${repo}`)).text();
  const url = page.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  // 没传过的，GitHub 自动生成一张写着仓库名的图，在另一个域名下
  return url?.startsWith('https://repository-images.githubusercontent.com/') ? { url } : null;
}

/** 一个项目的封面；get 联网取，取不到抛错。没有合适的项目图时用作者头像，avatarUrl() 给出地址 */
export async function coverOf(repo, avatarUrl, get) {
  const dir = await mkdtemp(join(tmpdir(), 'trainee-hub-cover-'));
  try {
    const picture = await pictureOf(repo, get);
    const own = picture && (await open(dir, await bytes(get, picture.url), WIDTH / ((picture.crop?.[2] ?? 1) - (picture.crop?.[0] ?? 0))));
    // 方的、小的多半是图标，铺满卡片会糊
    if (own && own.full >= 700 && own.w / own.h > 1.1) return await close(dir, ...projectLook(crop(own, picture.crop)), 'jpeg');
    const [image, look] = ownerLook(await open(dir, await bytes(get, await avatarUrl()), WIDTH));
    return await close(dir, image, look, look.how === 'logo' ? 'png' : 'jpeg');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const bytes = async (get, url) => Buffer.from(await (await get(url)).arrayBuffer());

/* ---------- 读写图片 ---------- */
const sips = (...args) => promisify(execFile)('sips', args, { timeout: 60_000 });
/** full 是原图的宽；比 width 宽的缩到 width */
async function open(dir, body, width) {
  const [from, to] = [join(dir, 'in'), join(dir, 'in.bmp')];
  await writeFile(from, body);
  const full = Number((await sips('-g', 'pixelWidth', from)).stdout.match(/pixelWidth: (\d+)/)?.[1]);
  if (!full) throw new Error('不是能读的图片');
  await sips('--matchTo', SRGB, ...(full > width ? ['--resampleWidth', String(Math.ceil(width))] : []), '-s', 'format', 'bmp', from, '--out', to);
  return { ...fromBmp(await readFile(to)), full };
}
async function close(dir, image, look, format) {
  const [from, to] = [join(dir, 'out.bmp'), join(dir, 'out')];
  await writeFile(from, toBmp(image));
  await sips('-s', 'format', format, ...(format === 'jpeg' ? ['-s', 'formatOptions', '84'] : []), from, '--out', to);
  return { image: (await readFile(to)).toString('base64'), ...look };
}

/** 图片一律是 { w, h, d }，d 是每个像素 4 个数：红、绿、蓝、不透明度 */
export function fromBmp(b) {
  const start = b.readUInt32LE(10), w = b.readInt32LE(18), tall = b.readInt32LE(22), size = b.readUInt16LE(28) / 8;
  const h = Math.abs(tall), stride = (w * size + 3) & ~3, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const from = start + (tall < 0 ? y : h - 1 - y) * stride + x * size, to = (y * w + x) * 4;
      d[to] = b[from + 2]; d[to + 1] = b[from + 1]; d[to + 2] = b[from]; d[to + 3] = size === 4 ? b[from + 3] : 255;
    }
  }
  return { w, h, d };
}
export function toBmp({ w, h, d }) {
  const stride = (w * 3 + 3) & ~3, b = Buffer.alloc(54 + stride * h);
  b.write('BM');
  b.writeUInt32LE(b.length, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18);
  b.writeInt32LE(h, 22);
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const from = (y * w + x) * 4, to = 54 + (h - 1 - y) * stride + x * 3;
      b[to] = d[from + 2]; b[to + 1] = d[from + 1]; b[to + 2] = d[from];
    }
  }
  return b;
}

/* ---------- 颜色 ---------- */
const linear = v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** 明暗，0 黑 1 白（WCAG 的算法） */
export const lum = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const hex = c => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const chroma = c => (Math.max(...c) - Math.min(...c)) / 255;
const apart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE = [255, 255, 255];
function hsv([r, g, b]) {
  const v = Math.max(r, g, b), c = v - Math.min(r, g, b);
  const h = !c ? 0 : v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [h * 60, v ? c / v : 0, v / 255];
}
function rgb(h, s, v) {
  const [S, V] = [s, v].map(x => Math.min(1, Math.max(0, x)));
  return [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return 255 * (V - V * S * Math.max(0, Math.min(k, 4 - k, 1))); });
}
const middle = list => Float64Array.from(list).sort()[list.length >> 1];
const median = px => [0, 1, 2].map(i => middle(px.map(c => c[i])));
const share = (list, test) => (list.length ? list.filter(test).length / list.length : 0);
const mean = px => [0, 1, 2].map(i => px.reduce((s, c) => s + c[i], 0) / px.length);

/** 褐、土黄、橄榄色，大面积铺开显脏 */
const muddy = c => { const [h, s, v] = hsv(c); return h >= 14 && h <= 82 && s > 0.2 && (v < 0.72 || s < 0.62); };

/** 图里最显眼的一种颜色；几乎没有颜色的，或几种颜色一样抢眼的（many）返回空 */
function accentOf(px, { many = false } = {}) {
  const vivid = px.map(c => [c, hsv(c)]);
  const seen = vivid.filter(([, [, s, v]]) => s > 0.32 && v > 0.22);
  if (seen.length < vivid.length * 0.003) return null;
  const bin = h => Math.floor(h / 15) % 24;
  const sum = Array(24).fill(0);
  for (const [, [h, s, v]] of seen) sum[bin(h)] += s * v;
  if (many) {
    const wide = Array(12).fill(0);
    for (const [, [h]] of seen) wide[Math.floor(h / 30) % 12] += 1;
    if (wide.filter(n => n > vivid.length * 0.08).length >= 3) return null;
  }
  const score = i => sum[i] + (sum[(i + 23) % 24] + sum[(i + 1) % 24]) / 2;
  const top = sum.reduce((best, _, i) => (score(i) > score(best) ? i : best), 0);
  return mean(seen.filter(([, [h]]) => [0, 1, 23].includes((bin(h) - top + 24) % 24)).map(([c]) => c));
}

/** 深色图的底：主色压深，不用死黑 */
function deep(accent) {
  if (!accent) return [24, 34, 46];
  const [h, s] = hsv(accent);
  if (h >= 14 && h <= 82) return rgb(h, 0.26, 0.15);
  let c = rgb(h, Math.min(0.74, Math.max(0.4, s)), 0.3);
  while (lum(c) > 0.024) c = mix(c, [0, 0, 0], 0.04);
  return c;
}

/** 当底的颜色：上面放白字的不能太亮，放深字的不能太暗，对比度都在 4.5 以上 */
function readable(c, dark) {
  while (dark && lum(c) > 0.13) c = mix(c, [0, 0, 0], 0.04);
  while (!dark && lum(c) < 0.3) c = mix(c, WHITE, 0.05);
  return c;
}

/** 从花的图里挑一块当底：占得多、又有颜色的。缩成 160 宽，让小字和底色混在一起，再对半切成 12 堆，每次切最大的一堆 */
function mainColor(image) {
  const k = Math.max(1, Math.floor(image.w / 160)), cells = [];
  for (let y = 0; y + k <= image.h; y += k) for (let x = 0; x + k <= image.w; x += k) cells.push(mean(area(image, x, y, x + k, y + k)));
  const boxes = [cells];
  // 眼睛对绿最敏感、对蓝最迟钝，比差别时按这个折算
  const spread = box => [0.3, 0.59, 0.11].map((weight, i) => { let lo = 255, hi = 0; for (const c of box) { lo = Math.min(lo, c[i]); hi = Math.max(hi, c[i]); } return (hi - lo) * weight; });
  while (boxes.length < 12) {
    const box = boxes.sort((a, b) => b.length - a.length).shift(), wide = spread(box), i = wide.indexOf(Math.max(...wide));
    box.sort((a, b) => a[i] - b[i]);
    boxes.push(box.slice(0, box.length >> 1), box.slice(box.length >> 1));
  }
  const score = c => (0.1 + chroma(c)) * (muddy(c) ? 0.08 : 1);
  return boxes.map(b => [mean(b), b.length]).reduce((best, b) => (Math.sqrt(b[1]) * score(b[0]) > Math.sqrt(best[1]) * score(best[0]) ? b : best))[0];
}

/* ---------- 图 ---------- */
const at = ({ w, d }, x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
/** 一块里的像素；太多时隔着取，大约 max 个 */
function area(image, x0 = 0, y0 = 0, x1 = image.w, y1 = image.h, max = 40_000) {
  const out = [], step = Math.max(1, Math.round(Math.sqrt(((x1 - x0) * (y1 - y0)) / max)));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) out.push(at(image, x, y));
  return out;
}
/** 四条边上的像素，依次是上、下、左、右 */
const edges = (image, b) => [area(image, 0, 0, image.w, b), area(image, 0, image.h - b), area(image, 0, 0, b), area(image, image.w - b, 0)];
/** 裁一块；超出原图的部分是透明的 */
function cut(image, x0, y0, w, h) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [X, Y] = [x + x0, y + y0];
    if (X >= 0 && Y >= 0 && X < image.w && Y < image.h) d.set(at(image, X, Y), (y * w + x) * 4);
  }
  return { w, h, d };
}
const crop = (image, box) => (box ? cut(image, ...[box[0] * image.w, box[1] * image.h, (box[2] - box[0]) * image.w, (box[3] - box[1]) * image.h].map(Math.round)) : image);
/** 垫上底色 back，去掉透明 */
function flatten(image, back) {
  const d = new Uint8ClampedArray(image.d.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = image.d[i + 3] / 255;
    for (let k = 0; k < 3; k++) d[i + k] = image.d[i + k] * a + back[k] * (1 - a);
    d[i + 3] = 255;
  }
  return { ...image, d };
}
/** 每个颜色值换一下：change(值, 第几个颜色) */
function remap(image, change) {
  const table = [0, 1, 2].map(k => Uint8ClampedArray.from({ length: 256 }, (_, v) => change(v, k)));
  return { ...image, d: image.d.map((v, i) => (i % 4 === 3 ? v : table[i % 4][v])) };
}

/**
 * 项目自己的图 → [处理好的图, 样子]。how 是怎么铺：
 * multiply 白底的，叠在浅色上；screen 黑底的，叠在深色上；fade 下边淡进底色；crisp 太花，直接切齐。whole：整张放得下，居中放
 */
export function projectLook(image) {
  let px = area(image);
  let clear = share(px, c => c[3] < 128);
  // 只有四个圆角是透明的：往里裁一点
  if (clear > 0.0002 && clear < 0.02) {
    const m = Math.max(4, Math.floor(Math.min(image.w, image.h) * 0.03));
    image = cut(image, m, m, image.w - 2 * m, image.h - 2 * m);
    [px, clear] = [area(image), 0];
  }
  // 透明底的：裁到内容，四周留一圈
  if (clear >= 0.02) {
    let [x0, y0, x1, y1] = [image.w, image.h, 0, 0];
    for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) if (image.d[(y * image.w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    const m = Math.floor((x1 - x0) * 0.075);
    image = cut(image, x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m);
    px = area(image);
  }
  const solid = px.filter(c => c[3] > 200);
  let accent = accentOf(solid);
  const flatImage = flatten(image, clear < 0.02 || middle(solid.map(lum)) < 0.5 ? WHITE : [0, 0, 0]);
  const { w, h } = flatImage;

  const border = edges(flatImage, Math.max(3, Math.floor(h / 60))).flat();
  const ground = median(border), flat = share(border, c => apart(c, ground) < 18), light = lum(ground);
  // 下边一条从左到右的颜色，拿直线去比：接近的能淡进底色
  const strip = Array.from({ length: 16 }, (_, i) => median(area(flatImage, Math.floor((w * i) / 16), h - Math.max(4, Math.floor(h / 28)), Math.floor((w * (i + 1)) / 16))));
  const t = i => (i / 15) * 2 - 1;
  const slope = [0, 1, 2].map(k => strip.reduce((s, c, i) => s + c[k] * t(i), 0) / strip.reduce((s, _, i) => s + t(i) ** 2, 0));
  const level = mean(strip), line = i => level.map((v, k) => v + slope[k] * t(i));
  const rough = Math.sqrt(strip.reduce((s, c, i) => s + c.reduce((q, v, k) => q + (v - line(i)[k]) ** 2, 0), 0) / (strip.length * 3));

  const look = (how, dark, bg, bg2) => ({ how, dark, bg: hex(bg), bg2: hex(bg2), accent: hex(accent ?? mix(bg2, [102, 102, 102], 0.4)), ratio: Number((w / h).toFixed(3)), whole: flat > 0.8 && w / h > 1.7 && (how === 'multiply' || how === 'screen'), cut: false });
  if (light > 0.72 && flat > 0.8) {
    accent ??= [120, 168, 220];
    if (muddy(accent)) accent = rgb(hsv(accent)[0], 0.5, 1);
    return [remap(flatImage, (v, k) => (v / Math.max(1, ground[k])) * 255), look('multiply', false, WHITE, WHITE)];
  }
  if (light < 0.05 && flat > 0.55) {
    const c = deep(accent);
    return [remap(flatImage, (v, k) => ((v - ground[k]) / Math.max(1, 255 - ground[k])) * 255), look('screen', true, c, c)];
  }
  if (flat > 0.8) {
    const c = readable(ground, light < 0.24);
    return [flatImage, look('fade', light < 0.24, c, c)];
  }
  if (rough < 13 && (light > 0.72 || !muddy(level))) {
    const dark = lum(level) < 0.24;
    return [flatImage, look('fade', dark, readable(line(0), dark), readable(line(15), dark))];
  }
  let c = mainColor(flatImage);
  if (chroma(c) < 0.28 && accent && !muddy(accent)) c = mix([0, 0, 0], deep(accent), 1.35);
  const [hue, s, v] = hsv(c), dark = lum(c) < 0.24;
  if (s > 0.15) c = rgb(hue, 0.62, v);
  while (dark && lum(c) > 0.072) c = mix(c, [0, 0, 0], 0.03);
  c = readable(c, dark);
  const [h2, s2, v2] = hsv(c);
  accent = rgb(h2, s2 * 0.86, v2 * 1.7);
  return [flatImage, look('crisp', dark, c, c)];
}

/** 作者头像 → [图, 样子]。四边一个颜色、或整张只有两种平涂颜色的当标志（logo），别的当照片（photo） */
export function ownerLook(image) {
  const { w, h } = image, b = Math.max(2, Math.floor(w / 40)), px = area(image);
  const clear = share(px, c => c[3] < 20);
  const sides = edges(image, b).map(side => side.filter(c => c[3] > 250));
  const ground = sides.flat().length > 50 ? median(sides.flat()) : WHITE;
  const uneven = Math.max(...sides.map(side => { const far = side.map(c => apart(c, ground)).sort((x, y) => x - y); return far[Math.floor(far.length * 0.88)] ?? 0; }));
  const solid = px.filter(c => c[3] > 200);
  const tally = new Map();
  for (const c of solid) { const k = c.slice(0, 3).map(v => Math.floor(v / 20)).join(); tally.set(k, (tally.get(k) ?? 0) + 1); }
  const two = [...tally.values()].sort((x, y) => y - x).slice(0, 2).reduce((s, n) => s + n, 0) / solid.length;
  const look = more => ({ bg2: more.bg, ratio: 1, whole: false, cut: false, ...more });

  if (clear > 0.16 || uneven < 9 || two > 0.84) {
    const accent = accentOf(solid, { many: true });
    const bg = clear <= 0.16 ? ground : accent ? mix(WHITE, accent, 0.14) : [238, 243, 248];
    const dark = lum(bg) < 0.3;
    // 标志的下边是切平的（半身像），直接放会露出一条硬边
    const bottom = area(image, Math.floor(w * 0.1), h - Math.max(1, Math.round(h / 67)), Math.ceil(w * 0.9));
    const cutOff = clear <= 0.16 && share(bottom, c => c[3] > 128 && apart(c, bg) > 60) > 0.04;
    return [flatten(image, bg), look({ how: 'logo', dark, bg: hex(bg), accent: hex(accent ?? (dark ? [91, 124, 157] : [127, 163, 199])), cut: cutOff })];
  }
  // 照片：上半圈的背景色洗干净一点当底，深浅按看不看得清字来定
  const onWhite = flatten(image, WHITE), u = w / 120;
  const back = [[0, 0, 120, 14], [0, 0, 12, 70], [108, 0, 120, 70]].flatMap(box => area(onWhite, ...box.map(v => Math.floor(v * u)), 2000));
  let [hue, s, v] = hsv(median(back));
  const dark = lum(median(back)) <= 0.3;
  if (s > 0.06) s = Math.min(0.62, s * 1.35 + 0.04);
  let [bg, accent] = dark ? [rgb(hue, s, v), rgb(hue, s * 1.15, v * 0.55)] : [rgb(hue, s * 0.55, v * 1.12), rgb(hue, s * 1.18, v * 0.92)];
  while (dark && lum(bg) > 0.15) bg = mix(bg, [0, 0, 0], 0.05);
  while (!dark && lum(accent) < 0.36) accent = mix(accent, WHITE, 0.06);
  return [onWhite, look({ how: 'photo', dark, bg: hex(bg), accent: hex(accent) })];
}
