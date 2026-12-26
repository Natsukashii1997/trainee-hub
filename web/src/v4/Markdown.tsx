// 知识库正文和问答答复的 Markdown：只认标题、段落、列表、引用、代码、表格、加粗、斜体、链接和 [[页面标题]]。
// 全部画成 React 元素，不拼 HTML，正文里夹的标签只会当文字显示；链接只放行 http(s)；图片不去请求，换成链接。
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * 依次是：三个、两个、一个反引号的行内代码（开头几个、结尾就几个，中间可以夹更少的），加粗，页面链接，链接和图片，直接写出来的网址。
 * 网址到空白、引号、中文为止，成对的括号算在里面，结尾的标点不算
 */
const INLINE = /(`{3}(?!`)(?:[^`\n]|`{1,2}(?!`))+`{3}|``(?!`)(?:[^`\n]|`(?!`))+``|`[^`\n]+`|\*\*[^*\n]+\*\*|\[\[[^[\]\n]+\]\]|!?\[[^[\]\n]*\]\(https?:\/\/(?:[^\s()]|\([^\s()]*\))+\)|https?:\/\/(?:[^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef]|\([^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef]*\))*(?:[^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef.,;:!?]|\([^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef]*\)))/;
/** 斜体只认整行都在一对星号里的。行中间的星号多半是乘号（流量*转化率*客单价），原样显示 */
const EM = /^\*([^\s*](?:[^*\n]*[^\s*])?)\*$/;

/** 双星号是字面意思的，不当加粗：打码（张**、李**，138****1234，139****5678）和乘方（a**2 + b**2） */
const isMask = (before: string, part: string, after: string) => /^\*\*[\s、，。；：）,;:)]/.test(part) || before.endsWith('**') || after.startsWith('**')
  || (/[A-Za-z0-9)]$/.test(before) && /^\*\*[\d(]/.test(part) && /^[\d(]/.test(after));

function inline(text: string, links: Record<string, string>): ReactNode {
  return text.split('\n').map((line, i) => {
    const em = line.match(EM);
    return <Fragment key={i}>{i > 0 && '\n'}{em ? <em>{marks(em[1], links)}</em> : marks(line, links)}</Fragment>;
  });
}

function marks(line: string, links: Record<string, string>): ReactNode[] {
  return line.split(INLINE).map((part, i, all) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('`')) {
      const n = part.match(/^`+/)![0].length;
      const code = part.slice(n, -n);
      return <code key={i}>{n > 1 ? code.trim() : code}</code>;
    }
    if (part.startsWith('**')) {
      const body = marks(part.slice(2, -2), links);
      return isMask(all[i - 1], part, all[i + 1]) ? <Fragment key={i}>**{body}**</Fragment> : <strong key={i}>{body}</strong>;
    }
    if (part.startsWith('[[')) {
      const name = part.slice(2, -2).trim();
      return Object.hasOwn(links, name) ? <Link key={i} className="v4-link" to={`/v4/knowledge/${links[name]}`}>{name}</Link> : <Fragment key={i}>{name}</Fragment>;
    }
    const at = part.indexOf('](');
    // 网址停在「/」「=」这类地方、后面紧跟着中文：后半截多半也是地址，认不全就不做成链接，免得点到别处
    if (at < 0 && !/[A-Za-z0-9)]$/.test(part) && /^[\u3400-\u9fff]/.test(all[i + 1])) return part;
    const [href, name] = at < 0 ? [part, part]
      : part.startsWith('!') ? [part.slice(at + 2, -1), `图片：${part.slice(2, at) || '没有说明'}`]
        : [part.slice(at + 2, -1), part.slice(1, at) || part.slice(at + 2, -1)];
    return <a key={i} className="v4-link" href={href} target="_blank" rel="noreferrer">{name}</a>;
  });
}

const BULLET = /^\s*[-*+]\s+/;
/** 点和括号后面要有空格、顿号后面不能是数字，不然「3.14 是」「3、4 月」开头的句子会被当成列表 */
const NUMBER = /^\s*(\d+)(?:[.)]\s+|、(?!\s*\d)\s*)/;
const HEADING = /^(#{1,6})\s+(.+)$/;
/** 代码块开头：三个以上反引号，同一行后面不能再有反引号；写在一行里的（```npm install```）是行内代码 */
const FENCE = /^\s*(`{3,})[^`]*$/;
const QUOTE = /^\s*>\s?/;
const LINE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const special = (l: string) => !l.trim() || [BULLET, NUMBER, HEADING, FENCE, QUOTE, LINE].some(r => r.test(l));
const isItem = (l: string) => (BULLET.test(l) || NUMBER.test(l)) && !LINE.test(l);
const indent = (l: string) => l.match(/^\s*/)![0].replaceAll('\t', '  ').length;

/** 从第 from 行起的一个列表；缩进多两格以上的是上一条的子列表。返回画好的列表和下一个没画的行 */
function listAt(lines: string[], from: number, links: Record<string, string>): [ReactNode, number] {
  const own = indent(lines[from]);
  const bullet = BULLET.test(lines[from]);
  const items: { text: string; no: number; kids: ReactNode[] }[] = [];
  let i = from;
  while (i < lines.length) {
    const gap = indent(lines[i]) - own;
    if (gap >= 2) {
      const [kid, next] = listAt(lines, i, links);
      items.at(-1)!.kids.push(kid);
      i = next;
    } else if (gap <= -2 || BULLET.test(lines[i]) !== bullet) break;
    else {
      items.push({ text: lines[i].replace(bullet ? BULLET : NUMBER, ''), no: Number(lines[i].match(NUMBER)?.[1]), kids: [] });
      i++;
    }
  }
  // 编号照原文；每条都写「1.」的是偷懒写法，按顺序排
  const start = items[0].no;
  const lazy = items.every(x => x.no === start);
  const lis = items.map((x, n) => <li key={n} value={bullet || lazy || x.no === start + n ? undefined : x.no}>{inline(x.text, links)}{x.kids}</li>);
  return [bullet ? <ul key={from}>{lis}</ul> : <ol key={from} start={start}>{lis}</ol>, i];
}

/** 表头下面那行：| --- | :-: |，至少有一条竖线，免得把「标题下面一条线」当成表格 */
const isRule = (l = '') => l.includes('|') && /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/.test(l.trim());
const tableAt = (lines: string[], i: number) => lines[i].includes('|') && !isRule(lines[i]) && isRule(lines[i + 1]);

/** 一行拆成格子：\| 是格子里的竖线，不拆；两头的竖线不算格子 */
function cellsOf(line: string): string[] {
  const cells = [''];
  for (const piece of line.trim().split(/(\\\||\|)/)) {
    if (piece === '|') cells.push('');
    else cells[cells.length - 1] += piece === '\\|' ? '|' : piece;
  }
  if (cells.length > 1 && !cells[0].trim()) cells.shift();
  if (cells.length > 1 && !cells.at(-1)!.trim()) cells.pop();
  return cells.map(c => c.trim());
}

function Table({ lines, links }: { lines: string[]; links: Record<string, string> }) {
  const [head, rule, ...body] = lines.map(cellsOf);
  // 格子数对不上的，按最多的一行补齐，不丢内容；补出来太多的（畸形表格）就不补，免得卡住页面
  const cols = body.reduce((n, r) => Math.max(n, r.length), head.length);
  const pad = cols * lines.length <= 5000 ? cols : 0;
  const alignOf = (c: number) => (/^-+:$/.test(rule[c] ?? '') ? 'right' as const : /^:-+:$/.test(rule[c] ?? '') ? 'center' as const : undefined);
  const row = (cells: string[], Cell: 'th' | 'td') => Array.from({ length: Math.max(pad, cells.length) }, (_, c) => <Cell key={c} style={{ textAlign: alignOf(c) }}>{inline(cells[c] ?? '', links)}</Cell>);
  return (
    <div className="v4-md-table" role="region" aria-label="表格" tabIndex={0}>
      <table>
        <thead><tr>{row(head, 'th')}</tr></thead>
        <tbody>{body.map((cells, r) => <tr key={r}>{row(cells, 'td')}</tr>)}</tbody>
      </table>
    </div>
  );
}

export interface HeadingItem { id: string; level: 2 | 3; text: string }

/** 去掉行内 Markdown 标记，给目录显示纯文字 */
const plainHeading = (raw: string) => raw
  .replace(/`+([^`]+)`+/g, '$1')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/\[\[([^[\]]+)\]\]/g, '$1')
  .replace(/!?\[([^[\]]*)\]\(https?:\/\/(?:[^\s()]|\([^\s()]*\))+\)/g, '$1')
  .replace(/!?\[([^[\]]*)\]\([^)]+\)/g, '$1')
  .trim();

