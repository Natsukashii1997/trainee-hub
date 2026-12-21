import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function getDataRoot(env = process.env) {
  return env.TRAINEE_HUB_HOME ?? path.join(os.homedir(), 'Library/Application Support/trainee-hub');
}

export function getEnvFile(env = process.env) {
  return path.join(getDataRoot(env), 'db.env');
}

/** 读取本机 db.env；缺失文件按空配置处理。 */
export function readDbEnv(env = process.env) {
  return readEnvFile(getEnvFile(env));
}

/** 读取本机 feishu.env（飞书登录的配置，见 docs/飞书登录.md）；只取 FEISHU_ 开头的几项，缺失文件按空配置处理。 */
export function readFeishuEnv(env = process.env) {
  const all = readEnvFile(path.join(getDataRoot(env), 'feishu.env'));
  return Object.fromEntries(Object.entries(all).filter(([key]) => key.startsWith('FEISHU_')));
}

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').filter(line => line.includes('=')).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));
}

/** 从本机 db.env 读取纯数字实例标识号；无效时返回 null。 */
export function readSystemIdentifier(env = process.env) {
  const value = readDbEnv(env).TRAINEE_HUB_PG_SYSTEM_ID;
  return typeof value === 'string' && /^\d+$/.test(value) ? value : null;
}
