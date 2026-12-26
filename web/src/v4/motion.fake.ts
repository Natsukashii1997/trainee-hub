// 测试用：jsdom 没有动画。装上假的，动画停在途中，调 finish 才算放完。
import { act } from '@testing-library/react';
import { vi } from 'vitest';

export interface Played { el: Element; frames: Keyframe[]; timing: KeyframeAnimationOptions }

export function fakeMotion() {
  const played: Played[] = [];
  let waiting: (() => void)[] = [];
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') }));
  Object.assign(Element.prototype, {
    getAnimations: () => [],
    animate(this: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
      played.push({ el: this, frames, timing });
      return { id: timing.id, cancel() {}, finished: new Promise<void>(done => { waiting.push(done); }) };
    },
  });
  return { played, finish: () => act(async () => { const all = waiting; waiting = []; all.forEach(done => done()); }) };
}

/** 拆掉假的 */
export function dropMotion() {
  for (const k of ['animate', 'getAnimations']) Reflect.deleteProperty(Element.prototype, k);
}
