// AI News 的类别、标题里的关键信息和断行、来源清洗与纯净摘要提取。
import { Fragment } from 'react';
import type { NewsItem } from './api';

export interface Kind {
  label: string;
  paint: string;
  order: number;
}

const KINDS: Record<string, Kind> = {
  'ai-models': { label: '模型', paint: 'blue', order: 1 },
  'ai-products': { label: '产品', paint: 'violet', order: 2 },
  industry: { label: '行业', paint: 'yellow', order: 3 },
  paper: { label: '论文', paint: 'green', order: 4 },
  tip: { label: '技巧', paint: 'sky', order: 5 },
  opinion: { label: '观点', paint: 'peach', order: 6 },
};
const OTHER: Kind = { label: '其他', paint: 'gray', order: 99 };

export const kindOf = (category: string): Kind => (Object.hasOwn(KINDS, category) ? KINDS[category] : OTHER);

export const categoryKey = (category: string): string => (Object.hasOwn(KINDS, category) ? category : 'other');

/** 型号、数量里的空格不断行：Opus 5.6、S. 6088、第 4 名、约 9100 个 */
export const keepModelNbsp = (text: string): string => text
  .replace(/([A-Za-z]\.?) (?=[A-Z]*\d)/g, '$1\u00a0')
  .replace(/([约第超近以达至仅前]) (?=\d)/g, '$1\u00a0')
  .replace(/(\d) (?=(?:多?[个名位款项倍座轮年月日家人条页种类次组张台岁天分万亿]|小时|美元))/g, '$1\u00a0');

const CJK = /[\u4e00-\u9fff]/;
/** 分词会拆开、但不该断行的词 */
const WHOLE = ['智能体', '大模型', '多模态', '供应链', '半导体', '机器人', '开源', '基准', '数据中心', '出口管制', '语言模型', '后训练', '预训练', '物理学家', '数学家', '科学家',
  '人工智能', '加密货币', '神经网络', '安全性', '网络安全', '强化学习', '机器学习', '深度学习', '提示词', '研究员', '研究人员', '研究院', '工程师', '开发者', '发布会', '创始人', '操作系统', '基础设施'];
/** 单个字里只有这些能放在行首，其余的（体、性、名、的……）跟着前一个词 */
const LEADS = '与和及在对从以将被让向把为用或并可已由给比是';
/** 单个字里只有这些后面能断行，其余的（超、约、首、与……）跟着后一个词 */
const TAILS = '的了等后前中上下时';

/** 每个词从第几个字开始；浏览器不会分词就返回 null */
function wordStarts(t: string): Set<number> | null {
  if (!('Segmenter' in Intl)) return null;
  const starts = new Set([...new Intl.Segmenter('zh', { granularity: 'word' }).segment(t)].map(x => x.index));
  for (const w of WHOLE) for (let at = t.indexOf(w); at >= 0; at = t.indexOf(w, at + 1)) for (let k = 1; k < w.length; k++) starts.delete(at + k);
  return starts;
}

/** 标题能断行的地方：只在词和词之间，标点跟着前面的词。拼起来就是原文；浏览器不会分词就整段返回 */
export function phrases(text: string): string[] {
  const t = keepModelNbsp(text);
  const starts = wordStarts(t);
  if (!starts) return [t];
  const parts = [''];
  let prev = '';
  for (const { segment, index } of new Intl.Segmenter('zh', { granularity: 'word' }).segment(t)) {
    const single = (x: string, ok: string) => x.length === 1 && CJK.test(x) && !ok.includes(x);
    const canBreak = prev && starts.has(index) && (CJK.test(segment) || CJK.test(prev) || /[，：；。！？、]$/.test(prev))
      && !/^[，。：、；！？）》」”%\s]/.test(segment) && !/[（《「“\s]$/.test(prev)
      && !single(segment, LEADS) && !single(prev, TAILS);
    if (canBreak) parts.push(segment);
    else parts[parts.length - 1] += segment;
    prev = segment;
  }
  return parts;
}

/** 按词断行的标题，配合样式里的 word-break: keep-all */
export const Phrases = ({ children }: { children: string }) => phrases(children).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>);

/** before、after 是轻字，key 是加粗的关键信息；三段拼起来就是原标题 */
export interface Headline { before: string; key: string; after: string }

/** 开头的「谁」：一个机构或人名，可以带「团队」「员工」这类称呼 */
const WHO = "[\\u4e00-\\u9fff]{0,6}\\s?[A-Za-z0-9 .&'’()\\-\\u00a0]{0,40}(?:团队|员工|作者|官方|研究员|物理学家 [A-Za-z ]+)?\\s?";
/** 说话类：后面接什么都是说的内容。长的先认，「报告称」不会只认成「报告」 */
const TELLS = '报告称|论文指出|数据显示|报告揭示|报告揭露|报告显示|研究发现|研究调查|前线复盘|转述|转评|转发|透露|披露|指出|表示|警告|预测|谈及|谈到|谈|称';
const SAYS = '介绍|讲解|解读|解析|详解|分析|调查|发现|实测|总结|通报|分享';
const DOES = '宣布成立|宣布推出|宣布|发布|推出|上线|新增|改进|提议|支持|实现';
/** 动词后面接着这些就不是「谁做了什么」：研究院、发布会、支持度是一个词，「发布两个月」「发布后」说的是时间 */
const NOT_VERB = '(?!人员|员|院|者|会|率|师|商|室|度|成果|结果|表明|所(?!有)|界(?!面)|生(?![成产物])'
  + '|后(?![端台训])|前(?![沿端])|时(?![间序])|以来|当天|不到|\\s?(?:\\d{1,3}|[一两二三四五六七八九十几半]+)\\s?多?(?:个多?月|个?小时|周|天|年))';
