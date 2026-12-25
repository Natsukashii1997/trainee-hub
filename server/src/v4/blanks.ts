// 上传 Prompt 时自动标空（PRD v4.0 第 5.2 节，issue #176）：只认明摆着的占位，如「XX」「[城市]」「____」「（在此粘贴原文）」。
// 哪里可能是占位由程序找，AI 只说哪些真的是、叫什么名字，所以占位以外的字一个也不会动。
import type { Body } from './input.ts';
import { obj, str } from './aiSpec.ts';

export interface Blank { /** 在正文里从第几个字开始 */ at: number; text: string; name: string; multiline: boolean }

const HOLDERS = new RegExp([
  // 已经是变量的整个跳过
  '(\\{\\{[^{}]*\\}\\})',
  '(?<![A-Za-z0-9])(?:[XＸ]{2,}|[xｘ]{2,}|×{2,})(?![A-Za-z0-9])',
  '_{3,}|＿{2,}',
  // Markdown 链接的文字、任务清单的勾不算
  '\\[(?![xX ]\\])[^\\[\\]\\n]{1,40}\\](?!\\()',
  '【[^【】\\n]{1,40}】',
  '<(?=[^<>\\n]*[\\u4e00-\\u9fff])[^<>/\\n]{1,40}>',
  '\\$?\\{[^{}\\n"\':;]{1,40}\\}',
  '[（(](?=[^（）()\\n]*(?:粘贴|填写|填入|填上|输入|替换))[^（）()\\n]{1,60}[）)]',
].join('|'), 'g');
const MAX = 20;

/** 可能是占位的地方，按出现顺序 */
export const holdersOf = (content: string) => [...content.matchAll(HOLDERS)].filter(m => !m[1]).slice(0, MAX).map(m => ({ at: m.index, text: m[0] }));

/** 给 AI 看的清单：每一处带上前后的字，用〔〕圈出来 */
export const holderList = (content: string) => holdersOf(content).map(({ at, text }, i) => {
  const near = (s: string) => s.replace(/\s+/g, ' ');
  return `${i + 1}. ${near(content.slice(Math.max(0, at - 25), at))}〔${text}〕${near(content.slice(at + text.length, at + text.length + 25))}`;
}).join('\n');

export function blanksOf(given: unknown, content: string): Blank[] {
  const found = holdersOf(content);
  const names = new Map((Array.isArray(given) ? given.map(obj) : []).map((b: Body) => [b.no, b]));
  return found.flatMap((h, i) => {
    const b = names.get(i + 1);
    const name = str(b?.name).slice(0, 20);
    return !name || /[{}|:\n]/.test(name) ? [] : [{ ...h, name, multiline: b?.multiline === true }];
  });
}
