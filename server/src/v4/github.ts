// Skill 的 GitHub 来源（issue #158）：只认 github.com 的仓库地址，整理成统一写法。
// 服务器在大陆连不上 GitHub，不查仓库在不在，也不代下载。前端 web/src/v4/cover.ts 的 parseGithubUrl 是同一套规则。

/** 站内功能页，不是仓库 */
const NOT_OWNER = new Set(['about', 'apps', 'collections', 'enterprise', 'explore', 'features', 'login', 'marketplace', 'notifications', 'orgs', 'pricing', 'search', 'settings', 'sponsors', 'topics', 'trending', 'users']);

/** 合格返回 https://github.com/作者/仓库，指到子目录的保留 /tree/…、/blob/…；不合格返回 null */
export function githubUrlOf(raw: string): string | null {
  const s = raw.trim();
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?github\.com$/.test(u.hostname) || u.port || u.username || u.password) return null;
  const [owner = '', name = '', kind, ...rest] = u.pathname.split('/').filter(Boolean);
  const repo = name.replace(/\.git$/, '');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) || NOT_OWNER.has(owner.toLowerCase())) return null;
  if (!/^[\w.-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) return null;
  const inside = (kind === 'tree' || kind === 'blob') && rest.length ? `/${[kind, ...rest].join('/')}` : '';
  const url = `https://github.com/${owner}/${repo}${inside}`;
  return url.length <= 500 ? url : null;
}
