// 上传创作台里一条和批量共用的部分：标签选择、右边的卡片预览和底色
import { MAX_TAGS, type Paint } from './api';
import { PAINT_META } from './cover';
import { ShareCardPreview } from './ShareCard';
import type { ComponentProps } from 'react';
import type { Marked } from './variables';

export const Sparkle = () => (
  <svg className="v4-ai-sparkle" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
  </svg>
);

/** AI 解析时的模拟进度条（纯 CSS 缓动推进，解析结束自动卸载） */
export const AiProgressBar = () => (
  <span className="v4-ai-progress" aria-hidden="true">
    <span className="v4-ai-progress-fill" />
  </span>
);

/** 选中的再点一下去掉；满了就不再加 */
export const toggledTags = (tags: string[], t: string) => (tags.includes(t) ? tags.filter(x => x !== t) : tags.length >= MAX_TAGS ? tags : [...tags, t]);

export const TagChips = ({ all, tags, onToggle }: { all: string[]; tags: string[]; onToggle: (t: string) => void }) => (
  <div className="v4-ai-tags-list" role="group" aria-label="用途标签">
    {all.map(t => {
      const on = tags.includes(t);
      return <button key={t} type="button" className="v4-studio-tag" aria-pressed={on} disabled={!on && tags.length >= MAX_TAGS} onClick={() => onToggle(t)}>{t}</button>;
    })}
  </div>
);

export function StudioPreview({ draft, onPaint, title = '卡片预览', stacked = false }: {
  draft: ComponentProps<typeof ShareCardPreview>['draft']; onPaint: (p: Paint) => void; title?: string; stacked?: boolean;
}) {
  return (
    <aside className="v4-studio-preview" aria-label="卡片实时预览">
      <div className="v4-preview-head">
        <span>{title}</span>
        <span>{PAINT_META.find(p => p.id === draft.paint)?.name ?? ''}</span>
      </div>
      <div className={`v4-preview-stage${stacked ? ' is-stacked' : ''}`}>
        <div className="v4-preview-glow" aria-hidden="true" />
        <ShareCardPreview draft={draft} />
      </div>
      <div className="v4-swatch-row" role="group" aria-label="选择卡片底色">
        {PAINT_META.map(p => (
          <button key={p.id} type="button" className="v4-swatch" style={{ background: p.dot }} title={p.name} aria-label={`色卡：${p.name}`} aria-pressed={draft.paint === p.id} onClick={() => onPaint(p.id)} />
        ))}
      </div>
    </aside>
  );
}

/** AI 在正文里标了哪些空：写明每一处改了什么，能还原。正文后来又改过的就不提了 */
export function MarkNote({ marked, content, disabled, onChange }: { marked?: Marked | null; content: string; disabled?: boolean; onChange: (content: string) => void }) {
  if (!marked || (content !== marked.after && content !== marked.before)) return null;
  const on = content === marked.after;
  return (
    <p className="v4-mark-note">
      <span>{on ? `标出 ${marked.notes.length} 处要填的：${marked.notes.join('，')}。` : '已还原成原文。'}</span>
      <button type="button" className="v4-btn-retag" disabled={disabled} onClick={() => onChange(on ? marked.before : marked.after)}>{on ? '还原' : '重新标上'}</button>
    </p>
  );
}

/** Prompt 一次传一条还是一批 */
export const PromptModes = ({ batch, onChange }: { batch: boolean; onChange: (batch: boolean) => void }) => (
  <div className="v4-source-tabs" role="group" aria-label="上传方式">
    <button type="button" aria-pressed={!batch} onClick={() => onChange(false)}>单条上传</button>
    <button type="button" aria-pressed={batch} onClick={() => onChange(true)}>批量上传</button>
  </div>
);
