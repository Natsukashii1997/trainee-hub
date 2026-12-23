// @vitest-environment jsdom
// 公共设置 setup.ts 的测试：电脑再慢，findBy、waitFor 也不能误报；真没有的东西照样要报错
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, expect, test } from 'vitest';

afterEach(cleanup);

// 让整个进程停住，不占 CPU。停住时定时器和页面更新都不走
const freeze = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// 分 3 步才显示，每走一步整个进程都停 300 毫秒，比一轮还久
function Slow() {
  const [step, setStep] = useState(0);
  useEffect(() => { if (step < 3) setTimeout(() => { freeze(300); setStep(step + 1); }); }, [step]);
  return step === 3 ? <p>数据到了</p> : null;
}

test('进程走走停停，页面一步一步走完也等得到', async () => {
  render(<Slow />);
  expect(await screen.findByText('数据到了', {}, { timeout: 200 })).toBeTruthy();
});

test('真没有的东西照样报错', async () => {
  await expect(screen.findByText('没有这个', {}, { timeout: 20 })).rejects.toThrow('没有这个');
  await expect(waitFor(() => expect(1).toBe(2), { timeout: 20 })).rejects.toThrow('to be 2');
});
