// 分享详情「使用示范」预置组件库前端渲染与边界防御测试（issue #202）。
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { DemoSpec } from '../api';
import { DEMO_HEADING, DemoStage, isRenderableDemo } from './DemoStage';

afterEach(cleanup);

describe('DemoStage 6 套预置组件', () => {
  test('compare：展示候选对照与结论建议', () => {
    const spec: DemoSpec = {
      schemaVersion: 1,
      kind: 'compare',
      input: '给 Node 项目挑轻量定时任务库',
      items: [
        { label: 'croner', text: '维护活跃且零依赖，MIT 协议' },
        { label: 'node-cron', text: '上手简单，适合单机定时' },
      ],
      result: '优先参考 croner 的时区与防重入设计。',
    };
    render(<DemoStage spec={spec} />);
    expect(DEMO_HEADING[spec.kind]).toBe('模拟示例');
    expect(screen.getByText('croner')).toBeTruthy();
    expect(screen.getByText('优先参考 croner 的时区与防重入设计。')).toBeTruthy();
  });

  test('before_after：展示固定改前/改后对比，不出现虚构指标槽位', () => {
    const spec: DemoSpec = {
      schemaVersion: 1,
      kind: 'before_after',
      input: '把这段批量匹配逻辑改快',
      items: [
        { label: '', text: '在循环里逐条过滤并反复查询数据库' },
        { label: '', text: '先一次性批量查出建 Map，主循环 O(n) 直查' },
      ],
      result: '消除循环内重复 I/O 与二次遍历。',
    };
    render(<DemoStage spec={spec} />);
    expect(screen.getByText('改前')).toBeTruthy();
    expect(screen.getByText('改后')).toBeTruthy();
    expect(screen.getByText('消除循环内重复 I/O 与二次遍历。')).toBeTruthy();
  });

  test('steps：展示触发场景、编号流程与交付示意，标题为流程示意', () => {
    const spec: DemoSpec = {
      schemaVersion: 1,
      kind: 'steps',
      input: '门店复购掉了 12%，要不要发满减券？',
      items: [
        { label: '先判题型', text: '区分经营诊断与纯查事实' },
        { label: '引导核验', text: '给出 2 个关键数据切口再定动作' },
      ],
      result: '输出拆解误区与 2 个反向核验问题。',
    };
    render(<DemoStage spec={spec} />);
    expect(DEMO_HEADING[spec.kind]).toBe('流程示意');
    expect(screen.getByText('1. 先判题型')).toBeTruthy();
    expect(screen.getByText('2. 引导核验')).toBeTruthy();
    expect(screen.getByText('交付示意')).toBeTruthy();
  });

  test('clarify：停在澄清提问一步并提示等待确认，不抢跑出方案', () => {
    const spec: DemoSpec = {
      schemaVersion: 1,
      kind: 'clarify',
      input: '帮我准备一场新人培训',
      items: [
        { label: '现状', text: '新人目前已经能独立完成什么？' },
        { label: '产出', text: '培训结束时希望交出哪件作品？' },
      ],
      result: '',
    };
    render(<DemoStage spec={spec} />);
    expect(screen.getByText('先确认以下问题再继续')).toBeTruthy();
    expect(screen.getByText('新人目前已经能独立完成什么？')).toBeTruthy();
    expect(screen.getByText('等待你补充偏好后，再给出针对性方案。')).toBeTruthy();
  });

  test('insights：渲染独立视角彩条卡', () => {
    const spec: DemoSpec = {
      schemaVersion: 1,
      kind: 'insights',
      input: '知识库大家收藏多但很少回看',
      items: [
        { label: '场景割裂', text: '收藏在刷信息时，检索在干活现场' },
        { label: '被动触发', text: '把知识挂到高频入口旁留存更高' },
      ],
      result: '',
    };
    const { container } = render(<DemoStage spec={spec} />);
    expect(container.querySelectorAll('.v4-demo-ins-item')).toHaveLength(2);
    expect(screen.getByText('场景割裂')).toBeTruthy();
  });

  test('dialogue：代码片段自动切等宽块，普通文本防 HTML 注入纯文本渲染', () => {
    const codeSpec: DemoSpec = {
      schemaVersion: 1,
      kind: 'dialogue',
      input: '给一条测接口总耗时的命令',
      items: [{ label: '', text: 'curl -s -o /dev/null -w "%{time_total}" https://example.com' }],
      result: '',
    };
    const { container, rerender } = render(<DemoStage spec={codeSpec} />);
    expect(container.querySelector('pre.v4-demo-code')).toBeTruthy();

    const textSpec: DemoSpec = {
      schemaVersion: 1,
      kind: 'dialogue',
      input: '安全测试',
      items: [{ label: '', text: '<img src=x onerror=alert(1)> 纯文本展示' }],
      result: '',
    };
    rerender(<DemoStage spec={textSpec} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)> 纯文本展示')).toBeTruthy();
  });

  test('isRenderableDemo 拦截未知 schemaVersion 或空数据', () => {
    expect(isRenderableDemo(null)).toBe(false);
    expect(isRenderableDemo({ schemaVersion: 2 as 1, kind: 'dialogue', input: 'a', items: [{ label: '', text: 'b' }], result: '' })).toBe(false);
    expect(isRenderableDemo({ schemaVersion: 1, kind: 'dialogue', input: 'a', items: [], result: '' })).toBe(false);
  });
});
