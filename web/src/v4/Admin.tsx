// v4 管理页（PRD v4.0 第 6、7 节），只给管理者：最近 8 周的使用数据、Agent 写入密钥。
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtDateTime } from '../lib/time';
import { copyText, createAgentKey, fetchAgentKeys, fetchUsage, revokeAgentKey } from './api';
import { Empty, Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';

export default function Admin() {
  const { me } = useV4();
  if (!me?.isAdmin) return <Empty action={<Link className="v4-btn-s" to="/v4/share">去分享页</Link>}>只有管理者能看这一页。</Empty>;
  return (
    <>
      <h1 className="v4-h1">管理</h1>
      <Usage />
      <Keys />
      <section className="v4-section" aria-label="下架的资源"><h2 className="v4-h2">下架的资源</h2><p><Link className="v4-link" to="/v4/me?tab=unpublished">查看全部已下架</Link></p></section>
    </>
  );
}

const percent = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : '—');

function Usage() {
  const load = useLoad(fetchUsage, []);
  return (
    <section className="v4-section" aria-label="使用数据">
      <h2 className="v4-h2">使用数据</h2>
      <Loaded load={load}>
        {({ members, weeks }) => (
          <table className="v4-table">
            <thead><tr><th>周一日期</th><th>打开人数（共 {members} 人）</th><th>取用次数</th><th>帮到我了</th><th>新上架</th><th>上架人数</th><th>问答没用占比</th></tr></thead>
            <tbody>
              {weeks.map(w => (
                <tr key={w.week}>
                  <td>{fmtDate(w.week)}</td><td>{w.opened}（{percent(w.opened, members)}）</td><td>{w.uses}</td><td>{w.helps}</td><td>{w.published}</td><td>{w.publishers}</td><td>{percent(w.useless, w.asked)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Loaded>
    </section>
  );
}

function Keys() {
  const load = useLoad(fetchAgentKeys, []);
  const { busy, act } = useAct();
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  return (
    <section className="v4-section" aria-label="Agent 密钥">
      <h2 className="v4-h2">Agent 密钥</h2>
      <p className="v4-hint">飞书里的 Agent 用它把问答写进来。</p>
      <form className="v4-help-note" onSubmit={e => {
        e.preventDefault();
        void act(async () => { const made = await createAgentKey(name.trim()); setToken(made.token); load.setData(() => made.keys); setName(''); });
      }}>
        <input className="v4-input" aria-label="Agent 名字" placeholder="Agent 名字" maxLength={50} value={name} onChange={e => setName(e.target.value)} />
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
            <thead><tr><th>名字</th><th>生成</th><th>最近使用</th><th>状态</th></tr></thead>
            <tbody>
              {keys.map(k => (
                <tr key={k.id}>
                  <td>{k.name}</td><td>{k.createdBy} · {fmtDateTime(k.createdAt)}</td><td>{k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : '没用过'}</td>
                  <td>{k.revokedAt ? '已停用' : (
                    <button type="button" className="v4-btn-s danger" disabled={busy} aria-label={`停用「${k.name}」的密钥`}
                      onClick={() => void act(async () => { const keys = await revokeAgentKey(k.id); load.setData(() => keys); return '已停用，立即失效'; })}>停用</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Loaded>
    </section>
  );
}
