// 分享详情右栏「使用示范」预置组件库（issue #202）：
// 全部结构与视觉样式写死在前端，AI 只填极小 JSON 槽位（kind / input / items / result），零 HTML 注入。
import type { CSSProperties } from 'react';
import type { DemoKind, DemoSpec } from '../api';

export const DEMO_HEADING: Record<DemoKind, string> = {
  compare: '模拟示例',
  before_after: '模拟示例',
  steps: '流程示意',
  clarify: '模拟示例',
  insights: '模拟示例',
  dialogue: '模拟示例',
};

const INSIGHT_TONES = ['#0070e0', '#d49400', '#56b32d'] as const;

/** 识别短代码 / 命令行片段，切等宽排版提升可读性 */
function looksLikeCode(text: string): boolean {
  if (!text.includes('\n')) return /^\s*(?:[$>]|git |npm |curl |SELECT |const |function |def |import )/i.test(text);
  return /(?:=>|;\s*$|{\s*$|\b(?:const|let|function|return|import|def|SELECT|FROM|curl|npm|git)\b)/m.test(text);
}

/** 仅按合法 schemaVersion=1 且受支持的 kind 渲染，防御性兜底 */
export function isRenderableDemo(spec: DemoSpec | null | undefined): spec is DemoSpec {
  if (!spec || spec.schemaVersion !== 1 || !spec.input || !Array.isArray(spec.items) || spec.items.length === 0) return false;
  return spec.kind in DEMO_HEADING;
}

export function DemoStage({ spec }: { spec: DemoSpec }) {
  switch (spec.kind) {
    case 'compare':
      return <CompareDemo spec={spec} />;
    case 'before_after':
      return <BeforeAfterDemo spec={spec} />;
    case 'steps':
      return <StepsDemo spec={spec} />;
    case 'clarify':
      return <ClarifyDemo spec={spec} />;
    case 'insights':
      return <InsightsDemo spec={spec} />;
    case 'dialogue':
      return <DialogueDemo spec={spec} />;
  }
}

function CompareDemo({ spec }: { spec: DemoSpec }) {
  return (
    <div className="v4-demo v4-demo-compare">
      <div className="v4-dm-bubble-user">{spec.input}</div>
      <div className="v4-demo-card">
        <ul className="v4-demo-cmp-list">
          {spec.items.map((item, i) => (
            <li key={i} className="v4-demo-cmp-row">
              <strong className="v4-demo-cmp-name">{item.label}</strong>
              <span className="v4-demo-cmp-desc">{item.text}</span>
            </li>
          ))}
        </ul>
        {spec.result && <p className="v4-demo-verdict">{spec.result}</p>}
      </div>
    </div>
  );
}

function BeforeAfterDemo({ spec }: { spec: DemoSpec }) {
  const [before, after] = spec.items;
  return (
    <div className="v4-demo v4-demo-ba">
      <div className="v4-dm-bubble-user">{spec.input}</div>
      <div className="v4-demo-card">
        <div className="v4-demo-ba-pair">
          <div className="v4-demo-ba-box is-before">
            <span className="v4-demo-ba-tag">改前</span>
            <p>{before?.text}</p>
          </div>
          <div className="v4-demo-ba-arrow" aria-hidden="true">↓</div>
          <div className="v4-demo-ba-box is-after">
            <span className="v4-demo-ba-tag">改后</span>
            <p>{after?.text}</p>
          </div>
        </div>
        {spec.result && <p className="v4-demo-note">{spec.result}</p>}
      </div>
    </div>
  );
}

function StepsDemo({ spec }: { spec: DemoSpec }) {
  return (
    <div className="v4-demo v4-demo-steps">
      <div className="v4-demo-trigger">
        <span className="v4-demo-trigger-ico" aria-hidden="true">›</span>
        <span>{spec.input}</span>
      </div>
      <div className="v4-demo-card">
        <ol className="v4-demo-timeline">
          {spec.items.map((item, i) => (
            <li key={i}>
              <strong>{`${i + 1}. ${item.label}`}</strong>
              <span>{item.text}</span>
            </li>
          ))}
        </ol>
      </div>
      {spec.result && (
        <div className="v4-demo-deliverable">
          <span className="v4-demo-deliv-k">交付示意</span>
          <p>{spec.result}</p>
        </div>
      )}
    </div>
  );
}

function ClarifyDemo({ spec }: { spec: DemoSpec }) {
  return (
    <div className="v4-demo v4-demo-clarify">
      <div className="v4-dm-bubble-user">{spec.input}</div>
      <div className="v4-demo-card">
        <div className="v4-demo-card-hd">
          <span className="v4-demo-dot" aria-hidden="true" />
          <span>先确认以下问题再继续</span>
        </div>
        <ol className="v4-demo-q-list">
          {spec.items.map((item, i) => (
            <li key={i}>
              <span className="v4-demo-q-no">{i + 1}</span>
              <span className="v4-demo-q-body">
                {item.label && <b className="v4-demo-q-tag">{item.label}</b>}
                {item.text}
              </span>
            </li>
          ))}
        </ol>
        <p className="v4-demo-pause">等待你补充偏好后，再给出针对性方案。</p>
      </div>
    </div>
  );
}

function InsightsDemo({ spec }: { spec: DemoSpec }) {
  return (
    <div className="v4-demo v4-demo-insights">
      <div className="v4-dm-bubble-user">{spec.input}</div>
      <ul className="v4-demo-ins-list">
        {spec.items.map((item, i) => (
          <li key={i} className="v4-demo-ins-item" style={{ '--ins-tone': INSIGHT_TONES[i % INSIGHT_TONES.length] } as CSSProperties}>
            <span className="v4-demo-ins-tag">{item.label}</span>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
      {spec.result && <p className="v4-demo-note">{spec.result}</p>}
    </div>
  );
}

function DialogueDemo({ spec }: { spec: DemoSpec }) {
  const reply = spec.items[0]?.text ?? '';
  const code = looksLikeCode(reply);
  return (
    <div className="v4-demo v4-demo-dialogue">
      <div className="v4-dm-bubble-user">{spec.input}</div>
      <div className="v4-demo-card">
        {code ? <pre className="v4-demo-code">{reply}</pre> : <p className="v4-demo-reply">{reply}</p>}
        {spec.result && <p className="v4-demo-note">{spec.result}</p>}
      </div>
    </div>
  );
}
