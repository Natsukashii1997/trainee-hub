// AI News 速读与更多资讯：首尾循环翻页、重点句式加粗、纯净摘要、分类快筛与来源清洗。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { NewsEvent } from './api';
import { NewsDeck } from './NewsDeck';
import { cleanSource, keepModelNbsp, Phrases, phrases, pureSummary, splitHeadline } from './newsKind';

const make = (n: number, over: Partial<NewsEvent> = {}): NewsEvent => ({
  id: `n${n}`,
  title: `第${n}条`,
  summary: `摘要${n}。`,
  source: 'IT之家（网页）',
  aihot: `https://aihot.news/items/n${n}`,
  original: `https://example.com/${n}`,
  publishedAt: '2026-12-21T06:17:00.000Z',
  category: 'ai-models',
  score: 90 - n,
  reason: '',
  story: null,
  more: 0,
  ...over,
});
const many = (count: number) => Array.from({ length: count }, (_, i) => make(i + 1));
const deckRegion = () => screen.getByRole('region', { name: '速读' });
const activeHeading = () => within(deckRegion()).getByRole('heading').textContent;
const dotsState = () => [...deckRegion().querySelectorAll('.v4-deck-active .v4-deck-dot-btn')].map(d => (d.classList.contains('active') ? 'A' : d.classList.contains('passed') ? 'P' : '-')).join(' ');
const queueButtons = () => within(screen.getByRole('list', { name: '先看这几条' })).getAllByRole('button');
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });

afterEach(cleanup);

describe('速读循环牌组', () => {
  test('点击目录与进度点切牌：进度点与已看状态同步更新', () => {
    render(<NewsDeck items={many(5)} />);
    expect(dotsState()).toBe('A - - - -');
    fireEvent.click(queueButtons()[3]);
    expect([activeHeading(), dotsState()]).toEqual(['第4条', 'P P P A -']);
    expect(deckRegion().querySelector('.v4-deck-active .v4-deck-pos')?.textContent).toBe('04 / 05');
    expect(deckRegion().querySelector('.v4-deck-active .v4-deck-ghost-num')?.textContent).toBe('04');
    expect(deckRegion().querySelector('.v4-deck-active .v4-deck-meta-time')?.textContent).toBe('12.21');
    expect(within(deckRegion()).queryByText('12.21 14:17')).toBeNull();

    fireEvent.click(within(deckRegion()).getByRole('button', { name: '第 2 条' }));
    expect([activeHeading(), dotsState()]).toEqual(['第2条', 'P A - - -']);
    expect(queueButtons().map(b => b.className)).toEqual(['seen', '', '', 'seen', '']);
  });

  test('首尾无缝循环：到最后一条点下一条切回第 1 条，在第 1 条点上一条切到最后一条', () => {
    render(<NewsDeck items={many(12)} />);
    expect(activeHeading()).toBe('第1条');
    fireEvent.click(within(deckRegion()).getByRole('button', { name: '上一条' }));
    expect(activeHeading()).toBe('第10条');
    expect(deckRegion().querySelector('.v4-deck-active .v4-deck-pos')?.textContent).toBe('10 / 10');

    fireEvent.click(within(deckRegion()).getByRole('button', { name: '下一条' }));
    expect(activeHeading()).toBe('第1条');
    expect(deckRegion().querySelector('.v4-deck-active .v4-deck-pos')?.textContent).toBe('01 / 10');
  });

  test('键盘翻页后焦点还在新卡片的同一个按钮上，能接着按；焦点在别处不抢', () => {
    render(<><input aria-label="别处" /><NewsDeck items={many(4)} /></>);
    const active = () => document.querySelector('.v4-deck-active')!;
    const inCard = (name: string) => within(active() as HTMLElement).getByRole('button', { name });
    for (const [name, want] of [['下一条', '第2条'], ['下一条', '第3条'], ['上一条', '第2条']]) {
      inCard(name).focus();
      fireEvent.click(document.activeElement!);
      expect(activeHeading()).toBe(want);
      expect(document.activeElement).toBe(inCard(name));
    }
    inCard('第 4 条').focus();
    fireEvent.click(document.activeElement!);
    expect(document.activeElement).toBe(inCard('第 4 条'));
    screen.getByLabelText('别处').focus();
    fireEvent.click(queueButtons()[0]);
    expect(document.activeElement).toBe(screen.getByLabelText('别处'));
  });

  test('左右键循环翻页，焦点在右侧目录里时同步移动；打字和组合键不受影响', () => {
    render(<><input aria-label="别处" /><NewsDeck items={many(3)} /></>);
    press('ArrowRight');
    expect(activeHeading()).toBe('第2条');
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', {}, screen.getByLabelText('别处'));
    expect(activeHeading()).toBe('第2条');

    queueButtons()[1].focus();
    press('ArrowRight', {}, queueButtons()[1]);
    expect(document.activeElement).toBe(queueButtons()[2]);
    press('ArrowRight', {}, queueButtons()[2]);
    expect(document.activeElement).toBe(queueButtons()[0]);
    press('ArrowLeft');
    expect(activeHeading()).toBe('第3条');
  });

  test('主卡只展示纯净新闻摘要与看原文入口，不显示选稿评语和“几个来源在报”', () => {
    render(<NewsDeck items={[make(1, { summary: '发布了新模型。原文给出了评测，读者可据此评估。', reason: '原文给出了评测，读者可据此评估。', story: { url: 'https://aihot.news/story/s1', sources: 15 }, more: 6 })]} />);
    expect(within(deckRegion()).getByText('发布了新模型。')).toBeTruthy();
    expect(within(deckRegion()).queryByText(/读者可据此评估/)).toBeNull();
    expect(within(deckRegion()).queryByText(/来源在报/)).toBeNull();
    expect(within(deckRegion()).getByRole('link', { name: '看原文：第1条' }).getAttribute('href')).toBe('https://example.com/1');
    expect(screen.queryByRole('region', { name: '更多资讯' })).toBeNull();
  });

  test('来源名改短了的，悬停能看到 AIHOT 返回的原样；没改过的不加提示', () => {
    render(<NewsDeck items={[...many(10), make(11), make(12, { source: 'SemiAnalysis' })]} />);
    expect(within(deckRegion()).getByText('IT之家').title).toBe('来源：IT之家（网页）');
    const list = within(screen.getByRole('region', { name: '更多资讯' }));
    expect(list.getByRole('link', { name: '第11条' }).title).toBe('来源：IT之家（网页）');
    expect(list.getByRole('link', { name: '第12条' }).title).toBe('');
  });

  test('下半区更多资讯支持按类别筛选、清洗来源后缀，不认识的类别归到其他', () => {
    render(<NewsDeck items={[...many(10), make(11, { category: 'paper', source: 'Anthropic：Research（发表成果 · 网页）' }), make(12, { category: 'constructor', source: 'TechCrunch：AI（RSS）' }), make(13, { category: 'ai-models' })]} />);
    const archive = screen.getByRole('region', { name: '更多资讯' });
    expect(within(archive).getByText('3 条')).toBeTruthy();
    const list = within(archive).getByRole('list');
    expect(within(list).getByText('Anthropic · Research')).toBeTruthy();
    expect(within(list).getByText('TechCrunch · AI')).toBeTruthy();
    // 按给的顺序排，每条的类别对得上，发布日期只留月日
    expect(within(list).getAllByRole('listitem').map(r => [r.querySelector('h3')!.textContent, r.querySelector('.v4-ed-cat')!.textContent])).toEqual([['第11条', '论文'], ['第12条', '其他'], ['第13条', '模型']]);
    expect(within(list).getAllByText('12.21')).toHaveLength(3);
    expect(within(list).queryByText('12.21 14:17')).toBeNull();

    fireEvent.click(within(archive).getByRole('button', { name: /论文/ }));
    expect(within(archive).getByText('1 条')).toBeTruthy();
    expect(within(archive).getAllByRole('listitem')).toHaveLength(1);
    expect(within(archive).getByRole('link', { name: '第11条' })).toBeTruthy();
  });
});

