// v4 管理页（PRD v4.0 第 6、7 节），只给管理者：最近 8 周的使用数据、Agent 写入密钥。
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtDateTime } from '../lib/time';
import {
  addTag, copyText, createAgentKey, editTag, fetchAgentKeys, fetchTagRows, fetchUsage, orderTags, removeTag, revokeAgentKey,
  type KeyPurpose, type TagRow,
} from './api';
import AiAccess from './AiAccess';
import { Swap } from './motion';
import { Empty, Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { Band, PageHead } from './shell';

export default function Admin() {
  const { me } = useV4();
  if (!me?.isAdmin) return <Empty action={<Link className="v4-btn-s" to="/v4/share">去分享页</Link>}>只有管理者能看这一页。</Empty>;
  return (
    <>
      <PageHead title="管理" sub={<span />} />
      <Band panels>
        <Usage />
        <Tags />
        <AiAccess />
        <Keys />
        <section className="v4-section" aria-label="下架的资源"><h2 className="v4-h2">下架的资源</h2><p><Link className="v4-link" to="/v4/me?tab=unpublished">查看全部已下架</Link></p></section>
      </Band>
    </>
  );
}

const percent = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : '—');

function Usage() {
  const load = useLoad(fetchUsage, []);
  const cell = (n: number) => <td className={n === 0 ? 'is-zero' : undefined}>{n}</td>;
  return (
    <section className="v4-section" aria-label="使用数据">
      <h2 className="v4-h2">使用数据</h2>
      <Loaded load={load}>
        {({ members, weeks }) => (
          <table className="v4-table v4-usage-table">
            <thead><tr><th>周一日期</th><th>打开人数（共 {members} 人）</th><th>取用次数</th><th>帮到我了</th><th>新上架</th><th>上架人数</th><th>问答没用占比</th></tr></thead>
            <tbody>
              {weeks.map((w, i) => (
                <tr key={w.week} className={i === 0 ? 'is-latest' : undefined}>
                  <td className="v4-usage-date">{fmtDate(w.week)}</td>
                  <td className={w.opened === 0 ? 'is-zero' : undefined}>{w.opened}（{percent(w.opened, members)}）</td>
                  {cell(w.uses)}
                  {cell(w.helps)}
                  {cell(w.published)}
                  {cell(w.publishers)}
                  <td className={!w.asked ? 'is-zero' : undefined}>{percent(w.useless, w.asked)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Loaded>
    </section>
  );
}

function Tags() {
  const load = useLoad(fetchTagRows, []);
  const { busy, act } = useAct();
  const [name, setName] = useState('');
  /** 正在修改或删除的那一行 */
  const [open, setOpen] = useState<{ name: string; mode: 'edit' | 'remove' } | null>(null);
  const run = (job: () => Promise<TagRow[]>, done: string) => act(async () => { const rows = await job(); load.setData(() => rows); setOpen(null); return done; });
  return (
    <section className="v4-section" aria-label="用途标签">
      <h2 className="v4-h2">用途标签</h2>
      <form className="v4-help-note" onSubmit={e => { e.preventDefault(); void run(async () => { const rows = await addTag(name.trim()); setName(''); return rows; }, '已新增'); }}>
        <input className="v4-input" aria-label="新标签" placeholder="新标签" maxLength={20} value={name} onChange={e => setName(e.target.value)} />
        <button type="submit" className="v4-btn-s" disabled={busy || !name.trim()}>新增标签</button>
      </form>
      <Loaded load={load}>
        {rows => {
          const names = rows.map(r => r.name);
          const move = (i: number, by: number) => {
            const next = [...names];
            [next[i], next[i + by]] = [next[i + by], next[i]];
            void run(() => orderTags(next), '顺序已保存');
          };
          return (
            <table className="v4-table v4-tags">
              <thead><tr><th>标签</th><th>在用的资源</th><th>操作</th></tr></thead>
              <Swap as="tbody" rows gather>
                {rows.map((t, i) => (
                  <tr key={t.name}>
                    <td>{t.name}</td><td>{t.used}</td>
                    <td>
                      {open?.name !== t.name ? (
                        <div className="v4-row">
                          <button type="button" className="v4-btn-s" disabled={busy || i === 0} aria-label={`上移「${t.name}」`} onClick={() => move(i, -1)}>上移</button>
                          <button type="button" className="v4-btn-s" disabled={busy || i === rows.length - 1} aria-label={`下移「${t.name}」`} onClick={() => move(i, 1)}>下移</button>
                          <button type="button" className="v4-btn-s" aria-label={`修改「${t.name}」`} onClick={() => setOpen({ name: t.name, mode: 'edit' })}>修改</button>
                          <button type="button" className="v4-btn-s danger" disabled={rows.length === 1} aria-label={`删除「${t.name}」`} onClick={() => setOpen({ name: t.name, mode: 'remove' })}>删除</button>
                        </div>
                      ) : open.mode === 'edit' ? (
                        <EditTag tag={t} busy={busy} onSave={(to, about) => void run(() => editTag(t.name, to, about), to === t.name ? '已保存' : '已改名，资源上的标签一起改了')} onCancel={() => setOpen(null)} />
                      ) : (
                        <RemoveTag tag={t} others={names.filter(n => n !== t.name)} busy={busy} onCancel={() => setOpen(null)}
                          onSave={into => void run(() => removeTag(t.name, into), into ? `已删除，资源并入「${into}」` : '已删除')} />
                      )}
                    </td>
                  </tr>
                ))}
              </Swap>
            </table>
          );
        }}
      </Loaded>
    </section>
  );
}

/** 名字，和这一类放什么（AI 归类时看） */
function EditTag({ tag, busy, onSave, onCancel }: { tag: TagRow; busy: boolean; onSave: (to: string, about: string) => void; onCancel: () => void }) {
  const [to, setTo] = useState(tag.name);
  const [about, setAbout] = useState(tag.about);
  return (
    <form className="v4-confirm" onSubmit={e => { e.preventDefault(); onSave(to.trim(), about.trim()); }}>
      <input className="v4-input" aria-label="标签名" maxLength={20} autoFocus value={to} onChange={e => setTo(e.target.value)} />
      <textarea className="v4-input" aria-label="这一类放什么，AI 归类时看" placeholder="这一类放什么" rows={3} maxLength={200} value={about} onChange={e => setAbout(e.target.value)} />
      <button type="submit" className="v4-btn-s primary" disabled={busy || !to.trim() || (to.trim() === tag.name && about.trim() === tag.about)}>保存</button>
      <button type="button" className="v4-btn-s" onClick={onCancel}>取消</button>
    </form>
  );
}

/** 有资源在用时，要选把它们并入哪个标签 */
function RemoveTag({ tag, others, busy, onSave, onCancel }: { tag: TagRow; others: string[]; busy: boolean; onSave: (into: string | null) => void; onCancel: () => void }) {
  const [into, setInto] = useState('');
  return (
    <form className="v4-confirm" onSubmit={e => { e.preventDefault(); onSave(into || null); }}>
      {tag.used > 0 && (
        <select className="v4-input" aria-label="并入哪个标签" value={into} onChange={e => setInto(e.target.value)}>
          <option value="">{tag.used} 个资源并入…</option>
          {others.map(n => <option key={n}>{n}</option>)}
        </select>
      )}
      <button type="submit" className="v4-btn-s danger" disabled={busy || (tag.used > 0 && !into)}>确认删除</button>
      <button type="button" className="v4-btn-s" onClick={onCancel}>取消</button>
    </form>
  );
}

const PURPOSE: Record<KeyPurpose, string> = { feishu: '飞书 Agent', ai: 'AI 助手' };

function Keys() {
  const load = useLoad(fetchAgentKeys, []);
  const { busy, act } = useAct();
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState<KeyPurpose>('feishu');
  const [token, setToken] = useState('');
  return (
    <section className="v4-section" aria-label="Agent 密钥">
      <h2 className="v4-h2">Agent 密钥</h2>
      <form className="v4-help-note" onSubmit={e => {
        e.preventDefault();
        void act(async () => { const made = await createAgentKey(name.trim(), purpose); setToken(made.token); load.setData(() => made.keys); setName(''); });
      }}>
        <input className="v4-input" aria-label="Agent 名字" placeholder="Agent 名字" maxLength={50} value={name} onChange={e => setName(e.target.value)} />
        <select className="v4-input" aria-label="给谁用" value={purpose} onChange={e => setPurpose(e.target.value as KeyPurpose)}>
          {(Object.keys(PURPOSE) as KeyPurpose[]).map(p => <option key={p} value={p}>{PURPOSE[p]}</option>)}
        </select>
        <button type="submit" className="v4-btn-s" disabled={busy || !name.trim()}>生成密钥</button>
      </form>
      {token && (
        <div className="v4-alert">
          <p>密钥只显示这一次，现在就复制走：</p>
          <p className="v4-token">{token}</p>
          <div className="v4-row">
            <button type="button" className="v4-btn-s" onClick={() => void act(async () => { await copyText(token); return '密钥已复制'; })}>复制密钥</button>
            <button type="button" className="v4-btn-s" onClick={() => setToken('')}>我已保存</button>
          </div>
        </div>
      )}
      <Loaded load={load}>
        {keys => keys.length === 0 ? <p className="v4-hint">还没有密钥。</p> : (
          <table className="v4-table">
            <thead><tr><th>名字</th><th>给谁用</th><th>生成</th><th>最近使用</th><th>状态</th></tr></thead>
            <tbody>
              {keys.map(k => (
                <tr key={k.id}>
                  <td>{k.name}</td><td>{PURPOSE[k.purpose]}</td><td>{k.createdBy} · {fmtDateTime(k.createdAt)}</td><td>{k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : '没用过'}</td>
                  <td>{k.revokedAt ? '已停用' : <>
                    {k.ownerGone && <span>已失效：生成的人不再是管理者 </span>}
                    <button type="button" className="v4-btn-s danger" disabled={busy} aria-label={`停用「${k.name}」的密钥`}
                      onClick={() => void act(async () => { const keys = await revokeAgentKey(k.id); load.setData(() => keys); return '已停用，立即失效'; })}>停用</button>
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Loaded>
    </section>
  );
}
