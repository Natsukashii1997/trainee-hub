// v4 首页鼠标移动「像素星尘（偏淡）」模拟（#112，常浩 2026-12-18 选定）。
// 沿用背景点阵的四档柔色与竖条圆角语言；移动时每 15px 稀疏释放 1–2 颗迷你竖条微粒，
// 带轻微惯性向上浮散并在 ~0.9s 内柔和淡出；总上限 42 颗，靠近文字与控件区自动压淡，不遮视线。
// 纯计算，不碰 DOM，便于测试；绘制由 PixelField.tsx 负责。
import { CAP_ROUNDNESS, CELL, TIERS } from './pixelSim';

/** 每移动多少像素触发一次释放 */
export const SPAWN_STEP_PX = 15;
/** 同屏微粒上限，保证画面始终清透不杂乱 */
export const MAX_PARTICLES = 42;
/** 偏淡档透明度倍率（常浩选定「像素星尘 · 偏淡」） */
export const DUST_INTENSITY = 0.72;

export interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tier: number;
  h: number;
  born: number;
  life: number;
  alpha: number;
}

export interface DustField {
  particles: DustParticle[];
  lastX: number | null;
  lastY: number | null;
  accum: number;
  rand: () => number;
}

export interface DustDrawItem {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  /** 第几档颜色；实际色值由 PixelField 按当前配色取 */
  tier: number;
  color: string;
  alpha: number;
}

export function createDustField(rand: () => number = Math.random): DustField {
  return { particles: [], lastX: null, lastY: null, accum: 0, rand };
}

export function resetDustPointer(field: DustField) {
  field.lastX = null;
  field.lastY = null;
}

/** 喂入一次指针位置；quiet 取值 0.34–1（靠近标题/按钮/搜索框时压淡） */
export function pushDustPointer(field: DustField, x: number, y: number, now: number, quiet = 1) {
  const dx = field.lastX === null ? 0 : x - field.lastX;
  const dy = field.lastY === null ? 0 : y - field.lastY;
  const dist = Math.hypot(dx, dy);
  field.lastX = x;
  field.lastY = y;
  if (dist < 2) return;

  const speed = Math.min(2.2, dist / 14);
  field.accum += dist;
  if (field.accum < SPAWN_STEP_PX) return;
  field.accum = 0;

  const r = field.rand;
  const count = speed > 1.25 ? 2 : 1;
  const baseAng = Math.atan2(dy, dx);
  for (let i = 0; i < count; i++) {
    const ang = baseAng + (r() - 0.5) * 1.35;
    const spd = 0.28 + r() * 0.55;
    const p = r();
    // 提高蓝/紫/绿占比，在白底偏淡透明度下仍清晰可见
    const tier = p < 0.14 ? 0 : p < 0.4 ? 1 : p < 0.72 ? 2 : 3;
    field.particles.push({
      x: x + (r() - 0.5) * 16,
      y: y + (r() - 0.5) * 16,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 0.32,
      tier,
      h: 6.5 + r() * 6.5,
      born: now,
      life: 780 + r() * 320,
      alpha: (0.58 + r() * 0.16) * quiet,
    });
  }
  while (field.particles.length > MAX_PARTICLES) field.particles.shift();
}

/** 推进粒子状态并返回本帧要画的圆角竖条微粒；dtMs 按 60Hz 归一化，高刷屏手感一致 */
export function stepDust(field: DustField, now: number, dtMs: number): DustDrawItem[] {
  const frameScale = Math.min(3, Math.max(0.25, dtMs / 16.67));
  const damping = Math.pow(0.975, frameScale);
  const out: DustDrawItem[] = [];

  for (let i = field.particles.length - 1; i >= 0; i--) {
    const p = field.particles[i];
    const age = now - p.born;
    if (age >= p.life) {
      field.particles.splice(i, 1);
      continue;
    }
    const u = Math.max(0, age / p.life);
    const fade = Math.min(1, u * 5.5) * Math.pow(1 - u, 1.35);
    p.x += p.vx * frameScale;
    p.y += p.vy * frameScale;
    p.vx *= damping;
    p.vy *= damping;

    const w = Math.max(1.5, TIERS[p.tier].width * CELL * 0.92 * (1 - u * 0.2));
    const h = p.h * (1 - u * 0.18);
    const alpha = Math.min(0.65, p.alpha * fade * 1.15 * DUST_INTENSITY);
    if (alpha <= 0.005) continue;
    out.push({
      x: p.x - w / 2,
      y: p.y - h / 2,
      w,
      h,
      r: w * CAP_ROUNDNESS,
      tier: p.tier,
      color: TIERS[p.tier].color,
      alpha,
    });
  }
  return out;
}
