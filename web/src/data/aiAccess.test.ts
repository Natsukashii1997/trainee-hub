// @vitest-environment node
import { test, expect } from 'vitest';
import prd from '../../../docs/PRD.md?raw';
import agents from '../../../AGENTS.md?raw';
import detail from '../../../docs/AI接入.md?raw';
import { AI_DEFAULT_EXECUTOR, AI_EXECUTORS, AI_FEATURES, AI_OPEN_APIS, BOT_SCOPE_ITEMS } from './aiAccess';

// 设置页、PRD 第 15 节、docs/AI接入.md 三处要一致（P-13）：这里查功能名和「不调用 AI」的结论。
// AGENTS.md「AI 接入」一节只留结论和链接（#146）
const section = (text: string, head: string) => {
  const i = text.indexOf(head);
  expect(i, `找不到「${head}」`).toBeGreaterThan(-1);
  const rest = text.slice(i + head.length);
  const next = rest.search(/\n## /);
  return next < 0 ? rest : rest.slice(0, next);
};

test('AGENTS.md「AI 接入」一节留着明细的链接', () => {
  expect(section(agents, '## AI 接入')).toContain('](docs/AI接入.md)');
});

test('功能清单与 PRD 第 15 节、docs/AI接入.md 一致，且阶段标注符合总纲 9、12.3', () => {
  const p = section(prd, '## 15. AI 接入');
  const a = section(detail, '# AI 接入');
  for (const f of AI_FEATURES) {
    expect(p, `PRD 第 15 节缺「${f.name}」`).toContain(f.name);
    expect(a, `docs/AI接入.md 缺「${f.name}」`).toContain(f.name);
  }
  // 总纲第 9 节：第一阶段无 AI 写入；所有 AI 产出功能均标为二期
  for (const f of AI_FEATURES.filter(x => x.aiOutput)) {
    expect(f.phase, `${f.name} 应标为二期`).toBe('二期');
  }
  const faq = AI_FEATURES.find(x => x.id === 'faq')!;
  expect(faq.now).toContain('未上线');
  expect(faq.now).toContain('第二阶段候选');
  expect(p).toMatch(/答疑答案草稿\s*\|\s*第二阶段候选/);
  expect(a).toMatch(/答疑答案草稿\s*\|\s*第二阶段候选/);
});

test('不调用 AI：没有默认执行方，执行方都是未启用，三处都写明', () => {
  expect(AI_DEFAULT_EXECUTOR).toBeNull();
  expect(AI_EXECUTORS.map(e => e.status)).toEqual(['未启用', '未启用']);
  expect(section(prd, '## 15. AI 接入')).toContain('工作台自己不调用任何 AI');
  expect(section(detail, '# AI 接入')).toContain('本应用当前不调用 AI');
});

test('AI 产出必须留痕；接口密钥只给状态，最小版权限清单与 PRD 第 14 节一致', () => {
  for (const f of AI_FEATURES.filter(x => x.aiOutput)) expect(f.trace).toMatch(/执行方.*接入方式.*模型.*时间.*审核人/);
  for (const o of AI_OPEN_APIS) {
    expect(Object.keys(o)).not.toContain('key');
    expect(o.canWrite.some(w => w.includes('答案') && w.includes('留痕'))).toBe(true);
  }
  const p14 = section(prd, '## 14. 带教机器人接口');
  for (const s of BOT_SCOPE_ITEMS) {
    expect(p14, `PRD 第 14 节缺「${s.endpoint}」`).toContain(s.endpoint);
  }
});
