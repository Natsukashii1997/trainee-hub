// @vitest-environment jsdom
// 公共设置 setup.ts 的测试：整个进程卡住几秒时，findBy、waitFor 不能因此误报；真没有的东西照样要报错
import { cleanup, getConfig, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, expect, test } from 'vitest';

afterEach(cleanup);

// 隔两次异步才显示，和页面「先取身份、再取数据」一样
function Late() {
  const [shown, setShown] = useState(false);
  useEffect(() => { setTimeout(() => setTimeout(() => setShown(true))); }, []);
  return shown ? <p>数据到了</p> : null;
}

// 让整个进程停住，不占 CPU。停住时定时器和页面更新都不走，醒来时限已经过了，更新还排着队
const freeze = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test('进程停得比全部时限加起来还久，醒来后照样等得到页面更新', async () => {
  render(<Late />);
  const found = screen.findByText('数据到了');
  freeze(2 * getConfig().asyncUtilTimeout + 500);
  expect(await found).toBeTruthy();
});

test('真没有的东西照样报错', async () => {
  await expect(screen.findByText('没有这个', {}, { timeout: 20 })).rejects.toThrow('没有这个');
  await expect(waitFor(() => expect(1).toBe(2), { timeout: 20 })).rejects.toThrow('to be 2');
});
