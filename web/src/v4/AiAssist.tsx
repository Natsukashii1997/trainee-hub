// AI 辅助（PRD v4.0 第 5.1、5.2、11 节，issue #132）：补全 Skill 的使用说明和标签、建议 Prompt 里的变量。
// 只给建议：作者点「用这份」才写进表单，存下来才生效。
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type AiFeature, type AiTask, type AiTrace, EXECUTOR_TEXT, fetchAi, fetchAiTask, startAi } from './api';
import { fmtDateTime } from '../lib/time';
import { useAct, useLoad } from './session';

/** 谁做的、怎么接的、什么时候；转交过的写明原因 */
export const traceText = (t: AiTrace) =>
  `${EXECUTOR_TEXT[t.executor]}${t.model ? `（${t.model}）` : ''}，经本机 CLI，${fmtDateTime(t.at)}${t.handover ? `；原定 ${EXECUTOR_TEXT[t.wanted]}，因「${t.handover}」转交` : ''}`;

/** 哪些内容是 AI 做的，收在页面最底下，点开才看到（常浩 2026-12-25，#176）；没有就不出现 */
export function AiTraces({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <details className="v4-ai-trace">
      <summary>AI 参与记录</summary>
      {lines.map(l => <p key={l}>{l}</p>)}
    </details>
  );
}

const POLL_MS = 2000;

export function AiAssist<T>({ feature, label, input, disabled, children }: {
  feature: AiFeature; label: string; input: () => Promise<Record<string, unknown>>; disabled?: boolean;
  /** 出了结果后画建议；close 收起 */
  children: (result: T, task: { id: string; trace: AiTrace }, close: () => void) => ReactNode;
}) {
  const ready = useLoad(fetchAi, []);
  const { busy, act } = useAct();
  const [id, setId] = useState('');
  const [task, setTask] = useState<AiTask | null>(null);
  const [problem, setProblem] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    if (!id) return;
    let timer = 0;
    const look = async () => {
      try {
        const next = await fetchAiTask(id);
        if (!alive.current) return;
        if (next.status === 'done' || next.status === 'failed') {
          setTask(next);
          setProblem(next.status === 'failed' ? next.error : '');
          setId('');
          return;
        }
      } catch { /* 一时连不上就下一轮再看 */ }
      if (alive.current) timer = window.setTimeout(() => void look(), POLL_MS);
    };
    void look();
    return () => window.clearTimeout(timer);
  }, [id]);

  const state = ready.data?.[feature];
  if (!state) return null;
  const start = () => act(async () => {
    setTask(null);
    setProblem('');
    setId(await startAi(feature, await input()));
  });
  return (
    <div className="v4-ai" role="group" aria-label="AI 辅助">
      <div className="v4-row">
        <button type="button" className="v4-btn-s" disabled={disabled || busy || Boolean(id) || Boolean(state.problem)} onClick={() => void start()}>{id ? 'AI 正在看，约半分钟…' : label}</button>
        {state.problem && <span className="v4-hint">{state.problem}，可以先自己填。</span>}
      </div>
      {problem && <p className="v4-alert" role="alert">{problem}</p>}
      {task?.status === 'done' && (
        <section className="v4-alert v4-ai-result" aria-label="AI 建议">
          {children(task.result as T, { id: task.id, trace: task.trace }, () => setTask(null))}
          <p className="v4-hint">{traceText(task.trace)}</p>
        </section>
      )}
    </div>
  );
}
