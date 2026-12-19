// v4 首页背景点阵的模拟（#112）。画法照原站：方格网（边长 1/0.14 ≈ 7.14px），每格按亮度画一根竖条，
// 亮度分四档，越亮越粗：黄色细线 → 浅绿 → 淡紫 → 页面蓝；同一列上下相邻、同一档的格子连成一根圆头竖条。
// 亮度来自若干团平滑移动的对称高斯光斑（横向条带团、竖向流光柱、斜向波纹三种形态），
// 首尾和生命周期都柔和淡入淡出，避免机械的锯齿斜线和生硬跳出。
// 只按时间推进，不读鼠标位置（常浩 2026-12-18：不要原站跟着鼠标的那圈点阵）。
// 纯计算，不碰 DOM，便于测试；画到 canvas 上由 PixelField.tsx 负责。

/** 格子边长（像素），照原站每像素 0.14 格（u_resolution=0.07 @ DPR 2） */
export const CELL = 1 / 0.14;

/** 四档的颜色、竖条宽度（占格宽的比例）和浓淡。宽度和前三色照原站；最亮一档换成页面的蓝 #0070e0（常浩 2026-12-19 定）。
    alpha 乘上画布的 0.9：前三档仍是原站实测的 0.54，最亮一档单独提浓，不然这个蓝压淡后看不清 */
export const TIERS = [
  { color: '#ebba00', width: 0.0825, alpha: 0.6 },
  { color: '#a7e66b', width: 0.33, alpha: 0.6 },
  { color: '#cd99fd', width: 0.495, alpha: 0.6 },
  { color: '#0070e0', width: 0.66, alpha: 1 },
] as const;
/** 不同档相接处留的缝（占格高的比例）和圆头程度（u_gapCell=0.045, u_capRoundness=0.44） */
export const GAP = 0.045;
export const CAP_ROUNDNESS = 0.44;

export interface Head {
  /** 光斑中心当前所在格子坐标（连续浮点，保证首尾平滑过渡） */
  x: number;
  y: number;
  /** 前进方向（水平、竖直或对角） */
  dx: number;
  dy: number;
  /** 每移动一格需要多少毫秒 */
  stepMs: number;
  /** 启动前延迟（毫秒），同团不同泳道错峰出现 */
  wait: number;
  /** 剩余可走格数 */
  steps: number;
  /** 这条泳道的峰值亮度：内侧泳道 1.05–1.18（达纯蓝），外侧柔和些 */
  strength: number;
  /** 沿运动方向的半宽（格），形成对称的 黄→绿→紫→蓝→紫→绿→黄 包络 */
  halfLen: number;
  /** 已运行时间和总生命周期（毫秒），用正弦包络控制柔和淡入淡出 */
  age: number;
  duration: number;
}

