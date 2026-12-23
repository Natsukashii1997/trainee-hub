// 前端测试的公共设置，每个测试文件开跑前执行一次（vite.config.ts 的 setupFiles）。
// 等待的时限只在这里定；测试文件里不单独放宽，除非等的是页面自己的定时器（如管理页每 3 秒查一次同步状态）。
// 单独写的 timeout 也是每轮的，共等两倍。
import { configure, getConfig } from '@testing-library/react';

// findBy、waitFor 默认只等 1 秒，电脑忙时第一次渲染就不止 1 秒，会误报（#148）。这里共等 5 秒，分两轮：
// 负载冲到 350 时，推断整个进程还会一下卡住几秒：醒来时限先到期，页面更新还排着队，只等一轮照样误报，再等一轮就等得到。
// 真没有的东西，两轮等完照常报错。
const { asyncWrapper } = getConfig();
configure({
  asyncUtilTimeout: 2500,
  asyncWrapper: wait => asyncWrapper(wait).catch(() => asyncWrapper(wait)),
});
