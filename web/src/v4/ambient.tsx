// v4 全站呼应首页基因的动效层（2026-12-26 常浩验收确认「全部保留」）：
// 1) 跨页四色像素光轨（RouteTide）
// 2) 子页外缘微光点阵潮汐（SubAmbient，严格避开 1200px 内容区，减少动态效果或隐藏页签时自动暂停）
// 3) 复制/下载四色像素火花绽放（burstPixels）
// 4) 卡片镜面微光追踪与主按钮微幅磁吸（useMicroCraft）
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { canMove, EASE } from './motion';
import { CELL, TIERS } from './pixelSim';

const SPARK_COLORS = ['#ebba00', '#a7e66b', '#cd99fd', '#0070e0'] as const;

/** 跨页四色像素光轨：每次路由路径切换时沿视口最上方扫过一道首页同源四色流光 */
export function RouteTide() {
  const { pathname } = useLocation();
  const prev = useRef(pathname);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (prev.current === pathname) return;
    prev.current = pathname;
    if (canMove()) setTurn(t => t + 1);
  }, [pathname]);

  return (
    <div className="v4-route-tide" aria-hidden="true">
      {turn > 0 && <div key={turn} className="v4-route-tide-bar" />}
    </div>
  );
}

/** 子页安全外缘微光点阵：延续首页 pixelSim 四色竖条语言，按 1200px 主内容区外侧真实留白带轻柔漂移 */
export function SubAmbient() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !canMove()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let cols = 1;
    let rows = 1;
    let gutterCols = 0;
    let heat = new Float32Array(1);
    interface Drop { x: number; y: number; dx: number; dy: number; stepMs: number; halfLen: number; age: number; dur: number; strength: number }
    let heads: Drop[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || 200;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(1, Math.ceil(w / CELL));
      rows = Math.max(1, Math.ceil(h / CELL));
      // 仅使用 1200px 主轴外侧留白带（1280px 约 40px、1440px 约 120px、1920px 约 360px，最多取 120px）
      const gutterPx = Math.min(120, Math.max(0, (w - 1200) / 2 - CELL));
      gutterCols = Math.floor(gutterPx / CELL);
      heat = new Float32Array(cols * rows);
    };

    const spawn = (warm = false) => {
      if (gutterCols < 2) return;
      const left = Math.random() < 0.5;
      const offset = 1 + Math.floor(Math.random() * Math.max(1, gutterCols - 1));
      const x0 = left ? offset : Math.max(0, cols - 1 - offset);
      const horiz = Math.random() < 0.6;
      const dx = horiz ? (Math.random() < 0.5 ? 1 : -1) : 0;
      const dy = horiz ? 0 : (Math.random() < 0.5 ? 1 : -1);
      const dur = 3400 + Math.random() * 2000;
      const lanes = 2 + Math.floor(Math.random() * 2);
      const y0 = 2 + Math.floor(Math.random() * Math.max(1, rows - 5));
      for (let i = 0; i < lanes; i++) {
        heads.push({
          x: x0 + (dy ? i * 2 : 0),
          y: y0 + (dx ? i * 2 : 0),
          dx,
          dy,
          stepMs: 180 + Math.random() * 90,
          halfLen: 3.6 + Math.random() * 2.6,
          age: warm ? Math.random() * dur * 0.6 : 0,
          dur,
          strength: 1.2 - i * 0.16,
        });
      }
    };

    resize();
    for (let i = 0; i < 3; i++) spawn(true);
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = 0;
    const frame = (t: number) => {
      if (document.hidden) { raf = 0; return; }
      if (t - last >= 40) {
        const dt = Math.min(100, last ? t - last : 40);
        last = t;
        ctx.clearRect(0, 0, w, h);
        if (gutterCols >= 2) {
          heat.fill(0);
          for (const hd of heads) {
            hd.age += dt;
            hd.x += hd.dx * (dt / hd.stepMs);
            hd.y += hd.dy * (dt / hd.stepMs);
            const p = hd.age / hd.dur;
            if (p <= 0 || p >= 1) continue;
            const peak = hd.strength * Math.pow(Math.sin(Math.PI * p), 0.65);
            const span = Math.ceil(hd.halfLen * 1.4);
            for (let s = -span; s <= span; s++) {
              const cx = Math.round(hd.x) + hd.dx * s;
              const cy = Math.round(hd.y) + hd.dy * s;
              if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
              if (cx >= gutterCols && cx < cols - gutterCols) continue;
              const u = s / hd.halfLen;
              const v = peak * Math.exp(-1.8 * u * u);
              if (v > heat[cy * cols + cx]) heat[cy * cols + cx] = v;
            }
          }
          heads = heads.filter(hd => hd.age < hd.dur);
          while (heads.length < 6) spawn(false);

          for (let c = 0; c < cols; c++) {
            if (c >= gutterCols && c < cols - gutterCols) continue;
            for (let r = 0; r < rows; r++) {
              const v = heat[r * cols + c];
              if (v < 0.22) continue;
              const tier = v < 0.42 ? 0 : v < 0.62 ? 1 : v < 0.82 ? 2 : 3;
              const cfg = TIERS[tier];
              const bw = cfg.width * CELL;
              ctx.globalAlpha = cfg.alpha * 0.3;
              ctx.fillStyle = cfg.color;
              ctx.beginPath();
              ctx.roundRect(c * CELL + (CELL - bw) / 2, r * CELL + 0.3, bw, CELL - 0.6, bw * 0.44);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
    };
    const onVis = () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else start();
    };
    document.addEventListener('visibilitychange', onVis);
    start();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={ref} className="v4-sub-ambient" aria-hidden="true" />;
}

/** 复制 / 下载成功瞬间，从按钮边缘迸出 8 颗首页同源四色迷你竖条微粒，520ms 内柔和飘散 */
export function burstPixels(el: HTMLElement | null) {
  if (!el || !canMove() || typeof document === 'undefined') return;
  const rect = el.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < 8; i++) {
    const dot = document.createElement('span');
    dot.className = 'v4-spark';
    dot.setAttribute('aria-hidden', 'true');
    const ang = (Math.PI * 2 * i) / 8 + (i % 2 ? 0.18 : -0.18);
    const dist = 24 + (i % 3) * 10;
    Object.assign(dot.style, {
      left: `${cx}px`,
      top: `${cy}px`,
      width: `${3 + (i % 3)}px`,
      height: `${7 + (i % 3) * 3}px`,
      background: SPARK_COLORS[i % SPARK_COLORS.length],
    });
    document.body.append(dot);
    const drop = () => dot.remove();
    dot.animate([
      { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist - 12}px)) scale(1)`, opacity: 0.95, offset: 0.45 },
      { transform: `translate(calc(-50% + ${Math.cos(ang) * (dist * 1.45)}px), calc(-50% + ${Math.sin(ang) * (dist * 1.35) - 24}px)) scale(0.3)`, opacity: 0 },
    ], { duration: 520, easing: EASE }).finished.then(drop, drop);
  }
}

const SPOTLIGHT_SEL = '.v4-card, .v4-deck-queue-wrap, .v4-board-card, .v4-panels .v4-section';
const MAGNET_SEL = '.v4-btn-primary, .v4-btn-s.primary';

/** 卡片镜面微光追踪（--mx/--my）+ 主按钮 ±3px 克制微磁吸（仅桌面指针，减少动态效果时关闭） */
export function useMicroCraft() {
  useEffect(() => {
    if (!canMove()) return;
    let activeMag: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = e.target instanceof Element ? e.target : null;
      const card = target?.closest<HTMLElement>(SPOTLIGHT_SEL);
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
        card.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
      }
      const mag = target?.closest<HTMLElement>(MAGNET_SEL) ?? null;
      const enabledMag = mag && !mag.hasAttribute('disabled') ? mag : null;
      if (activeMag && activeMag !== enabledMag) {
        activeMag.style.removeProperty('--mag-x');
        activeMag.style.removeProperty('--mag-y');
      }
      activeMag = enabledMag;
      if (enabledMag) {
        const r = enabledMag.getBoundingClientRect();
        const dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2 || 1)) * 3;
        const dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2 || 1)) * 2.5;
        enabledMag.style.setProperty('--mag-x', `${dx.toFixed(1)}px`);
        enabledMag.style.setProperty('--mag-y', `${dy.toFixed(1)}px`);
      }
    };
    const onLeave = () => {
      if (activeMag) {
        activeMag.style.removeProperty('--mag-x');
        activeMag.style.removeProperty('--mag-y');
        activeMag = null;
      }
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      onLeave();
    };
  }, []);
}
