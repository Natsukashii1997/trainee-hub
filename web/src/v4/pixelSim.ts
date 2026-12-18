// v4 首页背景点阵的模拟（#112）：网格上的彩色小方块成团斜向流动、拖尾渐隐。
// 只按时间推进，不读鼠标位置（常浩 2026-12-18：不要原站跟着鼠标的那圈点阵）。
// 纯计算，不碰 DOM，便于测试；画到 canvas 上由 PixelField.tsx 负责。

export const CELL_W = 7;
export const CELL_H = 9;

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
  /** 落点概率：小于 1 时拖尾是断续的 */
  density: number;
}

export interface Field {
  cols: number;
  rows: number;
  /** 每格亮度 0–1 */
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
  const cols = Math.max(1, Math.floor(width / CELL_W));
  const rows = Math.max(1, Math.floor(height / CELL_H));
  return { cols, rows, heat: new Float32Array(cols * rows), heads: [], rand };
}

const DIRECTIONS: [number, number][] = [[-1, 1], [1, 1], [0, 1], [1, 0], [-1, 0], [1, -1]];
/** 同时在流动的点阵团数 */
export const GROUPS = 6;

/** 生成一团：2–4 条平行的头，沿同一方向走；多数落在两侧，少数落在中间 */
export function spawnGroup(f: Field) {
  const r = f.rand;
  const [dx, dy] = DIRECTIONS[Math.floor(r() * DIRECTIONS.length)];
  const side = r();
  const fx = side < 0.4 ? r() * 0.3 : side < 0.8 ? 0.7 + r() * 0.3 : 0.3 + r() * 0.4;
  const x0 = Math.floor(fx * f.cols);
  const y0 = 12 + Math.floor(r() * (f.rows - 12) * 0.85);
  const lanes = 2 + Math.floor(r() * 3);
  const stepMs = 70 + r() * 50;
  const steps = 14 + Math.floor(r() * 20);
  // 平行线沿垂直于前进方向排开
  const px = dy === 0 ? 0 : 1;
  const py = dy === 0 ? 1 : 0;
  for (let i = 0; i < lanes; i++) {
    f.heads.push({
      x: x0 + px * i,
      y: y0 + py * i,
      dx,
      dy,
      stepMs,
      wait: r() * stepMs * 2 + i * stepMs * 0.6,
      steps: steps - Math.floor(r() * 4),
      density: 0.55 + r() * 0.4,
    });
  }
}

const groupsAlive = (f: Field) => new Set(f.heads.map(h => `${h.dx},${h.dy},${h.stepMs}`)).size;

/** 推进 dtMs 毫秒：先整体衰减，再让每个头走格、落亮点；死掉的头补新的团 */
export function step(f: Field, dtMs: number) {
  const decay = Math.exp(-dtMs / 520);
  for (let i = 0; i < f.heat.length; i++) {
    const v = f.heat[i] * decay;
    f.heat[i] = v < 0.02 ? 0 : v;
  }
  for (const h of f.heads) {
    h.wait -= dtMs;
    while (h.wait <= 0 && h.steps > 0) {
      h.wait += h.stepMs;
      h.x += h.dx;
      h.y += h.dy;
      h.steps--;
      if (h.x >= 0 && h.y >= 0 && h.x < f.cols && h.y < f.rows && f.rand() < h.density) {
        f.heat[h.y * f.cols + h.x] = 1;
      }
    }
  }
  f.heads = f.heads.filter(h => h.steps > 0 && h.x > -2 && h.y > -2 && h.x < f.cols + 2 && h.y < f.rows + 2);
  while (groupsAlive(f) < GROUPS) spawnGroup(f);
}

export interface Mark {
  color: string;
  /** 在格子里的宽、高（像素）；方块或细竖条 */
  w: number;
  h: number;
  alpha: number;
}

/** 亮度 → 画法：最亮是蓝方块，往后是蓝紫、淡紫方块，再到淡紫、浅绿细竖条 */
export function markFor(v: number): Mark | null {
  if (v >= 0.82) return { color: '#0000ff', w: 5, h: 5, alpha: 1 };
  if (v >= 0.62) return { color: '#5b55ff', w: 5, h: 5, alpha: 0.9 };
  if (v >= 0.44) return { color: '#b4a9ff', w: 5, h: 5, alpha: 0.9 };
  if (v >= 0.28) return { color: '#c4baff', w: 2, h: 8, alpha: 0.85 };
  if (v >= 0.06) return { color: '#bfe08c', w: 1.5, h: 8, alpha: Math.min(1, v * 4) };
  return null;
}
