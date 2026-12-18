// v4.0 首页（#112）：视觉按 base.org 首页 1:1 复刻（常浩 2026-12-18 指定）；内容是工作台自己的。
// 其他三页还没做，导航先指向占位页 V4Soon。
import { Link, useLocation } from 'react-router-dom';
import { Marquee } from './Marquee';
import { PixelField } from './PixelField';
import { SearchPrompt } from './SearchPrompt';
import { Banner, TopNav } from './TopNav';
import './v4.css';

/** 点阵铺满的高度：通告条 + 顶栏 + 主视觉，照原站 684px */
const HERO_HEIGHT = 684;

export default function HomeV4() {
  return (
    <div className="v4-root">
      <div className="v4-top">
        <PixelField height={HERO_HEIGHT} />
        <Banner />
        <TopNav />
        <section className="v4-hero">
          <h1 className="v4-title">
            团队的 AI 工具箱，
            <br />
            拿来就能用。
          </h1>
          <p className="v4-sub">好用的 Prompt、Skill 和知识都在这里，搜一下就能取用。</p>
          <div className="v4-actions">
            <Link to="/v4/share" className="v4-btn v4-btn-primary">
              <span className="v4-btn-square" aria-hidden="true" />
              逛逛分享
            </Link>
            <Link to="/v4/share/new" className="v4-btn v4-btn-secondary">上传一个</Link>
          </div>
          <div className="v4-search-row">
            <SearchPrompt />
          </div>
        </section>
      </div>
      <section className="v4-strip">
        <p className="v4-strip-label">团队正在用的 Prompt 和 Skill</p>
        <Marquee />
      </section>
    </div>
  );
}

/** 分享、知识、发现还没做：用同一个顶栏，写明在做 */
export function V4Soon() {
  const { pathname } = useLocation();
  const name = pathname.startsWith('/v4/knowledge') ? '知识' : pathname.startsWith('/v4/discover') ? '发现' : '分享';
  return (
    <div className="v4-root">
      <div className="v4-top v4-top-plain">
        <Banner />
        <TopNav />
        <section className="v4-hero v4-soon">
          <h1 className="v4-title">{name}页还在做</h1>
          <p className="v4-sub">先回首页看看。</p>
          <div className="v4-actions">
            <Link to="/v4" className="v4-btn v4-btn-secondary">回首页</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
