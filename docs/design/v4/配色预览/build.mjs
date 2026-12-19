// 打包配色预览：node docs/design/v4/配色预览/build.mjs <输出目录>。产出 index.html（外壳）和 home.html（真首页，脚本、样式、字体都内联）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, 'dist'));
const res = await build({
  configFile: false, root: path.resolve(here, '../../../..'), logLevel: 'warn', plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, lib: { entry: path.join(here, 'home.tsx'), formats: ['iife'], name: 'PalettePreview' } },
});
const files = [res].flat().flatMap(r => r.output);
const js = files.find(f => f.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = files.filter(f => f.fileName.endsWith('.css')).map(f => f.source).join('\n');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'home.html'), `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>首页</title><style>${css}</style></head>
<body><div id="root"></div><script>${js}</script></body></html>`);
fs.copyFileSync(path.join(here, 'shell.html'), path.join(out, 'index.html'));
console.log(out, fs.statSync(path.join(out, 'home.html')).size);
