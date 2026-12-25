// 分享页收藏瀑布流卡片（Prompt 引号文摘体 × Skill 版本 2 精密内框点阵卡）：
// Prompt 与 Skill 保持四层同序基线（顶部标识 → 前置符号 → 正文 → 高亮标题 → 副标题/来源 → 底栏），
// 仅靠清晰点阵、1px 内嵌细框与对角微准星、菱形微标、四芒星与右下嵌底虚影做出克制而高级的区分。
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { type Paint, recordGithub, type ResourceSummary, type ResourceType, setFavorite, sizeText, takeResource, TYPE_TEXT } from './api';
import { coverText, EXCERPT, parseGithubUrl, promptStyleOf } from './cover';
import { useAct } from './session';

const CopyIco = () => (
  <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);
const DownIco = () => (
  <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
  </svg>
);
const ExtIco = () => (
  <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17L17 7M9 7h8v8" />
  </svg>
);
const CheckIco = () => (
  <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);
const MiniPkgIco = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
  </svg>
);
const MiniGithubIco = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
  </svg>
);
const SkillSparkGlyph = () => (
  <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
    <path d="M12 2.2c.6 5.2 4.6 9.2 9.8 9.8-5.2.6-9.2 4.6-9.8 9.8-.6-5.2-4.6-9.2-9.8-9.8 5.2-.6 9.2-4.6 9.8-9.8z" />
  </svg>
);
const SkillGhost = ({ github }: { github: boolean }) => (
  <div className="v4-skill-ghost" aria-hidden="true">
    {github ? (
      <svg viewBox="0 0 160 160" fill="currentColor">
        <path opacity="0.72" d="M80 18C45.7 18 18 45.7 18 80c0 27.4 17.8 50.6 42.4 58.8 3.1.6 4.3-1.3 4.3-3 0-1.5-.1-6.3-.1-11.5-15.6 2.9-19.6-3.8-20.9-7.3-.7-1.8-3.7-7.3-6.4-8.8-2.2-1.2-5.3-4-.1-4.1 4.9-.1 8.4 4.5 9.5 6.4 5.6 9.4 14.5 6.7 18.1 5.1.5-4 2.2-6.7 4-8.3-13.8-1.5-28.2-6.9-28.2-30.6 0-6.7 2.4-12.3 6.4-16.7-.6-1.5-2.8-7.9.6-16.4 0 0 5.2-1.6 17.1 6.4 5-1.4 10.2-2.1 15.5-2.1s10.5.7 15.5 2.1c11.9-8.1 17.1-6.4 17.1-6.4 3.4 8.5 1.2 14.9.6 16.4 4 4.3 6.4 9.9 6.4 16.7 0 23.8-14.5 29.1-28.3 30.6 2.2 1.9 4.2 5.7 4.2 11.5 0 8.3-.1 15-.1 17.1 0 1.6 1.2 3.6 4.3 3C124.2 130.6 142 107.4 142 80c0-34.3-27.7-62-62-62z" />
      </svg>
    ) : (
      <svg viewBox="0 0 160 160" fill="none">
        <path d="M80 18L136 50V114L80 146L24 114V50L80 18Z" fill="currentColor" opacity="0.32" />
        <path d="M80 18L136 50L80 82L24 50L80 18Z" fill="currentColor" opacity="0.48" />
        <path d="M80 18L136 50V114L80 146L24 114V50L80 18Z" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" />
        <path d="M80 82V146M80 82L136 50M80 82L24 50" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      </svg>
    )}
  </div>
);
const SkillLayers = ({ github }: { github: boolean }) => (
  <>
    <div className="v4-skill-matrix" aria-hidden="true" />
    <div className="v4-skill-frame" aria-hidden="true" />
    <svg className="v4-skill-cm tr" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M5 1V9M1 5H9" stroke="currentColor" strokeWidth="1.2" /></svg>
    <svg className="v4-skill-cm bl" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M5 1V9M1 5H9" stroke="currentColor" strokeWidth="1.2" /></svg>
    <SkillGhost github={github} />
  </>
);
const BookmarkIco = ({ filled }: { filled: boolean }) => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4.5L6 21z" />
  </svg>
);

/** 把 {{变量}} 渲染成不跨行折断的轻胶囊 */
function renderPromptText(text: string): ReactNode {
  const parts = text.split(/(\{\{[^}]+\}\})/g);
  if (parts.length === 1) return text;
  return parts.map((p, i) =>
    p.startsWith('{{') && p.endsWith('}}')
      ? <span key={i} className="v4-var-pill">{p}</span>
      : <span key={i}>{p}</span>,
  );
}

