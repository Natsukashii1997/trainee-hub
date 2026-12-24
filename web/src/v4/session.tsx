// v4 登录状态、一句话提示和取数（issue #114）。只管 /v4 下的页面，和 v3 的 SessionProvider 互不相干。
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchMe, logout, type Me, messageOf, type Page, V4Error } from './api';

/** left：自己点的退出。下一个登录的可能是别人，不送回上一个人的页面 */
type Session = { status: 'loading' | 'in' | 'anon' | 'error'; me: Me | null; error: string; left?: boolean };
interface Ctx extends Session {
  refresh: () => Promise<void>;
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

  const refresh = useCallback(async () => {
    try {
      setSession({ status: 'in', me: await fetchMe(), error: '' });
    } catch (e) {
      setSession(e instanceof V4Error && e.status === 401 ? ANON : { status: 'error', me: null, error: messageOf(e) });
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const expire = useCallback(() => setSession(ANON), []);
  const say = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setNotice(message);
    timer.current = window.setTimeout(() => setNotice(''), 4000);
  }, []);
  const signOut = useCallback(async () => {
    try {
      await logout();
      forgetReturn();
      setSession({ ...ANON, left: true });
    } catch (e) {
      say(`没退出成功：${messageOf(e)}`);
    }
  }, [say]);

  return (
    <SessionContext.Provider value={{ ...session, refresh, expire, signOut, say }}>
      {children}
      <p className={`v4-notice${notice ? ' on' : ''}`} role="status">{notice}</p>
    </SessionContext.Provider>
  );
}

/** 进页面取数：换条件时丢掉旧结果的迟到响应；登录过期回首页 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const { expire } = useV4();
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  const turn = useRef(0);
  const run = useCallback(async () => {
    const mine = ++turn.current;
    setState(s => ({ ...s, error: '', loading: true }));
    try {
      const data = await load();
      if (mine === turn.current) setState({ data, error: '', loading: false });
    } catch (e) {
      if (mine !== turn.current) return;
      if (e instanceof V4Error && e.status === 401) return expire();
      setState({ data: null, error: messageOf(e), loading: false });
    }
    // load 每次渲染都是新函数，按调用方给的条件判断要不要重取
  }, deps);
  useEffect(() => {
    void run();
    return () => { turn.current++; };
  }, [run]);
  const setData = useCallback((change: (old: T) => T) => setState(s => (s.data === null ? s : { ...s, data: change(s.data) })), []);
  return { ...state, reload: run, setData };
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
