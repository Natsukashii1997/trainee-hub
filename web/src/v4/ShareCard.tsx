// 分享页收藏瀑布流卡片（Prompt 引号文摘体 × Skill 工具铭牌体）：
// 去掉上传人姓名与配图，统一用 6 套晴空蓝同源色卡承载内容；右下角动作与次数合一，悬停展开、点击滚轮翻数。
import { type ReactNode, useEffect, useRef, useState } from 'react';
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
const PkgIco = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
  </svg>
);
const GithubIco = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
  </svg>
);
const BookmarkIco = ({ filled }: { filled: boolean }) => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4.5L6 21z" />
  </svg>
);

/** Skill 没写介绍时卡片上的话，预览和分享墙一样 */
const NO_SUMMARY = { github: '前往 GitHub 仓库获取完整 Skill 与使用说明', zip: '下载压缩包后即可直接在工作流中安装使用' };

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

export default function ShareCard({ resource: r, paint, onFavorite }: { resource: ResourceSummary; paint: Paint; onFavorite: (on: boolean) => void }) {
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

  const verb = isSkill ? '下载' : '复制';
  const doneVerb = isSkill ? '已下载' : '已复制';
  const showPromptSummary = !isSkill && Boolean(r.example.trim() || r.excerpt.trim()) && Boolean(r.summary.trim());
  const tagText = r.tags[0] ?? '';

  return (
    <article className={`v4-tile${isSkill ? ' is-skill' : ''}${r.favorited ? ' kept' : ''}`} data-paint={paint}>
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
          <div className="v4-skill-card-body">
            <div className="v4-skill-lockup">
              <span className="v4-skill-emblem" aria-hidden="true">{gh ? <GithubIco /> : <PkgIco />}</span>
              <div className="v4-skill-origin">
                <span className="v4-skill-origin-main">{gh ? gh.display : r.packageName}</span>
                <span className="v4-skill-origin-sub">{gh ? 'GitHub 开源仓库' : `ZIP 压缩包 · ${sizeText(r.packageSize ?? 0)}`}</span>
              </div>
            </div>
            <div className="v4-skill-hero-copy">
              <h2 className="v4-skill-hero-title"><Link className="v4-tile-mark" to={`/v4/share/${r.id}`}>{r.title}</Link></h2>
              <p className="v4-skill-hero-desc">{r.summary || NO_SUMMARY[gh ? 'github' : 'zip']}</p>
            </div>
          </div>
        )}
      </div>

      <div className="v4-tile-foot">
        {!isSkill && <h2 className="v4-tile-title"><Link className="v4-tile-mark" to={`/v4/share/${r.id}`}>{r.title}</Link></h2>}
        {showPromptSummary && <p className="v4-tile-summary">{r.summary}</p>}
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
      <Link className="v4-tile-hit" to={`/v4/share/${r.id}`} title={r.title} tabIndex={-1} aria-hidden="true" />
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
}

/** 上传创作台右侧的 1:1 实时卡片预览（与分享墙完全同源排版） */
export function ShareCardPreview({ draft }: { draft: PreviewDraft }) {
  const isSkill = draft.type === 'skill';
  // 和分享墙用同一段字：正文开头 200 字，去掉 Markdown 记号
  const promptText = coverText({ example: '', excerpt: draft.content.trim().slice(0, EXCERPT), summary: '' }) || '粘贴你的 Prompt，这里会实时呈现出排版好的收藏卡片…';
  const style = promptStyleOf(promptText);
  const tagText = draft.tags[0] || 'AI 自动归类';
  const showPromptSummary = !isSkill && Boolean(draft.summary.trim());

  return (
    <article className={`v4-tile v4-tile-preview${isSkill ? ' is-skill' : ''}`} data-paint={draft.paint} aria-label="卡片实时预览">
      <div className="v4-tile-head">
        <span className="v4-tile-kind"><i className="v4-tile-kind-dot" aria-hidden="true" />{TYPE_TEXT[draft.type]}</span>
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
        ) : draft.skillSource === 'github' ? (
          <div className="v4-skill-card-body">
            <div className="v4-skill-lockup">
              <span className="v4-skill-emblem" aria-hidden="true"><GithubIco /></span>
              <div className="v4-skill-origin">
                <span className="v4-skill-origin-main">{draft.githubRepo || 'owner/repo'}</span>
                <span className="v4-skill-origin-sub">GitHub 开源仓库</span>
              </div>
            </div>
            <div className="v4-skill-hero-copy">
              <h2 className="v4-skill-hero-title"><span className="v4-tile-mark">{draft.title.trim() || '未命名 Skill'}</span></h2>
              <p className="v4-skill-hero-desc">{draft.summary.trim() || NO_SUMMARY.github}</p>
            </div>
          </div>
        ) : (
          <div className="v4-skill-card-body">
            <div className="v4-skill-lockup">
              <span className="v4-skill-emblem" aria-hidden="true"><PkgIco /></span>
              <div className="v4-skill-origin">
                <span className="v4-skill-origin-main">{draft.zipName || '等待上传 .zip 压缩包'}</span>
                <span className="v4-skill-origin-sub">{draft.zipSize ? `ZIP 压缩包 · ${draft.zipSize}` : 'ZIP 压缩包'}</span>
              </div>
            </div>
            <div className="v4-skill-hero-copy">
              <h2 className="v4-skill-hero-title"><span className="v4-tile-mark">{draft.title.trim() || '未命名 Skill'}</span></h2>
              <p className="v4-skill-hero-desc">{draft.summary.trim() || NO_SUMMARY.zip}</p>
            </div>
          </div>
        )}
      </div>

      <div className="v4-tile-foot">
        {!isSkill && <h2 className="v4-tile-title"><span className="v4-tile-mark">{draft.title.trim() || '未命名 Prompt'}</span></h2>}
        {showPromptSummary && <p className="v4-tile-summary">{draft.summary.trim()}</p>}
        <div className="v4-tile-meta">
          <span className="v4-tile-tag">{tagText}</span>
        </div>
      </div>
    </article>
  );
}
