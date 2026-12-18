// v4 首页背景点阵（#112）：铺在顶部区域后面，不接收鼠标，也不监听鼠标。
import { useEffect, useRef } from 'react';
import { CELL_H, CELL_W, createField, markFor, seeded, step } from './pixelSim';

export function PixelField({ height }: { height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let field = createField(canvas.clientWidth, height, reduce ? seeded(7) : Math.random);
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      field = createField(canvas.clientWidth, height, field.rand);
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.clientWidth, height);
      const { cols, heat } = field;
      for (let i = 0; i < heat.length; i++) {
        const m = markFor(heat[i]);
        if (!m) continue;
        const x = (i % cols) * CELL_W + (CELL_W - m.w) / 2;
        const y = Math.floor(i / cols) * CELL_H + (CELL_H - m.h) / 2;
        ctx.globalAlpha = m.alpha;
        ctx.fillStyle = m.color;
        ctx.fillRect(x, y, m.w, m.h);
      }
      ctx.globalAlpha = 1;
    };

    const frame = (t: number) => {
      // 约 30 帧：点阵本身是一格一格跳的，不需要 60 帧
      if (t - last >= 33) {
        step(field, Math.min(100, last ? t - last : 33));
        draw();
        last = t;
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reduce) {
      // 减少动态效果：模拟一段时间后画一帧静止的
      for (let i = 0; i < 90; i++) step(field, 33);
      draw();
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [height]);

  return <canvas ref={ref} className="v4-pixels" style={{ height }} aria-hidden="true" />;
}