export default function ShareCard({ resource: r, paint, onFavorite, onOpen }: {
  resource: ResourceSummary; paint: Paint; onFavorite: (on: boolean) => void; onOpen?: (r: ResourceSummary) => void;
}) {
  const isSkill = r.type === 'skill';
  const gh = r.githubUrl ? parseGithubUrl(r.githubUrl) : null;
  const text = coverText(r);
  const style = promptStyleOf(text);
  const { busy: favBusy, act: favAct } = useAct();
  const { busy: takeBusy, act: takeAct } = useAct();
  const [count, setCount] = useState(r.useCount);
  const [done, setDone] = useState(false);
  const [rollKey, setRollKey] = useState(0);
  const timer = useRef<number>(0);

  useEffect(() => setCount(r.useCount), [r.useCount]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // 服务端记下了才翻数字；GitHub 的由链接自己打开新标签页，这里只记一次
  const onTake = () => {
    void takeAct(async () => {
      const msg = gh ? void await recordGithub(r.id) : await takeResource(r);
      setCount(c => c + 1);
      setRollKey(k => k + 1);
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1150);
      return msg;
    });
  };

  const openModal = (e: MouseEvent) => {
    if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpen(r);
  };

  const verb = isSkill ? '下载' : '复制';
  const doneVerb = isSkill ? '已下载' : '已复制';
  const showPromptSummary = !isSkill && Boolean(r.example.trim() || r.excerpt.trim()) && Boolean(r.summary.trim());
  const tagText = r.tags[0] ?? '';
  const skillBody = r.summary.trim() || coverText(r);
  const skillOrigin = gh ? `${gh.display} · GitHub` : r.packageName ? `${r.packageName}${r.packageSize ? ` · ${sizeText(r.packageSize)}` : ''}` : 'ZIP 压缩包';

  return (
    <article className={`v4-tile${isSkill ? ' is-skill' : ''}${r.favorited ? ' kept' : ''}`} data-paint={paint}>
      {isSkill && <SkillLayers github={Boolean(gh)} />}

      <div className="v4-tile-head">
        <span className="v4-tile-kind"><i className="v4-tile-kind-dot" aria-hidden="true" />{TYPE_TEXT[r.type]}</span>
        <button
          type="button"
          className="v4-tile-fav"
          disabled={favBusy}
          aria-pressed={r.favorited}
          aria-label={`收藏「${r.title}」`}
          title={r.favorited ? '取消收藏' : '收藏'}
          onClick={() => void favAct(async () => { await setFavorite(r.id, !r.favorited); onFavorite(!r.favorited); })}
        >
          <BookmarkIco filled={r.favorited} />
        </button>
      </div>

      <div className="v4-tile-visual">
        {!isSkill ? (
          <>
            <span className="v4-tile-quote" aria-hidden="true">“</span>
            {style === 'quote' ? (
              <p className="v4-tile-prompt-quote">{renderPromptText(text)}</p>
            ) : style === 'short' ? (
              <p className="v4-tile-prompt-short">{renderPromptText(text)}</p>
            ) : (
              <div className="v4-tile-prompt-long-wrap">
                <p className="v4-tile-prompt-long">{renderPromptText(text)}</p>
              </div>
            )}
          </>
        ) : (
          <>
            <span className="v4-tile-spark" aria-hidden="true"><SkillSparkGlyph /></span>
            <p className="v4-skill-v2-body">{skillBody}</p>
          </>
        )}
      </div>

      <div className="v4-tile-foot">
        <h2 className="v4-tile-title"><Link className="v4-tile-mark" to={`/v4/share/${r.id}`} onClick={openModal}>{r.title}</Link></h2>
        {showPromptSummary && <p className="v4-tile-summary">{r.summary}</p>}
        {isSkill && (
          <p className="v4-skill-source-line">
            <span className="v4-skill-source-ico">{gh ? <MiniGithubIco /> : <MiniPkgIco />}</span>
            <span className="v4-skill-source-text">{skillOrigin}</span>
          </p>
        )}
        <div className="v4-tile-meta">
          {tagText ? <span className="v4-tile-tag">{tagText}</span> : <span />}
          {gh ? (
            <a className={`v4-take-pill${done ? ' done' : ''}`} href={gh.url} target="_blank" rel="noreferrer" aria-label={`前往 GitHub 下载「${r.title}」`} onClick={onTake}>
              <span className="v4-take-ico"><ExtIco /></span>
              <span className="v4-take-verb">去下载</span>
              <span className="v4-take-sep" aria-hidden="true" />
              <span className="v4-take-reel">
                <span key={rollKey} className={`v4-take-num${rollKey > 0 ? ' roll-in' : ''}`}>{count}</span>
              </span>
            </a>
          ) : (
            <button
              type="button"
              className={`v4-take-pill${done ? ' done' : ''}`}
              disabled={takeBusy}
              aria-label={`${verb}「${r.title}」`}
              onClick={onTake}
            >
              <span className="v4-take-ico">{done ? <CheckIco /> : isSkill ? <DownIco /> : <CopyIco />}</span>
              <span className="v4-take-verb">{done ? doneVerb : verb}</span>
              <span className="v4-take-sep" aria-hidden="true" />
              <span className="v4-take-reel">
                <span key={rollKey} className={`v4-take-num${rollKey > 0 ? ' roll-in' : ''}`}>{count}</span>
              </span>
            </button>
          )}
        </div>
      </div>

      {/* 整张卡片都能点进详情；键盘和读屏走标题里的链接 */}
      <Link className="v4-tile-hit" to={`/v4/share/${r.id}`} title={r.title} tabIndex={-1} aria-hidden="true" onClick={openModal} />
    </article>
  );
}

