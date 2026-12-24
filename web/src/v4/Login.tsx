// v4 登录（#114、#150）：没有单独的登录页，首页右上角的「登录」点了直接去飞书；演示模式点开是测试身份。
// 飞书登录完跳回 /v4/login，由 V4App 的门口送去该去的页面；没登上就回首页，原因写在按钮下面。
import { useNavigate, useSearchParams } from 'react-router-dom';
import { demoLogin, FEISHU_LOGIN_URL, type LoginOptions } from './api';
import { usePopup } from './parts';
import { HOME, returnPath, useAct, useV4 } from './session';

/** 后端 router.ts 的 LoginError */
const REASONS: Record<string, string> = {
  not_configured: '飞书登录还没配置好，请联系管理员。',
  denied: '你在飞书里取消了授权，要用的话请重新登录。',
  bad_state: '登录链接过期了，或不是在这个浏览器里发起的，请重新登录。',
  no_access: '飞书应用没对你开放，请联系管理员。',
  feishu_failed: '飞书那边没有返回登录信息，请稍后再试。',
  wrong_tenant: '这个飞书账号不在允许登录的范围里。',
  disabled: '你的账号已停用，请联系管理员。',
};

/** options：有哪些登录办法；还没取到时按飞书登录显示 */
export function SignIn({ options }: { options: LoginOptions | null }) {
  const { error, refresh } = useV4();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const { open, setOpen, box } = usePopup();
  const demo = options?.demo ?? [];
  const code = params.get('login_error') ?? (options && !options.feishu && !demo.length ? 'not_configured' : null);
  const problem = error || (code && (REASONS[code] ?? '登录没成功，请重试。')); // error：连不上服务
  const tip = problem || (returnPath() === HOME ? '' : '登录后打开刚才那一页。');
  const label = (
    <>
      <span>登录</span>
      {/* 悬停时箭头右移 3px，并从左边画出一截箭杆，照原站 */}
      <svg className="v4-cta-arrow" viewBox="0 0 20 20" width="12" height="12" fill="none" aria-hidden="true">
        <path d="M7.5 4L13.5 10L7.5 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path className="v4-cta-shaft" d="M13.5 10H0" stroke="currentColor" strokeWidth="2" strokeDasharray="15" strokeDashoffset="15" />
      </svg>
    </>
  );
  return (
    <div className="v4-account" ref={box}>
      {demo.length > 0
        ? <button type="button" className="v4-cta" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
        : <a className="v4-cta" href={FEISHU_LOGIN_URL}>{label}</a>}
      {open && (
        <div className="v4-account-menu">
          {demo.map(d => (
            <button key={d.key} type="button" disabled={busy}
              onClick={() => void act(async () => { await demoLogin(d.key); await refresh(); navigate('/v4/login'); })}>
              {d.name}{d.isAdmin ? '（管理者）' : ''}
            </button>
          ))}
          {options?.feishu && <a href={FEISHU_LOGIN_URL}>飞书登录</a>}
        </div>
      )}
      {tip && !open && (
        <p className="v4-login-tip" role={problem ? 'alert' : 'status'}>
          {tip}{error && <button type="button" className="v4-link" onClick={() => void refresh()}>重试</button>}
        </p>
      )}
    </div>
  );
}
