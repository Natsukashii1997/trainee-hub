// Mac 上的定时脚本联网用的公共部分（export-projects.mjs、push-covers.mjs）。
import { execFileSync } from 'node:child_process';
import http from 'node:http';

/** 定时任务里没有终端的代理变量（全局坑 G-19），直连 github.com 又时断时续：跟着系统设置里的代理走 */
export function followSystemProxy() {
  let set;
  try {
    set = execFileSync('/usr/sbin/scutil', ['--proxy'], { encoding: 'utf8' });
  } catch {
    return; // 不是 Mac
  }
  const of = key => set.match(new RegExp(`\\b${key} : (\\S+)`))?.[1];
  if (of('HTTPSEnable') === '1') http.setGlobalProxyFromEnv?.({ HTTPS_PROXY: `http://${of('HTTPSProxy')}:${of('HTTPSPort')}` });
}
/** 网站图标的地址是别人网页里写的，不让它指到本机的服务上：每跳一步都要是 https */
export async function get(url, hops = 5) {
  if (!url.startsWith('https://')) throw new Error(`不是 https：${url}`);
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(25_000), headers: { 'user-agent': 'Mozilla/5.0' } });
  const to = res.status > 300 && res.status < 400 && res.headers.get('location');
  if (to && hops) return get(new URL(to, url).href, hops - 1);
  if (!res.ok) throw new Error(`${url} 返回 ${res.status}`);
  return res;
}
