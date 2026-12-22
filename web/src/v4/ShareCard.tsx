// 分享页的瀑布流卡片（issue #140）：上面是封面（截图，或按长短排版的样例文字），标题压在底部；
// 作者、标签和按钮在鼠标经过或键盘聚焦时出来，收藏过的一直显示书签。
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router-dom';
import { type ResourceSummary, TYPE_TEXT } from './api';
import { clampRatio, coverSize, coverText, type Paint, readTone, type Tone } from './cover';
import { FavoriteButton, TakeButton } from './parts';

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const COPY = 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM16 9V4a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3';
const DOWNLOAD = 'M12 3v12M7 10l5 5 5-5M4 20h16';
const FORM = 'M4 6h16M4 12h7M4 18h5M13 19.5l.6-2.8 5.6-5.6a1.4 1.4 0 0 1 2 2l-5.6 5.6z';

export default function ShareCard({ resource: r, paint, onFavorite }: { resource: ResourceSummary; paint: Paint; onFavorite: (on: boolean) => void }) {
  const [ratio, setRatio] = useState(r.imageRatio ?? null);
  const [tone, setTone] = useState<Tone | null>(null);
  const [broken, setBroken] = useState(false);
  const image = broken ? null : r.exampleImage;
  const text = coverText(r);

  const loaded = (img: HTMLImageElement) => {
    // 以加载出来的为准：手机照片带旋转标记时，文件头里的宽高是反的
    if (img.naturalWidth) setRatio(img.naturalHeight / img.naturalWidth);
    setTone(readTone(img));
  };
  const style = image ? { aspectRatio: String(1 / clampRatio(ratio ?? 1)), ...(tone && { '--cap': tone.color }) } as CSSProperties : undefined;

  return (
    <article className={`v4-tile${r.favorited ? ' kept' : ''}`} data-paint={image ? undefined : paint} data-tone={image && tone && !tone.dark ? 'light' : undefined} style={style}>
      {image
        ? <img className="v4-tile-image" src={image} alt={`「${r.title}」的效果样例`} loading="lazy" onLoad={e => loaded(e.currentTarget)} onError={() => setBroken(true)} />
        : <p className={`v4-tile-text ${coverSize(text)}`}>{text}</p>}
      <div className="v4-tile-cap">
        <h2 className="v4-tile-title"><span className="v4-tile-type">{TYPE_TEXT[r.type]}</span> <Link to={`/v4/share/${r.id}`}>{r.title}</Link></h2>
        <div className="v4-tile-more"><p>{[r.authorName, r.original && '原创', ...r.tags, r.helpCount > 0 && `帮到 ${r.helpCount} 人`].filter(Boolean).join(' · ')}</p></div>
      </div>
      {/* 整张卡片都能点；键盘和读屏走标题那个链接 */}
      <Link className="v4-tile-hit" to={`/v4/share/${r.id}`} title={r.title} tabIndex={-1} aria-hidden="true" />
      <div className="v4-tile-acts">
        <TakeButton resource={r} icon={<Icon d={r.type === 'prompt' ? COPY : DOWNLOAD} />} />
        {r.fillable && <Link className="v4-round" to={`/v4/share/${r.id}`} title="填表" aria-label={`填表使用「${r.title}」`}><Icon d={FORM} /></Link>}
        <FavoriteButton icon id={r.id} title={r.title} on={r.favorited} onChange={onFavorite} />
      </div>
    </article>
  );
}
