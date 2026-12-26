// v4 的路由、登录门口和页面外壳（issue #114）。首页不登录也能看，其余页面都在门口后面；没有单独的登录页（#150）。
import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { PageFrame } from '../components/Layout';
import { RouteTide, SubAmbient, useMicroCraft } from './ambient';
import Admin from './Admin';
import { FEISHU_LOGIN_URL, fetchLoginOptions, type LoginOptions } from './api';
import Detail from './Detail';
import Discover from './Discover';
import { EditInfo, NewResource, NewVersion } from './Editor';
import HomeV4 from './HomeV4';
import Projects from './Projects';
import Knowledge from './Knowledge';
import { Updates, EditPage, NewPage } from './KnowledgeEdit';
import KnowledgePage from './KnowledgePage';
import { SignIn } from './Login';
import Mine from './Mine';
import { Loading, Pop } from './motion';
import { Empty, usePopup } from './parts';
import { forgetReturn, HOME, rememberReturn, returnPath, useV4, V4Provider } from './session';
import Qa, { OldFeatured } from './Qa';
import Search from './Search';
import Share from './Share';
import { TopNav } from './TopNav';
import './v4.css';
import './pages.css';

function Effects() {
  useMicroCraft();
  return <RouteTide />;
}

export default function V4App() {
  return (
    <V4Provider>
      <Effects />
      <Routes>
        <Route index element={<PageFrame><Home /></PageFrame>} />
        <Route element={<Gate />}>
          <Route path="login" element={<Back />} />
          <Route path="share" element={<Share />} />
          <Route path="share/new" element={<NewResource />} />
          <Route path="share/:id" element={<Detail />} />
          <Route path="share/:id/edit" element={<EditInfo />} />
          <Route path="share/:id/version" element={<NewVersion />} />
          <Route path="discover" element={<Discover />} />
          <Route path="discover/github" element={<Projects />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="knowledge/qa" element={<Qa />} />
          <Route path="knowledge/featured" element={<OldFeatured />} />
          <Route path="knowledge/updates" element={<Updates />} />
          <Route path="knowledge/new" element={<NewPage />} />
          <Route path="knowledge/:id" element={<KnowledgePage />} />
          <Route path="knowledge/:id/edit" element={<EditPage />} />
          <Route path="search" element={<Search />} />
          <Route path="admin" element={<Admin />} />
          <Route path="me" element={<Mine />} />
          <Route path="*" element={<Empty action={<Link className="v4-btn-s" to="/v4">回首页</Link>}>没有这个页面。</Empty>} />
        </Route>
      </Routes>
    </V4Provider>
  );
}

/** 首页。没登录时点别的入口：记下要去哪，直接去飞书登录，登完就到那一页；演示模式留在首页，提示先登录 */
function Home() {
  const { status, left } = useV4();
  const navigate = useNavigate();
  const [options, setOptions] = useState<LoginOptions | null>(null);
  useEffect(() => {
    if (status === 'anon') fetchLoginOptions().then(setOptions, () => {});
  }, [status]);
  const login = (to: string) => {
    rememberReturn(to);
    if (options?.demo.length) navigate(HOME, { replace: true });
    else window.location.assign(FEISHU_LOGIN_URL);
  };
  return (
    <HomeV4
      key={left ? 'left' : 'here'} // 在首页退出时重建，滚动带不留着登录时取到的标题
      account={status === 'in' ? <Account /> : status === 'loading' ? undefined : <SignIn options={options} />}
      onGo={status === 'anon' ? login : undefined}
    />
  );
}

/** 飞书登录完跳回来的地址（/v4/login）：登上了就送去登录前要去的页面，没有就是首页；用过就忘 */
function Back() {
  const [to] = useState(returnPath);
  useEffect(forgetReturn, []);
  return <Navigate to={to} replace />;
}

/** 门口：没登录（或登录过期）先记下要去哪，再送回首页；自己退出的不记。从飞书跳回来没登上的，带着原因回首页 */
function Gate() {
  const { status, me, error, left, refresh } = useV4();
  const { pathname, search } = useLocation();
  if (status === 'anon') {
    const back = pathname === '/v4/login';
    if (!back && !left) rememberReturn(pathname + search);
    return <Navigate to={back ? HOME + search : HOME} replace />;
  }
  return (
    <div className="v4-root v4-page">
      <SubAmbient />
      <TopNav account={status === 'in' ? <Account /> : undefined} />
      <main className="v4-main">
        {status === 'loading' && <p className="v4-state" role="status"><Loading /></p>}
        {status === 'error' && (
          <div className="v4-state" role="alert">
            <p>{error}</p>
            <button type="button" className="v4-btn-s" onClick={() => void refresh()}>重试</button>
          </div>
        )}
        {/* 换了人整页重来，上一个人的内容不留 */}
        {status === 'in' && <PageFrame key={me!.id}><Outlet /></PageFrame>}
      </main>
    </div>
  );
}

/** 右上角：当前是谁、去我的资源、退出 */
function Account() {
  const { me, signOut } = useV4();
  const { open, setOpen, box } = usePopup();
  const [broken, setBroken] = useState(false); // 头像图坏了就换成姓，不然入口是一块空白
  if (!me) return null;
  return (
    <div className="v4-account" ref={box}>
      <button type="button" className="v4-account-btn" aria-expanded={open} aria-label={`账号：${me.name}`} onClick={() => setOpen(!open)}>
        {me.avatarUrl && !broken ? <img src={me.avatarUrl} alt="" onError={() => setBroken(true)} /> : <span className="v4-avatar" aria-hidden="true">{me.name.slice(0, 1)}</span>}
        <span className="v4-account-name">{me.name}</span>
      </button>
      <Pop open={open} className="v4-account-menu">
        <Link to="/v4/me" onClick={() => setOpen(false)}>我的资源</Link>
        {me.isAdmin && <Link to="/v4/admin" onClick={() => setOpen(false)}>管理</Link>}
        <button type="button" onClick={() => void signOut()}>退出登录</button>
      </Pop>
    </div>
  );
}
