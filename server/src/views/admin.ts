// 管理区的查询（v3.0 第 7 页 M1「成员与带教关系」，issue #48）：只给管理者（PRD 2.1、4.2 C17）。
// 带教关系是带教信息的唯一来源（PRD 2.4），这里直接读 mentorship，不存副本；状态按北京时间今天、用 mentor.ts 的 effectiveSql 推出
// （换带教当天旧关系已不生效，显示为已结束）。
import type { Actor } from '../authorize.ts';
import { effectiveSql } from '../mentor.ts';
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
            case when m.start_date > ${TODAY} then 'future' when ${effectiveSql('m')} then 'active' else 'ended' end as state
     from mentorship m join app_user mu on mu.id = m.mentor_id join app_user tu on tu.id = m.trainee_id
     left join personal_module s on s.id = m.station_id left join module md on md.id = s.module_id
     left join project p on p.id = m.project_id
     order by case m.scope when 'all' then 0 when 'station' then 1 else 2 end, s.no nulls first, p.name nulls first, m.start_date desc, m.created_at desc, m.id`);
  const stations = await q<{ userId: string; id: string; no: number; name: string; startDate: string; endDate: string }>(db,
    `select p.user_id as "userId", s.id, s.no, md.name, to_char(s.start_date, 'YYYY-MM-DD') as "startDate", to_char(s.end_date, 'YYYY-MM-DD') as "endDate"
     from personal_module s join personal_path p on p.id = s.path_id join module md on md.id = s.module_id order by s.no`);
  // 项目带教只按主责管培生的项目带教关系推出评审人（mentor.ts projectMentor），页面要据此说明普通成员的项目带教不改派评审
  const projects = await q<{ traineeId: string; id: string; name: string; status: string; role: 'lead' | 'member'; leadName: string | null }>(db,
    `select pm.trainee_id as "traineeId", p.id, p.name, p.status, pm.role,
            (select u.name from project_member l join app_user u on u.id = l.trainee_id where l.project_id = p.id and l.role = 'lead') as "leadName"
     from project_member pm join project p on p.id = pm.project_id order by p.created_at, p.id`);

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
