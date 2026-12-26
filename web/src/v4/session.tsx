// v4 登录状态、一句话提示和取数（issue #114）。只管 /v4 下的页面，和 v3 的 SessionProvider 互不相干。
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchMe, fetchQa, logout, type Me, messageOf, type Page, V4Error } from './api';

/** left：自己点的退出。下一个登录的可能是别人，不送回上一个人的页面 */
type Session = {
  status: 'loading' | 'in' | 'anon' | 'error'; me: Me | null; error: string; left?: boolean;
  /** 能不能看 FAQ 的精选：只认问答接口给的结果，没问过是 undefined，跟着这次登录走 */
  canReview?: boolean;
};
/** 一条浏览记录看到哪了：加载了几页、展开了哪几条、滚到哪。只记编号，不留问答内容 */
export interface Place { pages: number; open: Set<string>; y: number }
interface Ctx extends Session {
  refresh: () => Promise<void>;
  /** 核对还是不是同一个人登录着；换了人或过期就转过去，返回 false */
  recheck: () => Promise<boolean>;
  learnReview: (can: boolean) => void;
  /** 还不知道能不能看精选时，向问答接口问一次 */
  askReview: () => Promise<void>;
  /** 这一条浏览记录上次看到哪，没有就从头 */
  placeOf: (key: string) => Place;
  /** 取数时发现登录过期：转成未登录，由门口送回首页 */
  expire: () => void;
  signOut: () => Promise<void>;
  /** 页面底部弹一句话 */
  say: (message: string) => void;
}
const SessionContext = createContext<Ctx | null>(null);
export const useV4 = () => useContext(SessionContext)!;

export const HOME = '/v4';
/** 登录后要回到的页面；只认站内 v4 地址，没记就是首页 */
const RETURN_KEY = 'v4.return';
export const rememberReturn = (path: string) => sessionStorage.setItem(RETURN_KEY, path);
export const forgetReturn = () => sessionStorage.removeItem(RETURN_KEY);
export function returnPath(): string {
  const p = sessionStorage.getItem(RETURN_KEY) ?? '';
  return p.startsWith('/v4/') && !p.startsWith('/v4/login') ? p : HOME;
}

const ANON: Session = { status: 'anon', me: null, error: '' };

export function V4Provider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading', me: null, error: '' });
  const [notice, setNotice] = useState('');
  const timer = useRef(0);
  const who = useRef<string | null>(null);
  /** 每换一次登录状态加一；比它早发出去的核对，回来了也不算 */
  const turn = useRef(0);
  const places = useRef(new Map<string, Place>());
  const asking = useRef<Promise<void> | null>(null);

  /** 登录状态只从这里改：换了人，上一个人的权限结果和看到哪一起清掉 */
  const enter = useCallback((next: Session) => {
    turn.current++;
    const id = next.me?.id ?? null;
    const same = id !== null && id === who.current;
    if (!same) { places.current.clear(); asking.current = null; }
    who.current = id;
    setSession(old => (same ? { ...next, canReview: old.canReview } : next));
  }, []);
  const refresh = useCallback(async () => {
    try {
      enter({ status: 'in', me: await fetchMe(), error: '' });
    } catch (e) {
      enter(e instanceof V4Error && e.status === 401 ? ANON : { status: 'error', me: null, error: messageOf(e) });
    }
  }, [enter]);
  /** 现在登录的是谁：同时要问的合成一次 */
  const looking = useRef<Promise<Me> | null>(null);
  const look = useCallback(() => looking.current ??= fetchMe().finally(() => { looking.current = null; }), []);
  const checking = useRef<Promise<boolean> | null>(null);
  const recheck = useCallback(() => {
    const before = who.current;
    const mine = turn.current;
    return checking.current ??= look().then(
      me => { if (mine === turn.current) enter({ status: 'in', me, error: '' }); },
      // 没连上不算换人，接着取数时会报错
      e => { if (mine === turn.current && e instanceof V4Error && e.status === 401) enter(ANON); },
    ).then(() => who.current === before && before !== null).finally(() => { checking.current = null; });
  }, [enter, look]);
  // 能看精选的人切回任何一页，都先确认还是他；不是就收起入口。只收权限不换页，免得别的页面填到一半的内容丢了
  const { canReview } = session;
  useEffect(() => {
    if (!canReview) return;
    const forget = () => setSession(s => ({ ...s, canReview: undefined }));
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      look().then(me => { if (me.id !== who.current) forget(); }, e => { if (e instanceof V4Error && e.status === 401) forget(); });
    };
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { window.removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake); };
  }, [canReview, look]);
  const learnReview = useCallback((can: boolean) => setSession(s => (s.status === 'in' && s.canReview !== can ? { ...s, canReview: can } : s)), []);
  const askReview = useCallback(() => {
    const before = who.current;
    if (asking.current) return asking.current;
    const job: Promise<void> = fetchQa('', 0)
      .then(r => { if (who.current === before) learnReview(r.canReviewCoach); })
      .finally(() => { if (asking.current === job) asking.current = null; });
    return asking.current = job;
  }, [learnReview]);
  const placeOf = useCallback((key: string) => {
    const old = places.current.get(key);
    if (old) return old;
    const place: Place = { pages: 1, open: new Set(), y: 0 };
    places.current.set(key, place);
    return place;
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const expire = useCallback(() => enter(ANON), [enter]);
  const say = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setNotice(message);
    timer.current = window.setTimeout(() => setNotice(''), 4000);
  }, []);
  const signOut = useCallback(async () => {
    try {
      await logout();
      forgetReturn();
      enter({ ...ANON, left: true });
    } catch (e) {
      say(`没退出成功：${messageOf(e)}`);
    }
  }, [enter, say]);

  return (
    <SessionContext.Provider value={{ ...session, refresh, recheck, learnReview, askReview, placeOf, expire, signOut, say }}>
      {children}
      <p className={`v4-notice${notice ? ' on' : ''}`} role="status">{notice}</p>
    </SessionContext.Provider>
  );
}

