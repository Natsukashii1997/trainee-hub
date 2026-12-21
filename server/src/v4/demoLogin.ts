// v4.0 测试身份（issue #114）：真实飞书应用配好之前，本机用它走通登录、上传、取用。
// 只在演示模式（TRAINEE_HUB_DEMO=1，只能监听本机，见 ../demo.ts）下能登录；非演示模式下已有的测试会话也不认（session.ts 的 memberOfSession）。
import type pg from 'pg';
import { createSession, DEMO_TENANT, upsertMember } from './session.ts';

export const DEMO_MEMBERS = [
  { key: 'lin', name: '林夏', isAdmin: false },
  { key: 'xu', name: '许诺', isAdmin: false },
  { key: 'zhou', name: '周颖', isAdmin: true },
] as const;

/** 用测试身份登录，返回会话令牌；没有这个身份或已停用返回 null */
export async function demoSession(pool: pg.Pool, key: unknown): Promise<string | null> {
  const who = DEMO_MEMBERS.find(m => m.key === key);
  if (!who) return null;
  const member = await upsertMember(pool, { openId: `demo_${who.key}`, unionId: null, tenantKey: DEMO_TENANT, name: who.name, avatarUrl: null }, who.isAdmin);
  return member && createSession(pool, member.id);
}
