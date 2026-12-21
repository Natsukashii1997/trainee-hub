// Prompt 里的变量（PRD v4.0 第 5.2 节，issue #116）：{{名称}} 单行，{{名称 | textarea}} 多行，加 :required 必填。
// 其他类型（下拉、日期等）以后再加，现在当单行。改「哪些算变量」要同时改 server/src/v4/resources.ts 的 CARD（variables.test.ts 核对）。

export interface Variable { name: string; multiline: boolean; required: boolean }

const VARIABLE = /\{\{\s*([^{}|\s][^{}|]*?)\s*(?:\|([^{}]*))?\}\}/g;

/** 拆出名字和选项；{{名称:required}} 这种没写类型的也认 */
function read(rawName: string, rawOptions = ''): Variable {
  const bare = rawName.match(/^(.*\S)\s*:\s*required$/);
  const options = rawOptions.split(':').map(s => s.trim());
  return { name: bare ? bare[1] : rawName, multiline: options[0] === 'textarea', required: Boolean(bare) || options.includes('required') };
}

/** 按出现顺序列出变量；同名的合成一个，有一处写了必填或多行就算 */
export function variablesOf(content: string): Variable[] {
  const found = new Map<string, Variable>();
  for (const [, name, options] of content.matchAll(VARIABLE)) {
    const v = read(name, options);
    const old = found.get(v.name);
    found.set(v.name, old ? { ...old, multiline: old.multiline || v.multiline, required: old.required || v.required } : v);
  }
  return [...found.values()];
}

/** 填进去；没填的留空。填的内容里即使有 {{}} 也原样放，不再替换 */
export const fill = (content: string, values: Record<string, string>) =>
  content.replace(VARIABLE, (_, name: string, options?: string) => values[read(name, options).name] ?? '');
