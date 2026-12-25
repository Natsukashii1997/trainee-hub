// Prompt 里的变量（PRD v4.0 第 5.2 节，issue #116、#132）：{{名称}} 单行，{{名称 | textarea}} 多行，{{名称 | date}} 日期，{{名称 | number}} 数字，
// {{名称 | select:选项一,选项二}} 下拉（也认 Open WebUI 的 select:options=["选项一","选项二"]）；加 :required 必填。
// 不认识的类型当单行。改「哪些算变量」要同时改 server/src/v4/resources.ts 的 CARD（skillFile.test.ts 核对）。

export interface Variable {
  name: string; multiline: boolean; required: boolean;
  /** 日期、数字用对应的输入框 */
  kind?: 'date' | 'number';
  /** 下拉的选项 */
  options?: string[];
}

const VARIABLE = /\{\{\s*([^{}|\s][^{}|]*?)\s*(?:\|([^{}]*))?\}\}/g;

function optionsOf(raw: string): string[] {
  const list = raw.replace(/^\s*options\s*=\s*/, '').trim();
  if (list.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(list);
      if (Array.isArray(parsed)) return [...new Set(parsed.map(String).map(s => s.trim()).filter(Boolean))];
    } catch { /* 不是合法的 JSON，就按逗号拆 */ }
  }
  return [...new Set(list.replace(/^\[|\]$/g, '').split(/[,，、]/).map(s => s.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean))];
}

/** 拆出名字和选项；{{名称:required}} 这种没写类型的也认 */
function read(rawName: string, rawOptions = ''): Variable {
  const bare = rawName.match(/^(.*\S)\s*:\s*required$/);
  const name = bare ? bare[1] : rawName;
  const required = Boolean(bare) || /(^|:)\s*required\s*$/.test(rawOptions) || rawOptions.split(':').some(s => s.trim() === 'required');
  const [type, rest] = rawOptions.replace(/(^|:)\s*required\s*$/, '').match(/^\s*(\w*)\s*:?([\s\S]*)$/)!.slice(1);
  const base = { name, multiline: type === 'textarea', required };
  if (type === 'date' || type === 'number') return { ...base, kind: type };
  const options = type === 'select' ? optionsOf(rest) : [];
  return options.length ? { ...base, options } : base;
}

/** 按出现顺序列出变量；同名的合成一个，有一处写了必填、多行或类型就算 */
export function variablesOf(content: string): Variable[] {
  const found = new Map<string, Variable>();
  for (const [, name, options] of content.matchAll(VARIABLE)) {
    const v = read(name, options);
    const old = found.get(v.name);
    found.set(v.name, old ? { ...v, ...old, multiline: old.multiline || v.multiline, required: old.required || v.required } : v);
  }
  return [...found.values()];
}

/** 填进去；没填的留空。填的内容里即使有 {{}} 也原样放，不再替换 */
export const fill = (content: string, values: Record<string, string>) =>
  content.replace(VARIABLE, (_, name: string, options?: string) => values[read(name, options).name] ?? '');

export interface VariableIdea { text: string; name: string; multiline: boolean; required: boolean }

/** 把正文里的原文换成变量：长的先换，已经是变量的地方不动；同一段出现几次都换 */
export function applyIdeas(content: string, ideas: VariableIdea[]): string {
  const sorted = [...ideas].filter(i => i.text).sort((a, b) => b.text.length - a.text.length);
  return content.split(/(\{\{[^{}]*\}\})/).map((part, i) => {
    if (i % 2) return part;
    let out = '';
    for (let at = 0; at < part.length;) {
      const hit = sorted.find(x => part.startsWith(x.text, at));
      out += hit ? `{{${hit.name}${hit.multiline ? ' | textarea' : ''}${hit.required ? `${hit.multiline ? '' : ' | text'}:required` : ''}}}` : part[at];
      at += hit ? hit.text.length : 1;
    }
    return out;
  }).join('');
}

/** 上传时 AI 一次给出的：标题、介绍、标签、占位的名字（at 是从正文第几个字开始）。Skill 只有标签 */
export interface Idea { title?: string; summary?: string; tags: string[]; blanks?: { at: number; text: string; name: string; multiline: boolean }[] }
/** 标过空的正文：before 是原来的，after 是标好的；notes 说明每一处改了什么 */
export interface Marked { before: string; after: string; notes: string[]; taskId: string }

/** 把占位换成变量，别的字不动。shift：正文前面去掉了几个字；没有可换的、换完太长的返回 null */
export function markBlanks(content: string, idea: Idea, taskId: string, max: number, shift = 0): Marked | null {
  const blanks = (idea.blanks ?? []).filter(b => b.at >= shift && content.startsWith(b.text, b.at - shift)).sort((a, b) => a.at - b.at);
  const after = blanks.reduceRight((all, b) => `${all.slice(0, b.at - shift)}{{${b.name}${b.multiline ? ' | textarea' : ''}}}${all.slice(b.at - shift + b.text.length)}`, content);
  return blanks.length && after.length <= max ? { before: content, after, notes: blanks.map(b => `「${b.text}」换成 ${b.name}`), taskId } : null;
}

/** 卡片上只看名字：{{名称 | textarea}} 显示成 {{名称}} */
export const shortVars = (content: string) => content.replace(VARIABLE, (_, name: string, options?: string) => `{{${read(name, options).name}}}`);
