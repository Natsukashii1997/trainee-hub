// 统一授权入口（PRD 2.3、16）：所有业务命令和查询都先经过 authorize()，第二轮的对象级规则（PRD 下篇 R1）也只加在这里。
// 骨架期只有两条规则：
//   1. 带教（含管理者）可执行全部命令、读取全部数据；
//   2. 管培生只能执行「发起方」含管培生的命令（PRD 4.2），且只能针对与本人相关的对象；
//      查询只返回本人的数据、本人参与的项目和全员可见的内容。

export const BOT_SCOPES = ['context:read', 'qa:write', 'receipts:write'] as const;
export type BotScope = (typeof BOT_SCOPES)[number];

/** 机器人认证后附带的权限上下文（PRD 第 14、15.5 节） */
export interface BotContext {
  clientId: string;
  clientKey: string;
  scopes: BotScope[];
  /** 允许读写的成员编号；null 表示不限成员 */
  memberIds: string[] | null;
}

export interface Actor {
  id: string;
  name: string;
  role: 'trainee' | 'mentor';
  isAdmin: boolean;
  bot?: BotContext;
}

/** PRD 4.2 的业务命令 */
export const COMMANDS = {
  C01: '创建项目', C02: '确认立项', C03: '新建里程碑', C04: '开始里程碑', C05: '调整截止',
  C06: '提交成果', C07: '修改再交', C08: '评审', C09: '处理下一步行动', C10: '标记受阻',
  C11: '响应受阻', C12: '解除受阻', C13: '取消里程碑', C14: '填写项目结论', C15: '确认结项',
  C16: '提炼能力证据', C17: '指定或更换带教', C18: '维护能力项', C19: '补记业务验证',
  // PRD v2.1 D 阶段机器人接口最小版（issue #17）
  C23: '写入答疑记录', C26: '记录送达',
  // PRD v3.0 总纲 7.2 第一阶段新增
  C40: '验证反馈',
} as const;
export type CommandId = keyof typeof COMMANDS;

/** 机器人接口最小版允许执行的命令及所需权限范围（PRD 14、15.5） */
export const BOT_COMMAND_SCOPES: Partial<Record<CommandId, BotScope>> = {
  C23: 'qa:write',
  C26: 'receipts:write',
};

/** 「发起方」列里含管培生（含项目成员、主责管培生、行动负责人）的命令 */
const TRAINEE_COMMANDS = new Set<CommandId>(['C01', 'C03', 'C04', 'C06', 'C07', 'C09', 'C10', 'C12', 'C14', 'C19']);

/** PRD 4.2 发起方仅限机器人的命令（不能经网页带教会话绕过来源鉴权与回执权限） */
export const BOT_ONLY_COMMANDS = new Set<CommandId>(['C26']);

/** 关联对象的成员访问约束：项目/里程碑命中任一授权成员即可（any），个人对象如培养节点须全部命中（all） */
export interface ObjectScope {
  traineeIds: string[];
  mode: 'any' | 'all';
  label?: string;
}

export type Access =
  /** 执行业务命令；traineeIds 是这个对象相关的管培生（如项目成员、任务所属人），新建时可不传；relatedScopes 校验关联对象的访问权 */
  | { kind: 'command'; command: CommandId; traineeIds?: string[]; relatedScopes?: ObjectScope[] }
  /** 读某位或某几位管培生的个人数据；不传 traineeIds 表示全员可见的内容；mentorOnly 表示只给带教看的内容（如决策看板）；botScope 标明机器人读取所需的权限范围 */
  | { kind: 'read'; traineeIds?: string[]; mentorOnly?: boolean; botScope?: BotScope }
  /** 管理区专属操作（如工作日日历增删改、签发/吊销机器人密钥，PRD 15.2）：必须有管理权限（isAdmin = true） */
  | { kind: 'admin'; action?: string };

export type Decision = { ok: true } | { ok: false; status: 401 | 403; reason: string };

const deny = (status: 401 | 403, reason: string): Decision => ({ ok: false, status, reason });

/** 唯一的授权判断 */
export function authorize(actor: Actor | null, access: Access): Decision {
  if (!actor) return deny(401, '未登录');
  if (access.kind === 'admin') {
    if (actor.bot) return deny(403, '机器人不能执行管理操作');
    if (!actor.isAdmin) return deny(403, access.action ? `只有管理员可以${access.action}` : '需要管理员权限');
    return { ok: true };
  }
  if (actor.bot) {
    const { scopes, memberIds } = actor.bot;
    const memberAllowed = memberIds === null || !access.traineeIds || access.traineeIds.every(id => memberIds.includes(id));
    if (access.kind === 'command') {
      const needScope = BOT_COMMAND_SCOPES[access.command];
      if (!needScope) return deny(403, `机器人不能执行「${COMMANDS[access.command]}」`);
      if (!scopes.includes(needScope)) return deny(403, `机器人密钥缺少权限「${needScope}」`);
      if (!memberAllowed) return deny(403, '机器人密钥无权操作该成员的数据');
      if (memberIds !== null && access.relatedScopes?.length) {
        for (const rel of access.relatedScopes) {
          const ok = rel.mode === 'any'
            ? rel.traineeIds.some(id => memberIds.includes(id))
            : rel.traineeIds.length > 0 && rel.traineeIds.every(id => memberIds.includes(id));
          if (!ok) return deny(403, `机器人密钥无权操作该${rel.label ?? '关联对象'}的数据`);
        }
      }
      return { ok: true };
    }
    if (!access.botScope) return deny(403, '机器人不能访问该查询');
    if (!scopes.includes(access.botScope)) return deny(403, `机器人密钥缺少权限「${access.botScope}」`);
    if (!memberAllowed) return deny(403, '机器人密钥无权查看该成员的数据');
    return { ok: true };
  }
  if (access.kind === 'command' && BOT_ONLY_COMMANDS.has(access.command)) {
    return deny(403, `「${COMMANDS[access.command]}」只能由已授权的机器人接口调用`);
  }
  if (actor.role === 'mentor') return { ok: true };

  const related = !access.traineeIds || access.traineeIds.includes(actor.id);
  if (access.kind === 'command') {
    if (!TRAINEE_COMMANDS.has(access.command)) return deny(403, `管培生不能执行「${COMMANDS[access.command]}」`);
    if (!related) return deny(403, '只能操作与自己相关的对象');
    return { ok: true };
  }
  if (access.mentorOnly) return deny(403, '只有带教能查看');
  if (!related) return deny(403, '只能查看自己的数据');
  return { ok: true };
}

/** 查询层用：返回只能看哪位管培生的数据；null 表示不限（带教） */
export function readScope(actor: Actor): string | null {
  return actor.role === 'mentor' ? null : actor.id;
}
