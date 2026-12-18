// v4 首页背景点阵（#112）：铺满整屏、靠下渐隐，不接收鼠标，也不监听鼠标。
import { useEffect, useRef } from 'react';
import { barsOf, createField, type Field, seeded, step, TIERS } from './pixelSim';

function draw(ctx: CanvasRenderingContext2D, field: Field, width: number, height: number) {
  ctx.clearRect(0, 0, width, height);
  const cx = width * 0.5;
  for (const b of barsOf(field)) {
    // 越靠近主视觉中心越柔淡，靠两侧边缘达到原站实测通透度（约 0.52 在白底混色，由画布 opacity 叠加）
    const dist = Math.abs(b.x + b.w * 0.5 - cx) / cx;
    const edgeSoft = Math.min(1, Math.max(0.45, (dist - 0.36) / 0.42));
    ctx.globalAlpha = edgeSoft;
    ctx.fillStyle = TIERS[b.tier].color;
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

export function PixelField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let field = createField(canvas.clientWidth, canvas.clientHeight, reduce ? seeded(7) : Math.random);
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      field = createField(canvas.clientWidth, canvas.clientHeight, field.rand);
    };

    const frame = (t: number) => {
      // 约 30 帧：点阵本身是一格一格跳的，不需要 60 帧
      if (t - last >= 33) {
        step(field, Math.min(100, last ? t - last : 33));
        draw(ctx, field, canvas.clientWidth, canvas.clientHeight);
        last = t;
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reduce) {
      // 减少动态效果：模拟一段时间后画一帧静止的
      for (let i = 0; i < 90; i++) step(field, 33);
      draw(ctx, field, canvas.clientWidth, canvas.clientHeight);
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={ref} className="v4-pixels" aria-hidden="true" />;
}
