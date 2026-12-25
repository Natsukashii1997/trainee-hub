// v4 我的资源（issue #114）：我上传的（含草稿和已下架）、我的常用（收藏在前，其次最近取用）、待确认的飞书收录、署我名字的；管理者多一栏全部已下架。
import { Link, useSearchParams } from 'react-router-dom';
import Captures from './Captures';
import { changeStatus, fetchAuthored, fetchCommon, fetchMine, fetchUnpublished, type Help, type ResourceSummary } from './api';
import { Empty, helpText, Loaded, ResourceCard } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { Band, PageHead, Segmented } from './shell';

type Rows = { resources: ResourceSummary[]; helped?: Help['week'] };
const rowsOf = (load: () => Promise<ResourceSummary[]>) => async (): Promise<Rows> => ({ resources: await load() });
const TABS = {
  mine: { label: '我上传的', load: fetchMine as () => Promise<Rows>, empty: '你还没有上传过资源。' },
  common: { label: '我的常用', load: rowsOf(fetchCommon), empty: '收藏或取用过的资源会出现在这里。' },
  authored: { label: '署我名字的', load: rowsOf(fetchAuthored), empty: '别人从飞书收录你说的话、上架后会出现在这里，你可以随时撤下。' },
  unpublished: { label: '全部已下架', load: rowsOf(fetchUnpublished), empty: '没有已下架的资源。' },
} as const;
type List = keyof typeof TABS;
type Tab = List | 'captures';
const ORDER: Tab[] = ['mine', 'common', 'captures', 'authored', 'unpublished'];
/** 页头第二行的一句说明 */
const ABOUT: Record<Tab, string> = {
  mine: '草稿和已下架的也在这里。',
  common: '收藏的在前，其次是最近取用过的。',
  captures: '从飞书收录来的，你确认了才写进网站。',
  authored: '别人从飞书收录你说的话，你可以随时撤下。',
  unpublished: '下架的资源都在这里，可以恢复。',
};
const labelOf = (t: Tab) => (t === 'captures' ? '待确认' : TABS[t].label);

export default function Mine() {
  const { me } = useV4();
  const [params, setParams] = useSearchParams();
  const tabs = ORDER.filter(t => t !== 'unpublished' || me?.isAdmin);
  const tab = tabs.find(t => t === params.get('tab')) ?? 'mine';
  return (
    <>
      <PageHead
        title="我的资源"
        beside={<Segmented label="分类" options={tabs.map(t => [t, labelOf(t)] as const)} value={tab} onChange={t => setParams(t === 'mine' ? {} : { tab: t })} />}
        sub={<p className="v4-hint">{ABOUT[tab]}</p>}
      />
      {/* 换一栏就重建，不让上一栏的内容留在下一栏里 */}
      <Band>{tab === 'captures' ? <Captures /> : <TabList key={tab} tab={tab} />}</Band>
    </>
  );
}

function TabList({ tab }: { tab: List }) {
  const load = useLoad(TABS[tab].load, [tab]);
  const { busy, act } = useAct();
  const change = (next: (old: ResourceSummary[]) => ResourceSummary[]) => load.setData(old => ({ ...old, resources: next(old.resources) }));
  return (
    <Loaded load={load}>
      {({ resources: rows, helped }) => rows.length === 0 ? (
        <Empty action={tab === 'mine'
          ? <Link className="v4-btn-s primary" to="/v4/share/new">上传一个</Link>
          : tab === 'common' ? <Link className="v4-btn-s primary" to="/v4/share">逛逛分享</Link> : undefined}>{TABS[tab].empty}</Empty>
      ) : (
        <>
        {helped && helped.people > 0 && <p className="v4-helped">你分享的资源{helpText(helped)}</p>}
        <div className="v4-grid">
          {rows.map(r => (
            <ResourceCard key={r.id} resource={r} showStatus={tab === 'mine' || r.status !== 'published'}
              onFavorite={on => change(old => old.map(x => (x.id === r.id ? { ...x, favorited: on } : x)))}
              extra={tab === 'unpublished' && r.canManage && (
                <button type="button" className="v4-btn-s" disabled={busy} aria-label={`恢复上架「${r.title}」`}
                  onClick={() => void act(async () => {
                    await changeStatus(r.id, 'restore');
                    change(old => old.filter(x => x.id !== r.id));
                    return `「${r.title}」已恢复上架`;
                  })}>恢复上架</button>
              )} />
          ))}
        </div>
        </>
      )}
    </Loaded>
  );
}