/** 抽出正文里的二级、三级标题，顺序和 Markdown 渲染出来的锚点一致（同步跳过代码块与表格） */
export function extractHeadings(text: string, prefix = 'kb'): HeadingItem[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const items: HeadingItem[] = [];
  const run = (from: number, ok: (l: string) => boolean) => { let to = from; while (to < lines.length && ok(lines[to])) to++; return to; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const fence = line.match(FENCE);
    if (!line.trim()) { i++; continue; }
    if (fence) {
      const close = new RegExp(`^\\s*\`{${fence[1].length},}\\s*$`);
      i = run(i + 1, l => !close.test(l)) + 1;
      continue;
    }
    if (tableAt(lines, i)) {
      const bare = !line.trim().startsWith('|');
      i = run(i + 2, l => l.includes('|') && (bare ? !FENCE.test(l) : !special(l)));
      continue;
    }
    const m = line.match(HEADING);
    if (m) {
      const label = plainHeading(m[2]);
      if (label) items.push({ id: `${prefix}-${items.length}`, level: m[1].length <= 2 ? 2 : 3, text: label });
    }
    i++;
  }
  return items;
}

export function Markdown({ text, links = {}, anchorPrefix }: { text: string; links?: Record<string, string>; anchorPrefix?: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let headingNo = 0;
  /** 从第 i 行起连续符合的行 */
  const run = (from: number, ok: (l: string) => boolean) => { let to = from; while (to < lines.length && ok(lines[to])) to++; return to; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const heading = line.match(HEADING);
    const fence = line.match(FENCE);
    if (!line.trim()) i++;
    else if (fence) {
      // 收尾那行的反引号不能比开头少，里面套着的代码块照原样
      const close = new RegExp(`^\\s*\`{${fence[1].length},}\\s*$`);
      const end = run(i + 1, l => !close.test(l));
      out.push(<pre key={i}><code>{lines.slice(i + 1, end).join('\n')}</code></pre>);
      i = end + 1;
    } else if (tableAt(lines, i)) {
      // 表头没有开头竖线的，下面「1. 甲 | 乙」这样的行也是表格的一行，不当列表
      const bare = !line.trim().startsWith('|');
      const end = run(i + 2, l => l.includes('|') && (bare ? !FENCE.test(l) : !special(l)));
      out.push(<Table key={i} lines={lines.slice(i, end)} links={links} />);
      i = end;
    } else if (heading) {
      // 页面标题已经是一级，正文里最高只到二级
      const id = anchorPrefix && plainHeading(heading[2]) ? `${anchorPrefix}-${headingNo++}` : undefined;
      out.push(heading[1].length <= 2 ? <h2 key={i} id={id}>{inline(heading[2], links)}</h2> : <h3 key={i} id={id}>{inline(heading[2], links)}</h3>);
      i++;
    } else if (LINE.test(line)) {
      out.push(<hr key={i} />);
      i++;
    } else if (isItem(line)) {
      const end = run(i, isItem);
      const [list, next] = listAt(lines.slice(0, end), i, links);
      // 前面不是列表、自己却缩进的，照原文往里挪，最多三层
      const deep = Math.min(3, Math.floor(indent(line) / 2));
      out.push(deep ? <div key={i} style={{ marginLeft: deep * 22 }}>{list}</div> : list);
      i = next;
    } else if (QUOTE.test(line)) {
      const end = run(i, l => QUOTE.test(l));
      out.push(<blockquote key={i}>{inline(lines.slice(i, end).map(l => l.replace(QUOTE, '')).join('\n'), links)}</blockquote>);
      i = end;
    } else {
      let end = i + 1;
      while (end < lines.length && !special(lines[end]) && !tableAt(lines, end)) end++;
      out.push(<p key={i}>{inline(lines.slice(i, end).join('\n'), links)}</p>);
      i = end;
    }
  }
  return <div className="v4-md">{out}</div>;
}
