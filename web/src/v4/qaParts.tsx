// FAQ、站内搜索、追问时间线共用的展示（issue #188）：谁问的、什么时候、答复、资料。
import { type ReactNode, useRef, useState } from 'react';
import { fmtDateTime, fmtYear } from '../lib/time';
import type { Channel, Delivery } from './api';
import { Markdown } from './Markdown';
import { useLeave } from './parts';

export const CHANNEL_TEXT: Record<Channel, string> = { p2p: '私聊', group: '群聊' };
export const DELIVERY_TEXT: Record<Delivery, string> = { pending: '待回执', sent: '已回答', failed: '发送失败', uncertain: '送达待核实' };
const NOT_SENT: Record<Exclude<Delivery, 'sent'>, string> = { pending: '机器人还没有送达的回答。', failed: '机器人的回答没有发出去。', uncertain: '机器人的回答有没有送达，还在核实。' };

export const askerOf = (name?: string) => name?.trim() || '提问人未记录';
/** 北京时间；不是今年的带上年份，没有或认不出来的留空 */
export const timeOf = (iso?: string | null) => {
  if (!iso || Number.isNaN(Date.parse(iso))) return '';
  const year = fmtYear(iso);
  return year === fmtYear(new Date().toISOString()) ? fmtDateTime(iso) : `${year}.${fmtDateTime(iso)}`;
};
export const joined = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');

/** 只有送达了的才算正式回答；早先的记录没有送达状态，照原样 */
export const answerOf = (e: { answer: string; delivery?: Delivery }) => (!e.delivery || e.delivery === 'sent' ? e.answer : '');
/** 没有正式回答时标在问题后面的字 */
export const missingOf = (e: { answer: string; delivery?: Delivery }) => (answerOf(e) ? '' : e.delivery && e.delivery !== 'sent' ? DELIVERY_TEXT[e.delivery] : '没答上来');

/** 一条问答：点标题行原位展开。badges 跟在问题后面，side 放在行右边 */
export function QaRow({ question, meta, badges, side, open, onToggle, children }: {
  question: string; meta: string; badges?: ReactNode; side?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  const { leaving, leave } = useLeave(onToggle, open);
  /** 自己点开的才放展开动画；返回时恢复的直接展开，滚动位置才算得准 */
  const mine = useRef(false);
  const onClick = () => { mine.current = true; if (open) leave(); else onToggle(); };
  return (
    <li className={side ? 'has-side' : undefined}>
      <details open={open} className={leaving ? 'shut' : open && mine.current ? 'grow' : undefined}>
        <summary onClick={e => { e.preventDefault(); onClick(); }}>
          <svg className="v4-qa-mark" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" /></svg>
          <span className="v4-qa-head">
            <span className="v4-qa-top"><span className="v4-qa-q">{question}</span>{badges}</span>
            <span className="v4-qa-meta">{meta}</span>
          </span>
        </summary>
        {open && <div className="v4-qa-body"><div>{children}</div></div>}
      </details>
      {side && <div className="v4-qa-side">{side}</div>}
    </li>
  );
}

/** 答复正文和资料。label 写在上面，说明是谁答的；fold：长的先收起一截 */
export function Answer({ entry, label, fold }: { entry: { answer: string; delivery?: Delivery; sources: { title: string; url: string }[] }; label?: string; fold?: boolean }) {
  const text = answerOf(entry);
  const [full, setFull] = useState(false);
  if (!text) return <p className="v4-qa-none">{entry.delivery && entry.delivery !== 'sent' ? NOT_SENT[entry.delivery] : '没有回答。'}</p>;
  const cut = !!fold && !full && (text.length > 600 || text.split('\n').length > 14);
  return (
    <>
      {label && <p className="v4-qa-label">{label}</p>}
      {/* 键盘走到收起部分里的链接时自动展开，不会停在看不见的地方 */}
      <div className={cut ? 'v4-qa-cut' : undefined} onFocus={cut ? () => setFull(true) : undefined}><Markdown text={text} /></div>
      {cut && <button type="button" className="v4-link v4-qa-more" onClick={() => setFull(true)}>展开全文</button>}
      <Sources list={entry.sources} />
    </>
  );
}

const webUrl = (url: string) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };

/** 资料：同一个地址只列一次，先列 3 份，展开后一份不少 */
export function Sources({ list }: { list: { title: string; url: string }[] }) {
  const [all, setAll] = useState(false);
  const seen = new Set<string>();
  const unique = (list ?? []).map(s => ({ ...s, href: webUrl(s.url) })).filter(s => { const key = s.href || s.url; return !seen.has(key) && seen.add(key); });
  if (!unique.length) return null;
  return (
    <div className="v4-qa-src" role="group" aria-label="资料">
      <p className="v4-qa-label">资料</p>
      <ul>
        {(all ? unique : unique.slice(0, 3)).map(s => (
          <li key={s.href || s.url}>{s.href ? <a className="v4-link" href={s.href} target="_blank" rel="noreferrer">{s.title || s.href}</a> : s.title || s.url}</li>
        ))}
      </ul>
      {unique.length > 3 && <button type="button" className="v4-link v4-qa-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '收起' : `全部 ${unique.length} 份资料`}</button>}
    </div>
  );
}