export interface PreviewDraft {
  type: ResourceType;
  skillSource: 'zip' | 'github';
  paint: Paint;
  title: string;
  summary: string;
  content: string;
  zipName: string;
  zipSize: string;
  githubRepo: string;
  tags: string[];
  scanning?: boolean;
}

/** 上传创作台右侧的 1:1 实时卡片预览（与分享墙完全同源排版，拉长竖版比例） */
export function ShareCardPreview({ draft }: { draft: PreviewDraft }) {
  const isSkill = draft.type === 'skill';
  const isGh = draft.skillSource === 'github';
  // 和分享墙用同一段字：正文开头 200 字，去掉 Markdown 记号
  const promptText = coverText({ example: '', excerpt: draft.content.trim().slice(0, EXCERPT), summary: '' }) || 'Prompt 内容';
  const style = promptStyleOf(promptText);
  const showPromptSummary = !isSkill && Boolean(draft.summary.trim());
  const skillBody = draft.summary.trim() || 'Skill 说明';
  const skillOrigin = isGh
    ? `${draft.githubRepo || 'owner/repo'} · GitHub`
    : `${draft.zipName || 'skill.zip'}${draft.zipSize ? ` · ${draft.zipSize}` : ''}`;

  return (
    <article className={`v4-tile v4-tile-preview${isSkill ? ' is-skill' : ''}${draft.scanning ? ' is-scanning' : ''}`} data-paint={draft.paint} aria-label="卡片实时预览">
      {isSkill && <SkillLayers github={isGh} />}

      <div className="v4-tile-head">
        <span className="v4-tile-kind"><i className="v4-tile-kind-dot" aria-hidden="true" />{TYPE_TEXT[draft.type]}</span>
        {draft.scanning && <span className="v4-tile-sync">✦ 解析同步中</span>}
      </div>

      <div className="v4-tile-visual">
        {!isSkill ? (
          <>
            <span className="v4-tile-quote" aria-hidden="true">“</span>
            {style === 'quote' ? (
              <p className="v4-tile-prompt-quote">{renderPromptText(promptText)}</p>
            ) : style === 'short' ? (
              <p className="v4-tile-prompt-short">{renderPromptText(promptText)}</p>
            ) : (
              <div className="v4-tile-prompt-long-wrap">
                <p className="v4-tile-prompt-long">{renderPromptText(promptText)}</p>
              </div>
            )}
          </>
        ) : (
          <>
            <span className="v4-tile-spark" aria-hidden="true"><SkillSparkGlyph /></span>
            <p className="v4-skill-v2-body">{skillBody}</p>
          </>
        )}
      </div>

      <div className="v4-tile-foot">
        {draft.scanning && !draft.title.trim() ? (
          <>
            <span className="v4-tile-skel title" aria-hidden="true" />
            <span className="v4-tile-skel sub" aria-hidden="true" />
          </>
        ) : (
          <>
            <h2 className="v4-tile-title"><span className="v4-tile-mark">{draft.title.trim() || (isSkill ? '未命名 Skill' : '未命名 Prompt')}</span></h2>
            {showPromptSummary && <p className="v4-tile-summary">{draft.summary.trim()}</p>}
            {isSkill && (
              <p className="v4-skill-source-line">
                <span className="v4-skill-source-ico">{isGh ? <MiniGithubIco /> : <MiniPkgIco />}</span>
                <span className="v4-skill-source-text">{skillOrigin}</span>
              </p>
            )}
          </>
        )}
        <div className="v4-tile-meta">
          {draft.tags[0] && <span className="v4-tile-tag">{draft.tags[0]}</span>}
        </div>
      </div>
    </article>
  );
}