/** 「开源模型」「研究团队」也是一个词，「发布模型」「推出项目」不是 */
const BOTH = '(?:研究|开源)(?!模型|项目|社区|团队|机构)';
const OPENING = new RegExp(`^${WHO}(?:${TELLS}|(?:${SAYS}|${DOES}|${BOTH})${NOT_VERB})\\s?`);
const LAUNCH = new RegExp(`^${WHO}(?:${DOES}|开源(?!模型|项目|社区))${NOT_VERB}`);
/** 「发布报告：…」发布的东西没有名字，重点在冒号后面 */
const UNNAMED = /(?:报告|研究|论文|博客|文章|指南|公告)$/;
/** 句子后半截的补充 */
const EXTRA = /(?:及其|以及|并(?=开源|开放|提供|推出|发布|附|评|伴随|支持|入选|获)|同时)/;

/** 大概占几个汉字宽 */
const widthOf = (text: string): number => [...text].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.55), 0);

/** 括号、引号外面的第一个逗号或冒号 */
function firstStop(t: string, stops: string): number {
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if ('《“（('.includes(t[i])) depth++;
    else if ('》”）)'.includes(t[i])) depth = Math.max(0, depth - 1);
    else if (depth === 0 && stops.includes(t[i])) return i;
  }
  return -1;
}

/**
 * 找出标题里的关键信息：谁说的、谁发布的放轻，说了什么、发布了什么加粗，「及其影响」「并开源」这类补充放轻。
 * 关键信息在开头、中间、末尾都有可能；认不出轻重的整句加粗
 */
export function splitHeadline(title: string): Headline {
  const t = keepModelNbsp(title).trim();
  const starts = wordStarts(t);
  /** 分出来的每一段各占一行，所以只能在词和词之间分：「称赞」不能分成「称」和「赞」 */
  const canCut = (at: number) => !starts || at >= t.length || starts.has(at);
  let from = 0;
  let to = t.length;
  const colon = firstStop(t, '：');
  if (colon >= 0 && widthOf(t.slice(colon + 1)) >= 6) {
    // 「World Labs 发布 Martel：…」重点是发布了什么，其余的重点在冒号后面
    if (LAUNCH.test(t.slice(0, colon)) && !UNNAMED.test(t.slice(0, colon))) to = colon + 1;
    else from = colon + 1;
  }
  const comma = firstStop(t.slice(from, to), '，；');
  if (comma >= 0 && widthOf(t.slice(from, from + comma)) >= 5 && widthOf(t.slice(from + comma + 1)) >= 4) to = from + comma + 1;

  const opening = t.slice(from, to).match(OPENING)?.[0] ?? '';
  // 冒号后面再出现的「谁」要带英文名，免得把「能力研究」当成机构
  if (opening.trim().length > 2 && canCut(from + opening.length) && (from === 0 || /[A-Za-z]/.test(opening)) && widthOf(t.slice(from + opening.length, to)) >= 4) from += opening.length;
  // 「某某在某榜以 1346 分首秀第 4 名」：重点是成绩
  const score = t.slice(from, to).search(/以\u00a0\d/);
  if (score > 0 && canCut(from + score) && widthOf(t.slice(from, from + score)) >= 12) from += score;
  const extra = t.slice(from, to).search(EXTRA);
  if (extra > 0 && canCut(from + extra) && widthOf(t.slice(from, from + extra)) >= 8 && widthOf(t.slice(from + extra)) >= 4) to = from + extra;
  return { before: t.slice(0, from), key: t.slice(from, to), after: t.slice(to) };
}

/** 清洗来源名中的抓取技术后缀（如“（网页）”、“（RSS）”），保持对外产品观感简洁 */
export function cleanSource(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/（(?:发表成果\s*·\s*)?(?:网页|RSS)）/g, '')
    .replace(/\((?:RSS|Web)\)/gi, '')
    .replace(/：\s*/g, ' · ')
    .trim();
}

/** 界面上的来源名改短过时，悬停给出 AIHOT 返回的原样（它的使用规则要求不隐藏来源，PRD 第 6 节） */
export const fullSource = (raw: string): string | undefined => (cleanSource(raw) === raw ? undefined : `来源：${raw}`);

/** 提取纯净的新闻事实概括：去掉末尾可能重复拼接的选稿评语（reason） */
export function pureSummary(item: Pick<NewsItem, 'summary' | 'reason'>): string {
  const s = (item.summary ?? '').trim();
  const r = (item.reason ?? '').trim();
  const cleaned = r ? s.replace(r, '').trim() : s;
  return cleaned || s;
}
