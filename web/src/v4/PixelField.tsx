// v4 首页背景点阵 + 鼠标移动「像素星尘（偏淡）」特效（#112）。
// 底层 canvas 绘自带点阵（纯时间推进）；上层 canvas 绘克制的鼠标像素星尘（仅监听舞台 pointermove，尊重减少动态效果）。
import { useEffect, useRef } from 'react';
import { createDustField, type DustDrawItem, pushDustPointer, resetDustPointer, stepDust } from './cursorDust';
import { barsOf, createField, type Field, seeded, step, TIERS } from './pixelSim';

/** 四档颜色跟着当前配色走（v4.css 的 --v4-tier-0..3）；读不到时用 pixelSim 的默认值 */
function tierColors(el: Element): string[] {
  const style = getComputedStyle(el);
  return TIERS.map((t, i) => style.getPropertyValue(`--v4-tier-${i}`).trim() || t.color);
}

function drawGrid(ctx: CanvasRenderingContext2D, field: Field, colors: string[], width: number, height: number) {
  ctx.clearRect(0, 0, width, height);
  const cx = width * 0.5;
  for (const b of barsOf(field)) {
    // 越靠近主视觉中心越柔淡，靠两侧边缘达到原站实测通透度（约 0.52 在白底混色，由画布 opacity 叠加）
    const dist = Math.abs(b.x + b.w * 0.5 - cx) / cx;
    const edgeSoft = Math.min(1, Math.max(0.45, (dist - 0.36) / 0.42));
    ctx.globalAlpha = edgeSoft * TIERS[b.tier].alpha;
    ctx.fillStyle = colors[b.tier];
    if (b.r < 0.3) {
      ctx.fillRect(b.x, b.y, b.w, b.h);
    } else {
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, b.r);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawDust(ctx: CanvasRenderingContext2D, items: DustDrawItem[], colors: string[], width: number, height: number) {
  ctx.clearRect(0, 0, width, height);
  for (const p of items) {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = colors[p.tier];
    if (p.r < 0.3) {
      ctx.fillRect(p.x, p.y, p.w, p.h);
    } else {
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, p.r);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** 计算指针相对标题/按钮/搜索框区域的避让系数：靠近内容压淡至 0.34，空白处为 1 */
function contentQuietFor(stage: HTMLElement, px: number, py: number): number {
  const sRect = stage.getBoundingClientRect();
  const targets = stage.querySelectorAll('.v4-hero, .v4-search');
  if (!targets.length) return 1;
  let minD = Infinity;
  for (const el of targets) {
    const r = el.getBoundingClientRect();
    const pad = el.classList.contains('v4-hero') ? 18 : 14;
    const lx = r.left - sRect.left - pad;
    const rx = r.right - sRect.left + pad;
    const ty = r.top - sRect.top - pad;
    const by = r.bottom - sRect.top + pad;
    const dx = Math.max(lx - px, 0, px - rx);
    const dy = Math.max(ty - py, 0, py - by);
    const d = Math.hypot(dx, dy);
    if (d < minD) minD = d;
  }
  return 0.34 + 0.66 * Math.min(1, minD / 64);
}

export function PixelField() {
  const bgRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const bgCanvas = bgRef.current;
    const dustCanvas = dustRef.current;
    const bgCtx = bgCanvas?.getContext('2d');
    const dustCtx = dustCanvas?.getContext('2d');
    if (!bgCanvas || !bgCtx) return;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let field = createField(bgCanvas.clientWidth, bgCanvas.clientHeight, reduce ? seeded(7) : Math.random);
    const dust = createDustField(Math.random);
    const colors = tierColors(bgCanvas);
    let raf = 0;
    let lastGrid = 0;
    let lastDust = 0;
    let dustDirty = false;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = bgCanvas.clientWidth;
      const h = bgCanvas.clientHeight;
      bgCanvas.width = Math.round(w * dpr);
      bgCanvas.height = Math.round(h * dpr);
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (dustCanvas && dustCtx) {
        dustCanvas.width = Math.round(w * dpr);
        dustCanvas.height = Math.round(h * dpr);
        dustCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      field = createField(w, h, field.rand);
    };

    const stage = bgCanvas.parentElement;
    const onMove = (e: PointerEvent) => {
      if (!stage) return;
      const r = stage.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      pushDustPointer(dust, x, y, performance.now(), contentQuietFor(stage, x, y));
    };
    const onLeave = () => resetDustPointer(dust);

    const frame = (t: number) => {
      // 背景点阵约 30 帧：格子本身平滑演化，不必占用 60 帧
      if (t - lastGrid >= 33) {
        step(field, Math.min(100, lastGrid ? t - lastGrid : 33));
        drawGrid(bgCtx, field, colors, bgCanvas.clientWidth, bgCanvas.clientHeight);
        lastGrid = t;
      }
      // 鼠标像素星尘逐帧平滑漂移；无粒子时跳过重绘
      if (dustCanvas && dustCtx && (dust.particles.length > 0 || dustDirty)) {
        const items = stepDust(dust, performance.now(), lastDust ? t - lastDust : 16.67);
        drawDust(dustCtx, items, colors, dustCanvas.clientWidth, dustCanvas.clientHeight);
        dustDirty = items.length > 0;
      }
      lastDust = t;
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reduce) {
      // 减少动态效果：模拟一段时间后画一帧静止背景，不挂鼠标粒子监听
      for (let i = 0; i < 90; i++) step(field, 33);
      drawGrid(bgCtx, field, colors, bgCanvas.clientWidth, bgCanvas.clientHeight);
    } else {
      if (stage && dustCtx) {
        stage.addEventListener('pointermove', onMove);
        stage.addEventListener('pointerleave', onLeave);
      }
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      if (stage && !reduce) {
        stage.removeEventListener('pointermove', onMove);
        stage.removeEventListener('pointerleave', onLeave);
      }
    };
  }, []);

  return (
    <>
      <canvas ref={bgRef} className="v4-pixels" aria-hidden="true" />
      <canvas ref={dustRef} className="v4-dust" aria-hidden="true" />
    </>
  );
}
