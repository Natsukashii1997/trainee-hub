// v4 除首页外的页面（issue #114）：路由、登录门口和页面外壳。首页（HomeV4）不套这里，外观不受影响。
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { PageFrame } from '../components/Layout';
import Admin from './Admin';
import Detail from './Detail';
import Discover from './Discover';
import { EditInfo, NewResource, NewVersion } from './Editor';
import Projects from './Projects';
import Knowledge from './Knowledge';
import Login from './Login';
import Mine from './Mine';
import { Empty } from './parts';
import { forgetReturn, rememberReturn, useV4, V4Provider } from './session';
import Qa from './Qa';
import Search from './Search';
import Share from './Share';
import { TopNav } from './TopNav';
import './v4.css';
import './pages.css';

export default function V4App() {
  return (
    <V4Provider>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<Gate />}>
          <Route path="share" element={<Share />} />
          <Route path="share/new" element={<NewResource />} />
          <Route path="share/:id" element={<Detail />} />
          <Route path="share/:id/edit" element={<EditInfo />} />
          <Route path="share/:id/version" element={<NewVersion />} />
          <Route path="discover" element={<Discover />} />
          <Route path="discover/github" element={<Projects />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="knowledge/qa" element={<Qa />} />
          <Route path="search" element={<Search />} />
          <Route path="admin" element={<Admin />} />
          <Route path="me" element={<Mine />} />
          <Route path="*" element={<Empty action={<Link className="v4-btn-s" to="/v4">回首页</Link>}>没有这个页面。</Empty>} />
        </Route>
      </Routes>
    </V4Provider>
  );
}

/** 门口：没登录（或登录过期）先记下要去哪，再转去登录页；自己退出的不记 */
function Gate() {
  const { status, error, left, refresh } = useV4();
  const { pathname, search } = useLocation();
  if (status === 'anon') {
    if (left) forgetReturn();
    else rememberReturn(pathname + search);
    return <Navigate to="/v4/login" replace />;
  }
  return (
    <div className="v4-root v4-page">
      <TopNav account={status === 'in' ? <Account /> : undefined} />
      <main className="v4-main">
        {status === 'loading' && <p className="v4-state" role="status">正在加载…</p>}
        {status === 'error' && (
          <div className="v4-state" role="alert">
            <p>{error}</p>
            <button type="button" className="v4-btn-s" onClick={() => void refresh()}>重试</button>
          </div>
        )}
        {status === 'in' && <PageFrame><Outlet /></PageFrame>}
      </main>
    </div>
  );
}

/** 右上角：当前是谁、去我的资源、退出 */
function Account() {
  const { me, signOut } = useV4();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false); // 头像图坏了就换成姓，不然入口是一块空白
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!me) return null;
  return (
    <div className="v4-account" ref={box}>
      <button type="button" className="v4-account-btn" aria-expanded={open} aria-label={`账号：${me.name}`} onClick={() => setOpen(!open)}>
        {me.avatarUrl && !broken ? <img src={me.avatarUrl} alt="" onError={() => setBroken(true)} /> : <span className="v4-avatar" aria-hidden="true">{me.name.slice(0, 1)}</span>}
        <span className="v4-account-name">{me.name}</span>
      </button>
      {open && (
        <div className="v4-account-menu">
          <Link to="/v4/me" onClick={() => setOpen(false)}>我的资源</Link>
          {me.isAdmin && <Link to="/v4/admin" onClick={() => setOpen(false)}>管理</Link>}
          <button type="button" onClick={() => void signOut()}>退出登录</button>
        </div>
      )}
    </div>
  );
}
