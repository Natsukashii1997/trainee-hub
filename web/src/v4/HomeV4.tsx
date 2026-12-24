// v4.0 首页（#112）：视觉按 base.org 首页 1:1 复刻（常浩 2026-12-18 指定）；内容是工作台自己的。
// 整页一屏放下：上下留白按窗口高度伸缩，900 高时和原站位置一致，更矮时等比收紧（常浩 2026-12-18：要一屏、不用往下滑）。
// 原站顶上的通告条不要（同日常浩定）。
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Marquee } from './Marquee';
import { PixelField } from './PixelField';
import { SearchPrompt } from './SearchPrompt';
import { ICP_NUMBER, ICP_URL } from './site';
import { TopNav } from './TopNav';
import './v4.css';

/** account：右上角的登录或账号。onGo：没登录时给，首页上要登录才能看的入口都交给它，不直接跳 */
export default function HomeV4({ account, onGo }: { account?: ReactNode; onGo?: (to: string) => void }) {
  const catchLink = (e: MouseEvent) => {
    const to = (e.target as Element).closest('a')?.getAttribute('href');
    // 按着 ⌘ 之类点是开新标签，照常放行
    if (!onGo || !to?.startsWith('/v4/') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onGo(to);
  };
  return (
    <div className="v4-root v4-screen" onClickCapture={catchLink}>
      <div className="v4-stage">
        <PixelField />
        <TopNav account={account} />
        <span className="v4-space v4-space-top" aria-hidden="true" />
        <section className="v4-hero">
          <h1 className="v4-title">
            一个人的探索，
            <br />
            一群人的起点。
          </h1>
          <p className="v4-sub">好用的 Prompt、Skill 和知识都在这里，搜一下就能取用。</p>
          <div className="v4-actions">
            <Link to="/v4/share" className="v4-btn v4-btn-primary">
              <span className="v4-btn-icon" aria-hidden="true"><span className="v4-btn-square" /></span>
              逛逛分享
            </Link>
            <Link to="/v4/share/new" className="v4-btn v4-btn-secondary">上传一个</Link>
          </div>
        </section>
        <span className="v4-space v4-space-mid" aria-hidden="true" />
        <div className="v4-search-row">
          <SearchPrompt onGo={onGo} />
        </div>
        <span className="v4-space v4-space-mid" aria-hidden="true" />
      </div>
      <section className="v4-strip">
        <p className="v4-strip-label">大家正在用的 Prompt 和 Skill</p>
        <Marquee />
      </section>
      <span className="v4-space v4-space-bottom" aria-hidden="true" />
      <a className="v4-icp" href={ICP_URL} target="_blank" rel="noreferrer">{ICP_NUMBER}</a>
    </div>
  );
}