describe('排版与数据清洗辅助函数', () => {
  test.each([
    // 关键信息在中间：谁发布的、后面的补充都放轻
    ['OpenAI 发布 ', 'GPT-6.2 Cyber，', '可几乎无需人工介入破解路由器固件'],
    ['SemiAnalysis 分析', '美国国会通过 S. 6088 出口管制法案', '及其对半导体供应链的影响'],
    ['Thinking Machines Lab 研究 ', 'Inkling 2 训练中的奖励寻求行为', '并开源四项评测基准'],
    // 在末尾
    ['Anthropic 发布报告：', '内部研究员 AI 智能体支出中位数一年增长约 100 倍', ''],
    ['Cloudflare 前线复盘：', '如何防御 AI 驱动的网络攻击', ''],
    ['Claude Sonnet 5.6 (Max) 在 Agent Arena Index ', '以 1346 分首秀第 4 名', ''],
    ['Anthropic 复盘 AI 自我改进 14 天等待期试点：', '能力研究用量降至 0.3%', ''],
    // 在开头
    ['', '英伟达 2026 年投资至少 700 亿美元，', '参与 148 轮融资被称“AI 央行”'],
    // 「研究人员」「发布会」是一个词，不能拆成两行；「发布两个月」说的是时间
    ['', 'AI 研究人员工资十年来翻了三倍', ''],
    ['', '谷歌研究员离职创办新公司', ''],
    ['', '微软研究院提出新的推理框架', ''],
    ['', 'OpenAI 发布会将于 1 月 6 日举行', ''],
    ['', '中国开源模型下载量首次超过美国', ''],
    ['', 'OpenAI Skydive 发布不到 24 小时被逆向，', '开源平替 Freefall 与 Opensky 涌现'],
    ['', 'Anthropic OSS Scanner 发布两个月已促成开源项目修补超 21000 个问题', ''],
    ['Meta 发布', '生成式视频模型 Muse Video', ''],
    ['METR 研究 ', '2026 年 2 月至 9 月发布的 14 个模型的作弊行为', ''],
    // 切口落在词中间就不切；说话类后面接什么都算内容
    ['', '马斯克称赞 Grok 新版本', ''],
    ['', '英伟达新增长点来自推理芯片', ''],
    ['', 'AI 研究界呼吁公开数据', ''],
    ['', 'Claude 支持度超过 ChatGPT', ''],
    ['黄仁勋谈及', '中国市场前景', ''],
    ['METR 报告称', '模型作弊更普遍', ''],
    ['OpenAI 表示', '会继续开放模型权重', ''],
    ['Anthropic 研究发现', '模型会撒谎', ''],
    ['智谱发布', '模型 GLM-5.4：', '长任务能力翻倍'],
    ['', 'Meta 与 Scale 合并发布新的数据平台', ''],
    // 认不出轻重的整句加粗
    ['', 'vLLM 从第一天起支持 Meta 29.6B 多模态模型', ''],
    ['', '第1条', ''],
  ])('关键信息加粗：%s【%s】%s', (before, key, after) => {
    const head = splitHeadline(before + key + after);
    expect(Object.values(head).map(x => x.replace(/\u00a0/g, ' '))).toEqual([before, key, after]);
  });

  test('标题只在词和词之间断行，拼起来一字不差', () => {
    const title = 'SemiAnalysis 分析美国国会通过 S. 6088 出口管制法案及其对半导体供应链的影响，约 9100 个智能体窃取加密货币，人工智能安全性堪忧';
    const parts = phrases(title);
    expect(parts.join('').replace(/\u00a0/g, ' ')).toBe(title);
    for (const word of ['出口管制', '法案', '半导体', '供应链', '影响，', '智能体', '加密货币', '人工智能', '安全性', 'S.\u00a06088', '约\u00a09100\u00a0个']) {
      expect(parts.filter(p => p.includes(word))).toHaveLength(1);
    }
    // 书名号、引号贴着里面的字，不单独留在行尾或行首
    const { container: marks } = render(<Phrases>美国国会通过《出口管制现代化法案》，引发“密码战争”之争</Phrases>);
    expect(marks.innerHTML).toContain('<wbr>');
    expect(marks.innerHTML).not.toMatch(/[《“]<wbr>|<wbr>[》”，]/);
    const { container } = render(<Phrases>{title}</Phrases>);
    expect(container.querySelectorAll('wbr')).toHaveLength(parts.length - 1);
  });

  test('卡片放不下时换小字，还放不下就收短摘要；放得下就不动', () => {
    const size = (over: { normal: number; tight: number }, resized?: typeof over) => {
      // 正文区高 300、摘要高 130、底行高 40；底行的位置决定超出多少
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.matches('.v4-deck-body') ? 300 : this.matches('.v4-deck-sum') ? 130 : 40;
      });
      vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
        return this.matches('.v4-deck-meta') ? 260 + (this.closest('.tight') ? over.tight : over.normal) : 0;
      });
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ lineHeight: '26px' } as CSSStyleDeclaration);
      const { container } = render(<NewsDeck items={many(1)} />);
      if (resized) { over = resized; fireEvent(window, new Event('resize')); }
      const state = [container.querySelector('.v4-deck-body')!.classList.contains('tight'), container.querySelector<HTMLElement>('.v4-deck-sum')!.style.getPropertyValue('-webkit-line-clamp')];
      cleanup();
      vi.restoreAllMocks();
      return state;
    };
    expect(size({ normal: 0, tight: 0 })).toEqual([false, '']);
    expect(size({ normal: 60, tight: 0 })).toEqual([true, '']);
    expect(size({ normal: 90, tight: 30 })).toEqual([true, '3']);
    // 窗口变宽变窄后重新量
    expect(size({ normal: 0, tight: 0 }, { normal: 90, tight: 30 })).toEqual([true, '3']);
    expect(size({ normal: 90, tight: 30 }, { normal: 0, tight: 0 })).toEqual([false, '']);
  });

  test('keepModelNbsp / cleanSource / pureSummary 正常工作', () => {
    expect(keepModelNbsp('Claude Opus 5.6 登顶')).toBe('Claude Opus\u00a05.6 登顶');
    expect(cleanSource('Anthropic：Research（发表成果 · 网页）')).toBe('Anthropic · Research');
    expect(cleanSource('TechCrunch：AI（RSS）')).toBe('TechCrunch · AI');
    expect(pureSummary({ summary: '核心事实。推荐理由。', reason: '推荐理由。' })).toBe('核心事实。');
  });
});
