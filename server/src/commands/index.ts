// 业务命令的执行器（PRD 4.1）：所有写入都经这里。每条命令依次做：
//   1. 调用来源与命令级粗粒度授权（非机器人先校验，机器人在事务内复核密钥后立即校验），不让无权调用方靠 403/404 探测记录是否存在；
//   2. prepare：校验输入、锁住并读出目标对象，算出这个对象相关的管培生；
//   3. 统一授权入口 authorize() 做对象级校验（不通过就什么都不写）；
//   4. 前置条件（PRD 4.5；不满足返回中文原因，状态不变、不写事件）；
//   5. apply：写业务对象；
//   6. 写事件日志（只追加，事件类型 = 命令编号）。
// 新命令只需在 HANDLERS 里登记一个 Handler，不要绕过执行器直接写库。
import type pg from 'pg';
import { type Actor, authorize, type CommandId, COMMANDS } from '../authorize.ts';
import { verifyBotInTx } from '../bot.ts';
import { CommandError, type Handler } from './kit.ts';
import { blockerHandlers } from './blocker.ts';
import { conclusionHandlers } from './conclusion.ts';
import { growthHandlers } from './growth.ts';
import { projectHandlers } from './project.ts';
import { qaHandlers } from './qa.ts';
import { reviewHandlers } from './review.ts';

export { CommandError } from './kit.ts';

const HANDLERS: Partial<Record<CommandId, Handler>> = { ...projectHandlers, ...reviewHandlers, ...blockerHandlers, ...conclusionHandlers, ...growthHandlers, ...qaHandlers };

export const isCommandId = (id: string): id is CommandId => Object.hasOwn(COMMANDS, id);

/** 执行一条业务命令；失败时抛 CommandError（或数据库错误），事务回滚，什么都不写 */
export async function runCommand(pool: pg.Pool, actor: Actor | null, command: CommandId, input: Record<string, unknown>, source: 'web' | 'bot' = 'web'): Promise<unknown> {
  const handler = HANDLERS[command];
  if (!handler) throw new CommandError(404, `命令「${COMMANDS[command]}」还没有实现`);
  if (!actor) throw new CommandError(401, '未登录');
  if (!actor.bot) {
    const preGate = authorize(actor, { kind: 'command', command });
    if (!preGate.ok) throw new CommandError(preGate.status, preGate.reason);
  }
  const effectiveSource = actor.bot ? 'bot' : source;
  const tx = await pool.connect();
  try {
    await tx.query('begin');
    if (actor.bot) {
      await verifyBotInTx(tx, actor);
      const preGate = authorize(actor, { kind: 'command', command });
      if (!preGate.ok) throw new CommandError(preGate.status, preGate.reason);
    }
    const prepared = await handler(tx, actor, input);
    const gate = authorize(actor, { kind: 'command', command, traineeIds: prepared.traineeIds, relatedScopes: prepared.relatedScopes });
    if (!gate.ok) throw new CommandError(gate.status, gate.reason);
    const unmet = prepared.precondition?.();
    if (unmet) throw new CommandError(409, unmet);
    const { result, events } = await prepared.apply();
    for (const e of events) {
      const payload = actor.bot
        ? { ...(e.payload ?? {}), botClientId: actor.bot.clientId, botClientKey: actor.bot.clientKey }
        : (e.payload ?? {});
      await tx.query(
        'insert into event_log (type, subject_type, subject_id, person_id, project_id, actor_id, source, visibility, payload) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [e.type ?? command, e.subjectType, e.subjectId, e.personId ?? null, e.projectId ?? null, actor.id, effectiveSource, e.visibility ?? null, JSON.stringify(payload)],
      );
    }
    await tx.query('commit');
    return result;
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}
