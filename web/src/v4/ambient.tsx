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

/**
 * 子页页头清浅流动点阵（#214，按常浩校准）：
 * 保留上一版柔和单格圆角竖条与四色设定，从 1200px 外缘窄缝扩展至整个页头通栏白底区（210px），
 * 提升出现频率（16 路柔和漂移流）与半档清晰度（0.46），在标题/导航/按钮后方自动柔光避让，
 * 并延续首页鼠标经过页头时的极轻像素星尘。减少动态效果或隐藏页签时自动停帧。
 */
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
    let heat = new Float32Array(1);
    interface Drop { x: number; y: number; dx: number; dy: number; stepMs: number; halfLen: number; age: number; dur: number; strength: number }
    interface Dust { x: number; y: number; vx: number; vy: number; tier: number; h: number; born: number; life: number }
    let heads: Drop[] = [];
    const dust: Dust[] = [];
    let lastPtr: { x: number; y: number } | null = null;
    let accum = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || 210;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(1, Math.ceil(w / CELL));
      rows = Math.max(1, Math.ceil(h / CELL));
      heat = new Float32Array(cols * rows);
    };

    const spawn = (warm = false) => {
      // 重点分布在中右开阔天空带与左右外翼，保持页头全幅均匀持续呼吸
      const band = Math.random();
      const fx = band < 0.46 ? 0.36 + Math.random() * 0.40 : band < 0.73 ? 0.02 + Math.random() * 0.14 : 0.84 + Math.random() * 0.14;
      const horiz = Math.random() < 0.68;
      const dx = horiz ? (Math.random() < 0.52 ? 1 : -1) : 0;
      const dy = horiz ? 0 : (Math.random() < 0.5 ? 1 : -1);
      const dur = 3200 + Math.random() * 2000;
      const lanes = 2 + Math.floor(Math.random() * 2);
      const x0 = Math.floor(fx * cols);
      const y0 = 1 + Math.floor(Math.random() * Math.max(1, rows - 3));
      for (let i = 0; i < lanes; i++) {
        heads.push({
          x: x0 + (dy ? i * 2 : 0),
          y: y0 + (dx ? i * 2 : 0),
          dx,
          dy,
          stepMs: 165 + Math.random() * 85,
          halfLen: 4.0 + Math.random() * 2.8,
          age: warm ? Math.random() * dur * 0.65 : 0,
          dur,
          strength: 1.24 - i * 0.16,
        });
      }
    };

    // 文字与控件区柔光避让，保证标题、导航和按钮始终清透易读
    const quietAt = (cx: number, cy: number) => {
      const px = cx * CELL;
      const py = cy * CELL;
      const mainLeft = Math.max(0, (w - 1200) / 2);
      const mainRight = w - mainLeft;
      if (px > mainLeft + 16 && px < mainLeft + 88 && py < 64) return 0.14;
      if (px > mainRight - 140 && px < mainRight - 16 && py < 64) return 0.16;
      if (px > mainLeft + 24 && px < mainLeft + 460 && py > 62) return 0.16;
      if (px > mainRight - 440 && px < mainRight - 16 && py > 62) return 0.22;
      if (px > w * 0.36 && px < w * 0.64 && py < 58) return 0.24;
      return 1;
    };

    resize();
    for (let i = 0; i < 6; i++) spawn(true);
    window.addEventListener('resize', resize);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.clientY > h) { lastPtr = null; return; }
      const x = e.clientX;
      const y = e.clientY;
      if (lastPtr) {
        accum += Math.hypot(x - lastPtr.x, y - lastPtr.y);
        if (accum >= 16) {
          accum = 0;
          const p = Math.random();
          const tier = p < 0.16 ? 0 : p < 0.42 ? 1 : p < 0.72 ? 2 : 3;
          dust.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y + (Math.random() - 0.5) * 14,
            vx: (x - lastPtr.x) * 0.03 + (Math.random() - 0.5) * 0.4,
            vy: (y - lastPtr.y) * 0.03 - 0.32,
            tier,
            h: 6 + Math.random() * 5,
            born: performance.now(),
            life: 820 + Math.random() * 240,
          });
          while (dust.length > 32) dust.shift();
        }
      }
      lastPtr = { x, y };
    };
    const onLeave = () => { lastPtr = null; };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    let raf = 0;
    let last = 0;
    const frame = (t: number) => {
      if (document.hidden) { raf = 0; return; }
      if (t - last >= 40) {
        const dt = Math.min(100, last ? t - last : 40);
        last = t;
        ctx.clearRect(0, 0, w, h);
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
            const u = s / hd.halfLen;
            const v = peak * Math.exp(-1.8 * u * u) * quietAt(cx, cy);
            if (v > heat[cy * cols + cx]) heat[cy * cols + cx] = v;
          }
        }
        heads = heads.filter(hd => hd.age < hd.dur);
        while (heads.length < 16) spawn(false);

        for (let c = 0; c < cols; c++) {
          for (let r = 0; r < rows; r++) {
            const v = heat[r * cols + c];
            if (v < 0.20) continue;
            const tier = v < 0.40 ? 0 : v < 0.60 ? 1 : v < 0.80 ? 2 : 3;
            const cfg = TIERS[tier];
            const bw = cfg.width * CELL;
            ctx.globalAlpha = cfg.alpha * 0.46;
            ctx.fillStyle = cfg.color;
            ctx.beginPath();
            ctx.roundRect(c * CELL + (CELL - bw) / 2, r * CELL + 0.3, bw, CELL - 0.6, bw * 0.44);
            ctx.fill();
          }
        }
        for (let i = dust.length - 1; i >= 0; i--) {
          const pt = dust[i];
          const age = t - pt.born;
          if (age < 0) continue;
          if (age >= pt.life) { dust.splice(i, 1); continue; }
          const u = age / pt.life;
          pt.x += pt.vx;
          pt.y += pt.vy;
          pt.vx *= 0.975;
          pt.vy *= 0.975;
          const cfg = TIERS[pt.tier];
          const dw = Math.max(1.5, cfg.width * CELL * 0.92);
          const dh = pt.h * (1 - u * 0.2);
          const fade = Math.min(1, u * 5.5) * Math.pow(1 - u, 1.35);
          ctx.globalAlpha = 0.38 * fade;
          ctx.fillStyle = cfg.color;
          ctx.beginPath();
          ctx.roundRect(pt.x - dw / 2, pt.y - dh / 2, dw, dh, dw * 0.44);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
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
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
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
