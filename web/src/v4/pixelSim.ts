// v4 首页背景点阵的模拟（#112）。画法照原站：方格网（边长 1/0.14 ≈ 7.14px），每格按亮度画一根竖条，
// 亮度分四档，越亮越粗：黄色细线 → 浅绿 → 淡紫 → 纯蓝；同一列上下相邻、同一档的格子连成一根圆头竖条。
// 亮度来自若干团斜向前进的平行线，走过的格子留下渐暗的拖尾。
// 只按时间推进，不读鼠标位置（常浩 2026-12-18：不要原站跟着鼠标的那圈点阵）。
// 纯计算，不碰 DOM，便于测试；画到 canvas 上由 PixelField.tsx 负责。

/** 格子边长（像素），照原站每像素 0.14 格 */
export const CELL = 1 / 0.14;

/** 四档的颜色和竖条宽度（占格宽的比例），照原站着色器参数 */
export const TIERS = [
  { color: '#ebba00', width: 0.0825 },
  { color: '#a7e66b', width: 0.33 },
  { color: '#cd99fd', width: 0.495 },
  { color: '#0000ff', width: 0.66 },
] as const;
/** 不同档相接处留的缝（占格高的比例）和圆头程度 */
export const GAP = 0.045;
export const CAP_ROUNDNESS = 0.44;

export interface Head {
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** 每走一格要多少毫秒 */
  stepMs: number;
  /** 距下一步还剩多少毫秒 */
  wait: number;
  /** 还能走几步 */
  steps: number;
  /** 这条线落下的亮度：中间几条 1.3，两边的低一些 */
  strength: number;
}

export interface Field {
  cols: number;
  rows: number;
  /** 每格亮度，0 到 1.3 */
  heat: Float32Array;
  heads: Head[];
  rand: () => number;
}

/** 可复现的随机数（测试和「减少动态效果」时用固定种子） */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function createField(width: number, height: number, rand: () => number = Math.random): Field {
  const cols = Math.max(1, Math.ceil(width / CELL));
  const rows = Math.max(1, Math.ceil(height / CELL));
  return { cols, rows, heat: new Float32Array(cols * rows), heads: [], rand };
}

const DIRECTIONS: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1]];
/** 同时在流动的团数 */
export const GROUPS = 11;
/** 亮度每毫秒均匀下降多少：最亮的 1.3 约 1.1 秒暗到看不见。
    线刚走过时亮度超过 1，先保持一段蓝色再依次变紫、绿、黄，各档占比接近原站视频（蓝约三成，其余三档各占两成上下） */
const FADE_PER_MS = 1 / 1000;

/** 生成一团：3–5 条平行线、相隔两格，沿同一方向走；从两侧出发 */
export function spawnGroup(f: Field) {
  const r = f.rand;
  const [dx, dy] = DIRECTIONS[Math.floor(r() * DIRECTIONS.length)];
  const side = r();
  const fx = side < 0.5 ? r() * 0.3 : 0.7 + r() * 0.3;
  const x0 = Math.floor(fx * f.cols);
  // 顶栏一带（约前 12 行）不生成，免得压在按钮上
  const y0 = 12 + Math.floor(r() * Math.max(1, f.rows - 18));
  const lanes = 3 + Math.floor(r() * 3);
  const stepMs = 80 + r() * 50;
  const steps = 12 + Math.floor(r() * 18);
  // 平行线沿垂直于前进方向排开；斜向走时沿水平方向排开
  const px = dy === 0 ? 0 : 2;
  const py = dy === 0 ? 2 : 0;
  const mid = (lanes - 1) / 2;
  for (let i = 0; i < lanes; i++) {
    const edge = mid ? Math.abs(i - mid) / mid : 0;
    f.heads.push({
      x: x0 + px * i,
      y: y0 + py * i,
      dx,
      dy,
      stepMs,
      wait: r() * stepMs + Math.abs(i - mid) * stepMs * 0.8,
      steps: steps - Math.floor(r() * 4),
      strength: 1.3 - edge * (0.3 + r() * 0.25),
    });
  }
}

/** 中间放标题、按钮、搜索框的一竖条（宽度的 29%–71%）不点亮，边缘 4 格内渐弱，免得压字 */
export function quietFactor(f: Field, x: number): number {
  const lo = f.cols * 0.29;
  const hi = f.cols * 0.71;
  const out = x < lo ? lo - x : x > hi ? x - hi : 0;
  return Math.min(1, out / 4);
}

const groupsAlive = (f: Field) => new Set(f.heads.map(h => `${h.dx},${h.dy},${h.stepMs}`)).size;

/** 推进 dtMs 毫秒：先整体变暗，再让每条线走格、点亮落脚的格子；走完的线补新的团 */
export function step(f: Field, dtMs: number) {
  const drop = dtMs * FADE_PER_MS;
  for (let i = 0; i < f.heat.length; i++) {
    const h = f.heat[i];
    // 紫色一档过得快些、黄色细线留得久些，比例更接近原站
    const v = h - drop * (h >= 0.6 && h < 0.8 ? 1.3 : h < 0.4 ? 0.75 : 1);
    f.heat[i] = v < 0.05 ? 0 : v;
  }
  for (const h of f.heads) {
    h.wait -= dtMs;
    while (h.wait <= 0 && h.steps > 0) {
      h.wait += h.stepMs;
      h.x += h.dx;
      h.y += h.dy;
      h.steps--;
      if (h.x >= 0 && h.y >= 0 && h.x < f.cols && h.y < f.rows) {
        const k = h.y * f.cols + h.x;
        f.heat[k] = Math.max(f.heat[k], h.strength * quietFactor(f, h.x));
      }
    }
  }
  f.heads = f.heads.filter(h => h.steps > 0 && h.x > -2 && h.y > -2 && h.x < f.cols + 2 && h.y < f.rows + 2);
  while (groupsAlive(f) < GROUPS) spawnGroup(f);
}

/** 亮度 → 档位：-1 不画，0 黄色细线，1 浅绿，2 淡紫，3 纯蓝（照原站 0.2 / 0.4 / 0.6 / 0.8 分界） */
export function tierFor(v: number): number {
  if (v < 0.2) return -1;
  if (v < 0.4) return 0;
  if (v < 0.6) return 1;
  if (v < 0.8) return 2;
  return 3;
}

export interface Bar {
  tier: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 圆头半径 */
  r: number;
}

/** 把整张网格转成要画的竖条：同一列上下相邻、同一档的格子并成一根 */
export function barsOf(f: Field): Bar[] {
  const bars: Bar[] = [];
  const { cols, rows, heat } = f;
  for (let c = 0; c < cols; c++) {
    let r = 0;
    while (r < rows) {
      const t = tierFor(heat[r * cols + c]);
      if (t < 0) {
        r++;
        continue;
      }
      let end = r;
      while (end + 1 < rows && tierFor(heat[(end + 1) * cols + c]) === t) end++;
      const w = TIERS[t].width * CELL;
      // 一根竖条的两端各留半道缝，和原站一样只在档位变化处断开
      const top = r * CELL + (GAP / 2) * CELL;
      const bottom = (end + 1) * CELL - (GAP / 2) * CELL;
      bars.push({ tier: t, x: c * CELL + (CELL - w) / 2, y: top, w, h: bottom - top, r: CAP_ROUNDNESS * (w / 2) });
      r = end + 1;
    }
  }
  return bars;
}

/** 亮着的格子占全部格子的比例（测试用，对照原站约 1–2%） */
export function litShare(f: Field): number {
  let n = 0;
  for (const v of f.heat) if (tierFor(v) >= 0) n++;
  return n / f.heat.length;
}
