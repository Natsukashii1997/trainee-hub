// 前端测试的公共设置，每个测试文件开跑前执行一次（vite.config.ts 的 setupFiles）。等待的时限只在这里定，测试文件里不单独放宽。
import { configure, getConfig } from '@testing-library/react';

// findBy、waitFor 默认只等 1 秒，电脑忙时会误报（#148）。光把时间加长不够：内存不够时进程走走停停，见过 6.7 秒才等到的。
// 所以按轮数等，不看总时间：每轮半秒，最多 10 轮。进程再慢，页面每走一步也只用掉一两轮。
// 真没有的东西，10 轮等完照常报错，大约 5 秒。单独写 timeout 是每轮的时限，总共要乘 10。
const ROUNDS = 10;
const { asyncWrapper } = getConfig();
configure({
  asyncUtilTimeout: 500,
  asyncWrapper: async wait => {
    for (let round = 1; ; round++) {
      try { return await asyncWrapper(wait); } catch (error) { if (round === ROUNDS) throw error; }
    }
  },
});
