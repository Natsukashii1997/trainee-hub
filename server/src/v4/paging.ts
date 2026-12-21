// 列表共用：搜索词和翻页参数（issue #123）。
import { ApiError } from './resources.ts';

/** 搜索词按空格拆开，每个词都要命中；没有就是空列表 */
export function wordsOf(url: URL): string[] {
  const q = url.searchParams.get('q')?.trim() ?? '';
  if (q.length > 100) throw new ApiError(400, '搜索词最多 100 个字');
  return q ? [...new Set(q.split(/\s+/))] : [];
}
export function offsetOf(url: URL): number {
  const raw = url.searchParams.get('offset') ?? '0';
  if (!/^\d{1,6}$/.test(raw)) throw new ApiError(400, '翻页位置要是数字');
  return Number(raw);
}
/** SQL 条件：参数里的每个词都出现在这段文字里（不分大小写）；词是空列表时恒真 */
export const hasWords = (param: string, haystack: string) =>
  `not exists (select 1 from unnest(${param}::text[]) as w (word) where position(lower(w.word) in lower(${haystack})) = 0)`;