/** 进页面取数：换条件时丢掉旧结果的迟到响应；登录过期回首页 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const { expire } = useV4();
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean; stale: boolean }>({ data: null, error: '', loading: true, stale: false });
  const turn = useRef(0);
  /** moved：换了条件。结果回来之前，现在显示的就是上一个条件的（stale） */
  const run = useCallback(async (moved: boolean) => {
    const mine = ++turn.current;
    setState(s => ({ ...s, error: '', loading: true, stale: s.stale || (moved && s.data !== null) }));
    try {
      const data = await load();
      if (mine === turn.current) setState({ data, error: '', loading: false, stale: false });
    } catch (e) {
      if (mine !== turn.current) return;
      if (e instanceof V4Error && e.status === 401) return expire();
      setState({ data: null, error: messageOf(e), loading: false, stale: false });
    }
    // load 每次渲染都是新函数，按调用方给的条件判断要不要重取
  }, deps);
  useEffect(() => {
    void run(true);
    return () => { turn.current++; };
  }, [run]);
  const reload = useCallback(() => run(false), [run]);
  const setData = useCallback((change: (old: T) => T) => setState(s => (s.data === null ? s : { ...s, data: change(s.data) })), []);
  return { ...state, reload, setData };
}

/** 点按钮做一件事：做的时候不能再点；失败弹原因。登录过期不跳走，免得填到一半的内容丢了 */
export function useAct() {
  const { say } = useV4();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const act = useCallback(async (job: () => Promise<string | void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const done = await job();
      if (done) say(done);
    } catch (e) {
      say(e instanceof V4Error && e.status === 401 ? '登录已过期：在新标签页重新登录后，回来再点一次' : messageOf(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [say]);
  return { busy, act };
}

/** 能「加载更多」的列表：换条件从头取；取下一页的途中换了条件，迟到的那页丢掉 */
export function usePages<T extends { id: string }, P extends Page<T> = Page<T>>(fetchPage: (offset: number) => Promise<P & Page<T>>, deps: string[]) {
  const load = useLoad(() => fetchPage(0), deps);
  const { busy, act } = useAct();
  const key = JSON.stringify(deps);
  const latest = useRef(key);
  latest.current = key;
  const { data, setData } = load;
  const more = () => act(async () => {
    const next = await fetchPage(data!.rows.length);
    if (latest.current !== key) return;
    setData(old => {
      // 途中有人新上架，后面的会往后挪一位，去掉重复的
      const seen = new Set(old.rows.map(r => r.id));
      const rows = [...old.rows, ...next.rows.filter(r => !seen.has(r.id))];
      return { ...old, rows, total: next.rows.length ? next.total : rows.length };
    });
  });
  const setRow = (id: string, change: Partial<T>) => setData(old => ({ ...old, rows: old.rows.map(r => (r.id === id ? { ...r, ...change } : r)) }));
  return { ...load, more, moreBusy: busy || load.loading, setRow };
}
