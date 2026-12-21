// v4 登录页（issue #114）：飞书扫码入口、失败原因；演示模式多一组测试身份。登录成功（飞书也会跳回这一页）后送回原来要去的页面。
import { Navigate, useSearchParams } from 'react-router-dom';
import { demoLogin, FEISHU_LOGIN_URL, fetchLoginOptions } from './api';
import { returnPath, useAct, useLoad, useV4 } from './session';
import { TopNav } from './TopNav';

/** 后端 router.ts 的 LoginError */
const REASONS: Record<string, string> = {
  not_configured: '飞书登录还没配置好，请联系管理员。',
  denied: '你在飞书里取消了授权，要用的话请重新登录。',
  bad_state: '登录链接过期了，或不是在这个浏览器里发起的，请重新登录。',
  feishu_failed: '飞书那边没有返回登录信息，请稍后再试。',
  wrong_tenant: '只有本公司的飞书成员能登录。',
  disabled: '你的账号已停用，请联系管理员。',
};

export default function Login() {
  const { status, error, refresh } = useV4();
  const [params] = useSearchParams();
  const options = useLoad(fetchLoginOptions, []);
  const { busy, act } = useAct();
  const reason = params.get('login_error');

  if (status === 'in') return <Navigate to={returnPath()} replace />;
  const problem = options.error || (status === 'error' ? error : '');
  return (
    <div className="v4-root v4-page">
      <TopNav />
      <main className="v4-main v4-login">
        <h1 className="v4-h1">登录后使用</h1>
        <p className="v4-lead">分享、取用团队的 Prompt 和 Skill。</p>
        {reason && <p className="v4-alert" role="alert">{REASONS[reason] ?? '登录没成功，请重试。'}</p>}
        {problem && (
          <div className="v4-alert" role="alert">
            <p>{problem}</p>
            <button type="button" className="v4-btn-s" onClick={() => { void refresh(); void options.reload(); }}>重试</button>
          </div>
        )}
        {options.data?.feishu && <a className="v4-btn-s primary" href={FEISHU_LOGIN_URL}>飞书登录</a>}
        {options.data && !options.data.feishu && <p className="v4-hint">飞书登录还没配置好。</p>}
        {options.data && options.data.demo.length > 0 && (
          <section className="v4-demo" aria-label="测试身份">
            <h2 className="v4-h2">测试身份</h2>
            <p className="v4-hint">只在本机演示模式出现，用来试功能。</p>
            <div className="v4-row">
              {options.data.demo.map(d => (
                <button key={d.key} type="button" className="v4-btn-s" disabled={busy}
                  onClick={() => void act(async () => { await demoLogin(d.key); await refresh(); })}>
                  {d.name}{d.isAdmin ? '（管理者）' : ''}
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
