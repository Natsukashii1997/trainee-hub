// v4 待确认的飞书收录（PRD v4.0 第 5.6 节，issue #128）：Agent 提取好的内容，本人改好、选去向，确认了才写进平台。
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fmtDateTime } from '../lib/time';
import { type Capture, changeStatus, confirmCapture, type Destination, DESTINATION_TEXT, dismissCapture, fetchCaptures, messageOf } from './api';
import { Field, InfoFields } from './Editor';
import { Swap } from './motion';
import { Empty, Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';

export default function Captures() {
  const load = useLoad(fetchCaptures, []);
  const [open, setOpen] = useState('');
  const { busy, act } = useAct();
  const drop = (id: string) => load.setData(old => old.filter(c => c.id !== id));
  return (
    <Loaded load={load}>
      {rows => rows.length === 0 ? <Empty>没有待确认的收录。</Empty> : (
        <Swap as="ul" className="v4-captures" gather>
          {rows.map(c => (
            <li key={c.id} className="v4-card">
              <h2 className="v4-card-title">{c.target?.title ?? (c.title || '没有标题')}</h2>
              {open !== c.id && !c.target && <p className="v4-card-text">{c.content}</p>}
              <p className="v4-card-meta">
                {c.authorName}说的 · 由 {[c.agent, c.model].filter(Boolean).join('、')} 提取于 {fmtDateTime(c.createdAt)} · <a className="v4-link" href={c.messageUrl} target="_blank" rel="noreferrer">飞书原消息</a>
              </p>
              {open === c.id ? <Decide capture={c} onDone={() => drop(c.id)} onClose={() => setOpen('')} /> : (
                <div className="v4-row">
                  <button type="button" className="v4-btn-s primary" aria-label={`处理「${c.target?.title ?? c.title}」`} onClick={() => setOpen(c.id)}>处理</button>
                  <button type="button" className="v4-btn-s" disabled={busy} aria-label={`不要「${c.target?.title ?? c.title}」`}
                    onClick={() => void act(async () => { await dismissCapture(c.id); drop(c.id); return '已去掉'; })}>不要</button>
                </div>
              )}
            </li>
          ))}
        </Swap>
      )}
    </Loaded>
  );
}

function Decide({ capture: c, onDone, onClose }: { capture: Capture; onDone: () => void; onClose: () => void }) {
  const [to, setTo] = useState<Destination>(c.destination);
  const [info, setInfo] = useState({ title: c.title, summary: c.summary, tags: [] as string[], original: false });
  const [content, setContent] = useState(c.content);
  const [exampleOutput, setExample] = useState('');
  const [problem, setProblem] = useState('');
  const { busy, act } = useAct();
  const { say } = useV4();
  const navigate = useNavigate();
  const existing = to === 'favorite' && c.target;
  const faq = to === 'faq';
  const shareable = to === 'share' || to === 'experience';

  const save = (publish: boolean) => {
    const wrong = existing ? ''
      : !info.title.trim() ? (faq ? '问题还没填' : '标题还没填')
        : !faq && info.title.trim().length > 100 ? '标题最多 100 个字'
          : !faq && !info.summary.trim() ? '一句话介绍还没填'
            : !content.trim() ? (faq ? '答案还没填' : '正文还没填')
              : publish && !exampleOutput.trim() ? '上架要有效果样例；还没有的话先存草稿' : '';
    setProblem(wrong);
    if (wrong) return;
    void act(async () => {
      const { resourceId } = await confirmCapture(c.id, { destination: to, title: info.title, summary: info.summary, tags: info.tags, content, exampleOutput });
      if (!shareable) {
        onDone();
        return faq ? '已收进 FAQ' : '已收藏，在「我的常用」里';
      }
      let done = publish ? '已上架，全员可见' : '已存成草稿，只有你和管理者能看到';
      if (publish) {
        // 已经写成草稿了：上架失败也去详情页，在那里再点一次
        try {
          await changeStatus(resourceId!, 'publish');
        } catch (e) {
          done = `已存成草稿，但没上架成功：${messageOf(e)}`;
        }
      }
      navigate(`/v4/share/${resourceId}`);
      say(done);
    });
  };

  return (
    <form aria-label="处理收录" onSubmit={e => e.preventDefault()}>
      <div className="v4-filter" role="group" aria-label="去向">
        {(Object.keys(DESTINATION_TEXT) as Destination[]).map(d => (
          <button key={d} type="button" className="v4-chip" aria-pressed={d === to} onClick={() => { setTo(d); setProblem(''); }}>{DESTINATION_TEXT[d]}</button>
        ))}
      </div>
      {existing ? <p>直接收藏平台上的 <Link className="v4-link" to={`/v4/share/${existing.id}`}>{existing.title}</Link>。</p> : (
        <>
          {faq
            ? <Field label="问题" required>{id => <input id={id} className="v4-input" maxLength={5000} value={info.title} onChange={e => setInfo({ ...info, title: e.target.value })} />}</Field>
            : <InfoFields value={info} onChange={setInfo} ofOthers needSummary />}
          <Field label={faq ? '答案' : '正文'} required>
            {id => <textarea id={id} className="v4-input" rows={8} maxLength={faq ? 20000 : 50000} value={content} onChange={e => setContent(e.target.value)} />}
          </Field>
          {shareable && (
            <Field label="效果样例" hint="上架必填">
              {id => <textarea id={id} className="v4-input" rows={5} maxLength={20000} value={exampleOutput} onChange={e => setExample(e.target.value)} />}
            </Field>
          )}
        </>
      )}
      {shareable && <p className="v4-hint v4-captures-note">上架后署名 {c.authorName}，对方可以随时撤下。</p>}
      {problem && <p className="v4-alert" role="alert">{problem}</p>}
      <div className="v4-row v4-captures-actions">
        {shareable && <button type="button" className="v4-btn-s primary" disabled={busy} onClick={() => save(true)}>确认并上架</button>}
        <button type="button" className={`v4-btn-s${shareable ? '' : ' primary'}`} disabled={busy} onClick={() => save(false)}>{shareable ? '先存草稿' : faq ? '收进 FAQ' : '收藏'}</button>
        <button type="button" className="v4-btn-s" onClick={onClose}>收起</button>
      </div>
    </form>
  );
}
