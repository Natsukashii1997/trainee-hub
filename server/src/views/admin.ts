// 管理区的查询（v3.0 第 7 页 M1「成员与带教关系」，issue #48）：只给管理者（PRD 2.1、4.2 C17）。
// 带教关系是带教信息的唯一来源（PRD 2.4），这里直接读 mentorship，不存副本；状态按北京时间今天推出。
import type { Actor } from '../authorize.ts';
import { currentStation, type Db, need, q, TODAY } from './shared.ts';

export type RelationState = 'active' | 'future' | 'ended';

export interface Relation {
  id: string;
  mentorId: string; mentorName: string;
  traineeId: string; traineeName: string;
  scope: 'all' | 'station' | 'project';
  stationId: string | null; stationName: string | null;
  projectId: string | null; projectName: string | null;
  startDate: string; endDate: string | null;
  state: RelationState;
}

// 换带教当天，旧关系的结束日 = 新关系的开始日，按 mentor.ts 两条都算生效、取较晚开始的那条；页面上旧的那条直接显示为已结束
const SUCCESSOR = `select 1 from mentorship n where n.id <> m.id and n.trainee_id = m.trainee_id and n.scope = m.scope
  and n.station_id is not distinct from m.station_id and n.project_id is not distinct from m.project_id and n.start_date = m.end_date`;

/** 成员列表（角色、管理权限、期次、当前站）、每人的带教关系（范围、起止），以及指定带教时可选的带教、站、项目 */
export async function members(db: Db, actor: Actor) {
  need(actor, { adminOnly: true });
  const today = (await q<{ d: string }>(db, `select to_char(${TODAY}, 'YYYY-MM-DD') as d`))[0].d;
  const users = await q<{ id: string; name: string; role: 'trainee' | 'mentor'; isAdmin: boolean; cohort: string | null; joinedOn: string | null }>(db,
    `select u.id, u.name, u.role, u.is_admin as "isAdmin", c.name as cohort, to_char(u.joined_on, 'YYYY-MM-DD') as "joinedOn"
     from app_user u left join cohort c on c.id = u.cohort_id
     where u.stopped_at is null order by case u.role when 'trainee' then 0 else 1 end, u.name, u.id`);
  const relations = await q<Relation>(db,
    `select m.id, m.mentor_id as "mentorId", mu.name as "mentorName", m.trainee_id as "traineeId", tu.name as "traineeName", m.scope,
            m.station_id as "stationId", md.name as "stationName", m.project_id as "projectId", p.name as "projectName",
            to_char(m.start_date, 'YYYY-MM-DD') as "startDate", to_char(m.end_date, 'YYYY-MM-DD') as "endDate",
            case when m.end_date < ${TODAY} or (m.end_date <= ${TODAY} and exists (${SUCCESSOR})) then 'ended'
                 when m.start_date > ${TODAY} then 'future' else 'active' end as state
     from mentorship m join app_user mu on mu.id = m.mentor_id join app_user tu on tu.id = m.trainee_id
     left join personal_module s on s.id = m.station_id left join module md on md.id = s.module_id
     left join project p on p.id = m.project_id
     order by case m.scope when 'all' then 0 when 'station' then 1 else 2 end, s.no nulls first, p.name nulls first, m.start_date desc, m.created_at desc, m.id`);
  const stations = await q<{ userId: string; id: string; no: number; name: string; startDate: string; endDate: string }>(db,
    `select p.user_id as "userId", s.id, s.no, md.name, to_char(s.start_date, 'YYYY-MM-DD') as "startDate", to_char(s.end_date, 'YYYY-MM-DD') as "endDate"
     from personal_module s join personal_path p on p.id = s.path_id join module md on md.id = s.module_id order by s.no`);
  const projects = await q<{ traineeId: string; id: string; name: string; status: string }>(db,
    `select pm.trainee_id as "traineeId", p.id, p.name, p.status from project_member pm join project p on p.id = pm.project_id order by p.created_at, p.id`);

  const list = [];
  for (const u of users) {
    if (u.role === 'trainee') {
      const st = await currentStation(db, u.id);
      list.push({
        ...u,
        station: st && { id: st.id, name: st.module, no: st.no },
        relations: relations.filter(r => r.traineeId === u.id),
        stations: stations.filter(s => s.userId === u.id).map(({ userId: _, ...s }) => s),
        projects: projects.filter(p => p.traineeId === u.id).map(({ traineeId: _, ...p }) => p),
      });
    } else {
      // 带教这一行列出他正在带（或已排好、将开始）的关系；已结束的在管培生那边看
      list.push({ ...u, station: null, relations: relations.filter(r => r.mentorId === u.id && r.state !== 'ended'), stations: [], projects: [] });
    }
  }
  return {
    today,
    mentors: users.filter(u => u.role === 'mentor').map(u => ({ id: u.id, name: u.name, isAdmin: u.isAdmin })),
    members: list,
  };
}
