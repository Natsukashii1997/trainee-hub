// 上传页的用途标签自动归类，Prompt 还一起给标题、介绍、要填的空（PRD v4.0 第 4.2、11 节，issue #158、#176）：内容停下来就排一个 AI 任务，由 Mac 上的 AI 助手做。
// 内容又改了，迟到的旧结果丢掉；做不了就说原因，让人自己选，不拿关键词冒充。
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AiTrace, fetchAiTask, messageOf, startAi, V4Error } from './api';
import type { Idea } from './variables';

/** 停笔这么久才去问 */
const PAUSE_MS = 1200;
const POLL_MS = 1000;
/** 这么久没结果就不等了，让人自己选 */
const GIVE_UP_MS = 60_000;

export interface AutoTags { taskId: string; tags: string[]; idea: Idea; trace: AiTrace }
type State = { phase: 'idle' | 'scanning' | 'done' | 'failed'; problem: string; result: AutoTags | null };
const IDLE: State = { phase: 'idle', problem: '', result: null };

/**
 * signature：要归类的内容的特征，变了就重新归；空字符串是还没有内容。off：人自己选过了，不再自动归。
 * onIdea：归好了、或内容清空了（null）时告诉表单
 */
export function useAutoTags({ signature, off, input, onIdea }: {
  signature: string; off: boolean; input: () => Promise<Record<string, unknown>>; onIdea: (idea: Idea | null, taskId: string) => void;
}) {
  const [state, setState] = useState<State>(IDLE);
  const [attempt, setAttempt] = useState(0);
  /** 归过的内容改回来时直接用，不重复问 */
  const known = useRef(new Map<string, AutoTags>());
  const latest = useRef({ input, onIdea });
  latest.current = { input, onIdea };

  useEffect(() => {
    if (off) return;
    if (!signature) {
      setState(IDLE);
      latest.current.onIdea(null, '');
      return;
    }
    let alive = true;
    let timer = 0;
    const finish = (result: AutoTags) => {
      known.current.set(signature, result);
      setState({ phase: 'done', problem: '', result });
      latest.current.onIdea(result.idea, result.taskId);
    };
    const fail = (problem: string) => setState(s => ({ ...s, phase: 'failed', problem }));
    const before = known.current.get(signature);
    if (before) {
      finish(before);
      return;
    }
    setState(s => ({ ...s, phase: 'scanning', problem: '' }));

    const look = async (id: string, until: number) => {
      try {
        const task = await fetchAiTask(id);
        if (!alive) return;
        if (task.status === 'done') return finish({ taskId: id, tags: (task.result as Idea).tags, idea: task.result as Idea, trace: task.trace });
        if (task.status === 'failed') return fail(task.error);
      } catch (e) {
        if (!alive) return;
        // 一时连不上就下一轮再看；登录过期、任务没了，再看也没用
        if (e instanceof V4Error && e.status >= 400 && e.status < 500) return fail(messageOf(e));
      }
      if (Date.now() > until) return fail('AI 太久没有回应');
      timer = window.setTimeout(() => void look(id, until), POLL_MS);
    };
    timer = window.setTimeout(() => void (async () => {
      try {
        const body = await latest.current.input();
        if (!alive) return;
        const id = await startAi('classify', body);
        if (alive) await look(id, Date.now() + GIVE_UP_MS);
      } catch (e) {
        if (alive) fail(messageOf(e));
      }
    })(), PAUSE_MS);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [signature, off, attempt]);

  /** 「重新识别」：同样的内容也再问一次 */
  const again = useCallback(() => {
    known.current.delete(signature);
    setAttempt(n => n + 1);
  }, [signature]);
  return { ...state, again };
}
