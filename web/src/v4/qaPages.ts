// 问答几页共用的取数和「看到哪了」（issue #188）：按页取、重新激活时刷新、返回时恢复。
// 换条件、离开页面时取消没回来的请求，迟到的结果不会盖掉现在这一页。
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { messageOf, type Page, V4Error } from './api';
import { type Place, useV4 } from './session';

/** 后端一页的条数 */
const SIZE = 50;

/** 取前 want 页。取的途中有人新提问或撤回，各页的总数会对不上，重取一次 */
async function fetchUpTo<T extends { id: string }, P extends Page<T>>(fetchPage: (offset: number) => Promise<P>, want: number, again = true): Promise<P> {
  const first = await fetchPage(0);
  const pages = Math.min(want, Math.ceil(first.total / SIZE));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchPage((i + 1) * SIZE)));
  if (again && rest.some(p => p.total !== first.total)) return fetchUpTo(fetchPage, want, false);
  return { ...first, rows: [...new Map([first, ...rest].flatMap(p => p.rows).map(r => [r.id, r])).values()] };
}

/** key：筛选条件拼成的字，变了就从头取；pages：返回时一次取回原来那几页。onDenied：没有权限（403）时怎么办 */
export function useQaPages<T extends { id: string }, P extends Page<T>>(
  fetchPage: (offset: number, signal: AbortSignal) => Promise<P>, key: string, { pages = 1, onDenied }: { pages?: number; onDenied?: () => void } = {},
) {
  const { expire, say } = useV4();
  /** of：data 是哪个条件下取到的 */
  const [state, setState] = useState<{ of: string; data: P | null; error: string; busy: '' | 'load' | 'more' }>({ of: key, data: null, error: '', busy: 'load' });
  const job = useRef<AbortController | null>(null);
  const latest = useRef({ fetchPage, pages, onDenied, data: state.data });
  latest.current = { fetchPage, pages, onDenied, data: state.data };

  /** keep：取不到时留着现在这一页，只提示一句 */
  const run = useCallback(async (busy: 'load' | 'more', keep: boolean, get: (fetchPage: (offset: number) => Promise<P>) => Promise<P>) => {
    job.current?.abort();
    const mine = new AbortController();
    job.current = mine;
    setState(s => ({ ...s, error: '', busy }));
    const ask = latest.current.fetchPage;
    try {
      const data = await get(offset => ask(offset, mine.signal));
      if (!mine.signal.aborted) setState({ of: key, data, error: '', busy: '' });
    } catch (e) {
      if (mine.signal.aborted) return;
      const status = e instanceof V4Error ? e.status : 0;
      if (status === 401) return expire();
      if (status === 403 && latest.current.onDenied) return latest.current.onDenied();
      // 没有权限（403）的不留旧内容
      const stay = keep && status !== 403;
      if (stay) say(messageOf(e));
      setState(s => (stay ? { ...s, busy: '' } : { of: key, data: null, error: messageOf(e), busy: '' }));
    } finally {
      if (job.current === mine) job.current = null;
    }
  }, [key, expire, say]);

  useEffect(() => {
    void run('load', false, ask => fetchUpTo<T, P>(ask, latest.current.pages));
    return () => job.current?.abort();
  }, [run]);

  /** 现在有几页；还没取到过的，算要恢复的那几页 */
  const loaded = () => (latest.current.data ? Math.max(1, Math.ceil(latest.current.data.rows.length / SIZE)) : latest.current.pages);
  const more = () => run('more', true, async ask => {
    const old = latest.current.data!;
    const next = await ask(old.rows.length);
    const seen = new Set(old.rows.map(r => r.id));
    // 途中有增减，后面的位置就挪了：从头重取，不重也不漏
    if (next.total !== old.total || !next.rows.length || next.rows.some(r => seen.has(r.id))) return fetchUpTo<T, P>(ask, loaded() + 1);
    return { ...old, rows: [...old.rows, ...next.rows] };
  });
  const refresh = async () => { if (!job.current) await run('load', latest.current.data !== null, ask => fetchUpTo<T, P>(ask, loaded())); };
  const setRow = (id: string, row: T) => setState(s => (s.data ? { ...s, data: { ...s.data, rows: s.data.rows.map(r => (r.id === id ? row : r)) } } : s));
  return {
    data: state.data, error: state.error, loading: state.busy !== '', moreBusy: state.busy !== '',
    /** 现在显示的就是这个条件的结果 */
    ready: state.data !== null && state.of === key,
    /** 换了条件，现在显示的还是上一个条件的结果 */
    stale: state.data !== null && state.of !== key,
    reload: refresh, refresh, more, setRow, pages: loaded(),
  };
}

/** 回到这个页面（切标签、切窗口、浏览器从缓存里拿出来）时，先核对登录的还是同一个人，再重新取数 */
export function useWake(onWake: () => void) {
  const { recheck } = useV4();
  const latest = useRef(onWake);
  latest.current = onWake;
  useEffect(() => {
    let gone = false;
    let busy = false;
    // 切回来时 focus 和 visibilitychange 会一起来，只算一次
    const wake = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      const same = await recheck();
      busy = false;
      if (same && !gone) latest.current();
    };
    const back = (e: PageTransitionEvent) => { if (e.persisted) void wake(); };
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', back);
    return () => {
      gone = true;
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', back);
    };
  }, [recheck]);
}

/** 展开了哪几条、滚到哪，都记在 place 里；ready（内容回来了）之后滚回原来的位置，再开始记 */
export function useReading(place: Place, ready: boolean) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    if (!ready) return;
    if (window.scrollY !== place.y) window.scrollTo(0, place.y);
    const keep = () => { place.y = window.scrollY; };
    window.addEventListener('scroll', keep, { passive: true });
    return () => window.removeEventListener('scroll', keep);
  }, [place, ready]);
  const toggle = (id: string) => {
    if (!place.open.delete(id)) place.open.add(id);
    redraw();
  };
  return { open: place.open, toggle };
}
