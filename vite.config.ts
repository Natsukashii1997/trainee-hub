import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  // /api 转给后端（server/，默认 127.0.0.1:5325）；changeOrigin 让 Host 变成后端自己的地址，过后端的来源校验
  server: { host: '127.0.0.1', port: 5320, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:5325', changeOrigin: true } } },
  preview: { host: '127.0.0.1', port: 5321, proxy: { '/api': { target: 'http://127.0.0.1:5325', changeOrigin: true } } },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // setup.ts 按「每个测试文件单独一个进程」写（vitest 默认）。要开 isolate: false 先改它，不然同一进程每多跑一个文件，等待的轮数就翻一倍
    setupFiles: ['src/test/setup.ts'],
    // 整条测试、beforeEach 和 afterEach 的时限。默认 5 秒、10 秒，电脑忙时不够，会误拦推送（#148）。页面坏了不靠它们发现：findBy、waitFor 等 5 秒就报错
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // 失败满 10 个就停，一组 describe 失败也算一个：登录这类公共部分坏了，几十条会一起失败，不用每条都等满时限。要看全部失败加 --bail=0
    bail: 10,
  },
});
