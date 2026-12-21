// v4.0 首页（#112）：视觉按 base.org 首页 1:1 复刻（常浩 2026-12-18 指定）；内容是工作台自己的。
// 整页一屏放下：上下留白按窗口高度伸缩，900 高时和原站位置一致，更矮时等比收紧（常浩 2026-12-18：要一屏、不用往下滑）。
// 原站顶上的通告条不要（同日常浩定）。其他三页还没做，导航先指向占位页 V4Soon。
import { Link, useLocation } from 'react-router-dom';
import { Marquee } from './Marquee';
import { PixelField } from './PixelField';
import { SearchPrompt } from './SearchPrompt';
import { TopNav } from './TopNav';
import './v4.css';

export default function HomeV4() {
  return (
    <div className="v4-root v4-screen">
      <div className="v4-stage">
        <PixelField />
        <TopNav />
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
          <SearchPrompt />
        </div>
        <span className="v4-space v4-space-mid" aria-hidden="true" />
      </div>
      <section className="v4-strip">
        <p className="v4-strip-label">团队正在用的 Prompt 和 Skill</p>
        <Marquee />
      </section>
      <span className="v4-space v4-space-bottom" aria-hidden="true" />
    </div>
  );
}

/** 分享、知识、发现还没做：用同一个顶栏，写明在做 */
export function V4Soon() {
  const { pathname } = useLocation();
  const name = pathname.startsWith('/v4/knowledge') ? '知识库' : pathname.startsWith('/v4/discover') ? ' GitHub Tidings ' : '分享';
  return (
    <div className="v4-root v4-screen">
      <div className="v4-stage">
        <TopNav />
        <span className="v4-space v4-space-top" aria-hidden="true" />
        <section className="v4-hero">
          <h1 className="v4-title">{name}页还在做</h1>
          <p className="v4-sub">先回首页看看。</p>
          <div className="v4-actions">
            <Link to="/v4" className="v4-btn v4-btn-secondary">回首页</Link>
          </div>
        </section>
      </div>
      <span className="v4-space v4-space-bottom" aria-hidden="true" />
    </div>
  );
}
