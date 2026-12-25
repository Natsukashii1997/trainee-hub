// 同一规则用于离开本机之前和网站收到之后。命中隐私条件的记录不发给普通成员、知识整理或公开检索。
export const EMOJI = ['THUMBSUP', 'HEART', 'Hundred', 'OK'] as const;
export const privateText = /薪酬|工资单|身份证|考核结果|绩效打分|客户隐私|个人评价|家庭住址|我的密码|密钥|不[要用]记录|别记|不要收录|不要公开|保密|只给我看|私密|验证码|已隐去|(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const secrets = [
  /(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}\b/g, /(?<!\d)\d{17}[\dXx](?!\d)/g,
  /(?:sk-[\w-]{12,}|gh[pousr]_\w{12,}|AKIA[0-9A-Z]{16}|th_agent_[\w-]{20,})/g,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  /(?:bearer\s+|(?:app[_ -]?secret|(?:user_|tenant_)?access[_ -]?token|password|密码|验证码|密钥)\s*[=：:是]\s*)[^\s,;，。；]+/gi,
  /(?<![a-zA-Z0-9])(?:ou|on|oc|om|cli)_[\w-]+/g, /<at\b.*?<\/at>/gis,
];
export function scrubQa(value: string) {
  return secrets.reduce((v, re) => v.replace(re, '（已隐去）'), value.replaceAll('\0','').toWellFormed()).trim();
}
export function protectText(value: string, name: string) {
  const v = scrubQa(value);
  return name && name.length >= 2 ? v.replaceAll(name, '（提问人）') : v;
}
export function safeLinks(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  const unique = new Map<string, { title: string; url: string }>();
  for (const x of raw) {
    if (!x || typeof x.url !== 'string' || typeof x.title !== 'string' || x.url.length > 2000 ||
        !/^https:\/\/[a-zA-Z0-9.-]+\.(?:feishu\.cn|larksuite\.com)\/(?:wiki|docx?|sheets|base|file|slides)\/[A-Za-z0-9_-]+\/?$/.test(x.url)) continue;
    if (scrubQa(x.url) !== x.url) continue;
    const url = x.url.replace(/\/$/, '');
    if (!unique.has(url)) unique.set(url, { title: scrubQa(x.title) || '原文', url });
  }
  return [...unique.values()];
}
