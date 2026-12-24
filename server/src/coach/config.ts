// 机械邪龙兽-Coach 的本机配置（issue #160）。接入说明：docs/机械邪龙兽接入.md。
// 飞书凭据只从 CC Connect 的配置里现读，不另存一份，也不进日志。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { obj, str, type AppCredentials } from '../v4/feishuApp.ts';

export interface CoachConfig {
  home: string;
  /** CC Connect 里的项目名和配置文件 */
  project: string;
  ccConfig: string;
  /** 负责人（常浩）的 open_id，和他跟机器人的私聊会话。两个都对上才算本人私聊 */
  owner: string;
  ownerChat: string;
  spaceId: string;
  /** 连同下级都不收的目录 */
  skip: string[];
  /** 单独不收的节点（工作台、仪表盘这类不是知识的） */
  exclude: string[];
  /** 配了地址和密钥才往平台写问答、收录 */
  platform: { url: string; key: string } | null;
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

export function loadConfig(home: string): CoachConfig {
  const c = obj(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')));
  const need = (key: string) => {
    const v = str(c[key]);
    if (!v) throw new Error(`config.json 缺 ${key}`);
    return v;
  };
  const p = obj(c.platform);
  return {
    home, project: need('project'), ccConfig: need('ccConfig'), owner: need('owner'), ownerChat: need('ownerChat'), spaceId: need('spaceId'),
    skip: list(c.skip), exclude: list(c.exclude),
    platform: str(p.url) && str(p.key) ? { url: str(p.url), key: str(p.key) } : null,
  };
}

/** 从 CC Connect 的 config.toml 里取某个项目的飞书应用凭据。只认这一种写法，认不出就报错，不猜 */
export function readCredentials(toml: string, project: string): AppCredentials {
  const blocks = toml.split(/^\s*\[\[projects\]\]\s*$/m).slice(1);
  const mine = blocks.filter(b => /^\s*name\s*=\s*"([^"]*)"/m.exec(b)?.[1] === project);
  if (mine.length !== 1) throw new Error(`CC Connect 配置里找不到唯一的项目 ${project}`);
  const value = (key: string) => new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']+)["']`, 'm').exec(mine[0])?.[1] ?? '';
  const appId = value('app_id');
  const appSecret = value('app_secret');
  if (!appId || !appSecret) throw new Error(`CC Connect 配置里的项目 ${project} 没有飞书应用凭据`);
  return { appId, appSecret };
}

export const credentialsOf = (c: CoachConfig) => readCredentials(readFileSync(c.ccConfig, 'utf8'), c.project);
