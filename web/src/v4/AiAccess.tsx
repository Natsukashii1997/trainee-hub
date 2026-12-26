// 管理页的「AI 接入」（PRD v4.0 第 11 节，issue #132）：默认执行方、功能清单、对外开放、数据对象。改了下一次调用就生效。
import { fmtDateTime } from '../lib/time';
import { type AiAdmin, type AiFeature, type Executor, EXECUTOR_TEXT, fetchAiAdmin, saveAi } from './api';
import { Loaded } from './parts';
import { useAct, useLoad } from './session';
import { Segmented } from './shell';

const EXECUTORS: Executor[] = ['claude', 'codex'];
const FEATURES: Record<AiFeature, { name: string; reads: string; writes: string }> = {
  skill_info: { name: 'Skill 使用说明和标签', reads: '上传包里的 SKILL.md、文件列表、脚本依赖', writes: '「发新版本」表单，作者确认后保存' },
  prompt_vars: { name: 'Prompt 变量建议', reads: 'Prompt 正文', writes: '「发新版本」表单，作者确认后保存' },
  classify: { name: '用途标签归类', reads: '上传时填的标题、介绍、正文，Prompt 一起写标题、介绍、标占位；Skill 读 SKILL.md、文件列表或 GitHub 仓库名', writes: '上传表单，作者看过再发布' },
  batch: { name: '批量上传起标题和归类', reads: '拆开的每条 Prompt 的标题和正文开头', writes: '批量上传的表单，作者看过再发布' },
  wiki: { name: '知识库整理', reads: '原料、FAQ、最相关的几页正文、全部页面标题', writes: '知识库页面，自动发布，不用确认；每一版都留着，能退回' },
  demo: { name: '使用示范模拟示例', reads: '已上架版本的标题、正文或新传 Skill 的 SKILL.md 摘录', writes: '详情弹窗右栏模拟示例，空闲时自动生成，不覆盖作者样例，可重新生成或隐藏' },
  projects: { name: 'GitHub 项目简介和归类', reads: 'GitHub 上公开项目的名字、介绍、README', writes: '发现页 GitHub Tidings 的中文简介和精选分类，空闲时自动写，不用确认；没写好之前显示 GitHub 上的原文' },
};

export default function AiAccess() {
  const load = useLoad(fetchAiAdmin, []);
  const { busy, act } = useAct();
  const save = (input: { feature: 'default' | AiFeature; executor: Executor | null; backup: Executor | null }) =>
    act(async () => { const next = await saveAi(input); load.setData(() => next); return '已保存，下一次调用生效'; });
  return (
    <section className="v4-section" aria-label="AI 接入">
      <h2 className="v4-h2">AI 接入</h2>
      <Loaded load={load}>
        {({ byDefault, executors, features }: AiAdmin) => (
          <>
            <h3 className="v4-h3">默认执行方</h3>
            <Segmented label="默认执行方" disabled={busy} options={EXECUTORS.map(e => [e, EXECUTOR_TEXT[e]] as const)} value={byDefault}
              onChange={e => void save({ feature: 'default', executor: e, backup: null })} />
            <ul className="v4-ai-states">
              {executors.map(e => (
                <li key={e.id} className={e.problem ? 'is-warn' : 'is-ok'}>
                  <i className="v4-status-dot" aria-hidden="true" />
                  <span>{EXECUTOR_TEXT[e.id]}：{e.problem || '可用'}</span>
                  {e.checkedAt && <span className="v4-hint">（{fmtDateTime(e.checkedAt)} 检查）</span>}
                </li>
              ))}
            </ul>
            <h3 className="v4-h3">功能清单</h3>
            <table className="v4-table v4-ai-table">
              <thead><tr><th>功能</th><th>执行方</th><th>备用</th><th>接入方式</th><th>读什么</th><th>写到哪里</th></tr></thead>
              <tbody>
                {features.map(f => {
                  const { name, reads, writes } = FEATURES[f.id] ?? { name: f.id, reads: '—', writes: '—' };
                  const now = f.executor ?? byDefault;
                  return (
                    <tr key={f.id}>
                      <td>{name}</td>
                      <td>
                        <select className="v4-input" aria-label={`「${name}」的执行方`} disabled={busy} value={f.executor ?? ''}
                          onChange={e => {
                            const executor = (e.target.value || null) as Executor | null;
                            void save({ feature: f.id, executor, backup: f.backup === (executor ?? byDefault) ? null : f.backup });
                          }}>
                          <option value="">跟随默认</option>
                          {EXECUTORS.map(e => <option key={e} value={e}>{EXECUTOR_TEXT[e]}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="v4-input" aria-label={`「${name}」的备用执行方`} disabled={busy} value={f.backup === now ? '' : f.backup ?? ''}
                          onChange={e => void save({ feature: f.id, executor: f.executor, backup: (e.target.value || null) as Executor | null })}>
                          <option value="">不设</option>
                          {EXECUTORS.filter(e => e !== now).map(e => <option key={e} value={e}>{EXECUTOR_TEXT[e]}</option>)}
                        </select>
                      </td>
                      <td>本机 CLI</td><td>{reads}</td><td>{writes}</td>
                    </tr>
                  );
                })}
                <tr><td>飞书答疑</td><td>仅支持机械邪龙兽</td><td>—</td><td>CC Connect</td><td>知识库、工具、FAQ</td><td>FAQ</td></tr>
                <tr><td>飞书收录内容提取</td><td>仅支持机械邪龙兽</td><td>—</td><td>CC Connect</td><td>被回复的飞书消息</td><td>待确认的收录，收录人确认后保存</td></tr>
              </tbody>
            </table>
            <h3 className="v4-h3">对外开放</h3>
            <p>拿到下面「Agent 密钥」的程序能搜全员可见的内容，能写问答和收录候选，能领取上面五项 AI 任务。停用密钥就关闭。</p>
            <h3 className="v4-h3">数据对象</h3>
            <p>AI News 来自 AIHOT，GitHub 项目简介来自 GitHub Tidings、大多由 AI 写，平台只展示。</p>
          </>
        )}
      </Loaded>
    </section>
  );
}