export interface Field {
  cols: number;
  rows: number;
  /** 每格亮度，0 到 ~1.2 */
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

/** 同时在流动的团数（对照原站同时约 6–8 处柔和光斑，总亮格占比约 1.4%–1.7%） */
export const GROUPS = 8;

const DIAG_DIRS: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

/** 生成一团：按原站三种典型形态分配（横向条带 45%、竖向流光柱 30%、斜向波纹 25%） */
export function spawnGroup(f: Field, warmStart = false) {
  const r = f.rand;
  const kind = r();
  let dx: number;
  let dy: number;
  let px: number;
  let py: number;
  let lanes: number;
  let baseHalfLen: number;

  if (kind < 0.48) {
    // 横向条带团：3–5 条水平泳道隔行排开，每条对称渐变，形成原站典型的横向椭圆形云团
    dx = r() < 0.5 ? 1 : -1;
    dy = 0;
    px = 0;
    py = 2;
    lanes = 3 + Math.floor(r() * 3);
    baseHalfLen = 6.2 + r() * 3.4;
  } else if (kind < 0.82) {
    // 竖向流光柱：3–4 条竖直泳道隔列排开，同列同档自动连成长竖条
    dx = 0;
    dy = r() < 0.5 ? 1 : -1;
    px = 2 + (r() < 0.35 ? 1 : 0);
    py = 0;
    lanes = 3 + Math.floor(r() * 2);
    baseHalfLen = 5.0 + r() * 3.2;
  } else {
    // 斜向波纹：3–4 条对角泳道隔三格排开，轻柔疏朗地斜向漂移
    [dx, dy] = DIAG_DIRS[Math.floor(r() * DIAG_DIRS.length)];
    px = 3;
    py = 0;
    lanes = 3 + Math.floor(r() * 2);
    baseHalfLen = 4.4 + r() * 2.4;
  }

  // 在左右两侧分布（让两侧都保持轻盈均衡，避开中间 29%–71% 文字安静区）
  const leftSide = r() < 0.5;
  const fx = leftSide ? 0.03 + r() * 0.21 : 0.76 + r() * 0.21;
  const x0 = Math.floor(fx * f.cols);
  // 允许延伸到顶栏两侧边缘区域，避开最底渐隐边
  const y0 = 3 + Math.floor(r() * Math.max(1, f.rows - 12));
  const stepMs = 150 + r() * 100;
  const duration = 2800 + r() * 1800;
  const mid = (lanes - 1) / 2;
  const initAge = warmStart ? (0.15 + r() * 0.45) * duration : 0;

  for (let i = 0; i < lanes; i++) {
    const edge = mid ? Math.abs(i - mid) / mid : 0;
    // 外侧泳道略短、略柔，整体轮廓呈自然椭圆/水滴形，而非生硬矩形
    const halfLen = Math.max(2.8, baseHalfLen * (1 - edge * (0.24 + r() * 0.16)));
    const phaseShift = (r() - 0.5) * 2.4;
    const laneX = x0 + px * (i - mid) + dx * phaseShift;
    const laneY = y0 + py * (i - mid) + dy * phaseShift;
    const wait = warmStart ? 0 : Math.abs(i - mid) * (60 + r() * 60) + r() * 100;
    const laneDur = duration * (1 - edge * 0.12);
    const age = Math.min(initAge, laneDur * 0.72);
    const totalSteps = Math.max(6, Math.ceil(laneDur / stepMs));
    const moved = age / stepMs;
    f.heads.push({
      x: laneX + dx * moved,
      y: laneY + dy * moved,
      dx,
      dy,
      stepMs,
      wait,
      steps: Math.max(1, totalSteps - Math.floor(moved)),
      strength: 1.32 - edge * (0.36 + r() * 0.18),
      halfLen,
      age,
      duration: laneDur,
    });
  }
}

/** 中间放标题、按钮、搜索框的一竖条（宽度的 29%–71%）不点亮，边缘 6 格内柔缓渐弱，免得压字 */
export function quietFactor(f: Field, x: number): number {
  const lo = f.cols * 0.29;
  const hi = f.cols * 0.71;
  const out = x < lo ? lo - x : x > hi ? x - hi : 0;
  return Math.min(1, out / 6);
}

const groupsAlive = (f: Field) => new Set(f.heads.map(h => `${h.dx},${h.dy},${h.stepMs}`)).size;

/** 推进 dtMs 毫秒：平滑移动各条高斯光斑并重绘亮度场；生命周期结束的补新团 */
export function step(f: Field, dtMs: number) {
  if (f.heads.length === 0) {
    while (groupsAlive(f) < GROUPS) spawnGroup(f, true);
  }

  f.heat.fill(0);
  const { cols, rows, heat } = f;

  for (const h of f.heads) {
    if (h.wait > 0) {
      h.wait = Math.max(0, h.wait - dtMs);
      continue;
    }
    h.age += dtMs;
    const move = dtMs / h.stepMs;
    h.x += h.dx * move;
    h.y += h.dy * move;
    h.steps = Math.max(0, Math.ceil((h.duration - h.age) / h.stepMs));

    const progress = h.age / h.duration;
    if (progress <= 0 || progress >= 1) continue;
    // 平滑的正弦包络：柔和淡入、中间舒展巡航、柔和淡出
    const env = Math.pow(Math.sin(Math.PI * progress), 0.62);
    const peak = h.strength * env;
    if (peak < 0.2) continue;

    // 沿运动方向绘制对称高斯包络（黄→绿→紫→蓝→紫→绿→黄）
    const span = Math.ceil(h.halfLen * 1.45);
    const baseCx = Math.round(h.x);
    const baseCy = Math.round(h.y);
    const dirLenSq = h.dx * h.dx + h.dy * h.dy || 1;

    for (let s = -span; s <= span; s++) {
      const cx = baseCx + h.dx * s;
      const cy = baseCy + h.dy * s;
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
      const q = quietFactor(f, cx);
      if (q <= 0) continue;
      // 投影到泳道连续中心，避免跳格感
      const proj = ((cx - h.x) * h.dx + (cy - h.y) * h.dy) / dirLenSq;
      const u = proj / h.halfLen;
      const v = peak * Math.exp(-1.8 * u * u) * q;
      if (v >= 0.2) {
        const k = cy * cols + cx;
        if (v > heat[k]) heat[k] = v;
      }
    }
  }

  f.heads = f.heads.filter(
    h => h.age < h.duration && h.steps > 0 && h.x > -14 && h.y > -14 && h.x < cols + 14 && h.y < rows + 14,
  );
  while (groupsAlive(f) < GROUPS) spawnGroup(f, false);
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
