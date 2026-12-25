// 知识库正文和问答答复的 Markdown：只认标题、段落、列表、引用、代码、表格、加粗、斜体、链接和 [[页面标题]]。
// 全部画成 React 元素，不拼 HTML，正文里夹的标签只会当文字显示；链接只放行 http(s)；图片不去请求，换成链接。
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** 最后一段是直接写出来的网址：到空白、括号、引号、中文为止，结尾的标点不算 */
const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[\[[^[\]\n]+\]\]|!?\[[^[\]\n]*\]\(https?:\/\/[^\s()]+\)|https?:\/\/[^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef]*[^\s<>()[\]"'`|*\u2018-\u201d\u3000-\u9fff\uff00-\uffef.,;:!?])/;

/** 斜体：星号贴着字才算，前后挨着字母数字的不算（5*3*2） */
const EM = /(^|[^\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])/g;
function emphasis(text: string): ReactNode {
  const out: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(EM)) {
    out.push(text.slice(from, m.index) + m[1], <em key={m.index}>{m[2]}</em>);
    from = m.index + m[0].length;
  }
  return out.length ? <>{out}{text.slice(from)}</> : text;
}

function inline(text: string, links: Record<string, string>): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{emphasis(part)}</Fragment>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={i}>{inline(part.slice(2, -2), links)}</strong>;
    if (part.startsWith('[[')) {
      const name = part.slice(2, -2).trim();
      return Object.hasOwn(links, name) ? <Link key={i} className="v4-link" to={`/v4/knowledge/${links[name]}`}>{name}</Link> : <Fragment key={i}>{name}</Fragment>;
    }
    const at = part.indexOf('](');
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
const FENCE = /^\s*```/;
const QUOTE = /^\s*>\s?/;
const LINE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const special = (l: string) => !l.trim() || [BULLET, NUMBER, HEADING, FENCE, QUOTE, LINE].some(r => r.test(l));
/** 列表缩进：两格算一层，最多画三层 */
const depth = (l: string) => Math.min(3, Math.floor(l.match(/^\s*/)![0].replaceAll('\t', '  ').length / 2));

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
  // 格子数对不上的，按最多的一行补齐，不丢内容
  const cols = Math.max(head.length, ...body.map(r => r.length));
  const align = Array.from({ length: cols }, (_, c) => (/^-+:$/.test(rule[c] ?? '') ? 'right' as const : /^:-+:$/.test(rule[c] ?? '') ? 'center' as const : undefined));
  const row = (cells: string[], Cell: 'th' | 'td') => align.map((textAlign, c) => <Cell key={c} style={{ textAlign }}>{inline(cells[c] ?? '', links)}</Cell>);
  return (
    <div className="v4-md-table" role="region" aria-label="表格" tabIndex={0}>
      <table>
        <thead><tr>{row(head, 'th')}</tr></thead>
        <tbody>{body.map((cells, r) => <tr key={r}>{row(cells, 'td')}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Markdown({ text, links = {} }: { text: string; links?: Record<string, string> }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  /** 从第 i 行起连续符合的行 */
  const run = (from: number, ok: (l: string) => boolean) => { let to = from; while (to < lines.length && ok(lines[to])) to++; return to; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const heading = line.match(HEADING);
    if (!line.trim()) i++;
    else if (FENCE.test(line)) {
      const end = run(i + 1, l => !FENCE.test(l));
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
      out.push(heading[1].length <= 2 ? <h2 key={i}>{inline(heading[2], links)}</h2> : <h3 key={i}>{inline(heading[2], links)}</h3>);
      i++;
    } else if (LINE.test(line)) {
      out.push(<hr key={i} />);
      i++;
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const mark = BULLET.test(line) ? BULLET : NUMBER;
      const end = run(i, l => mark.test(l));
      const items = lines.slice(i, end).map((l, n) => <li key={n} style={depth(l) ? { marginLeft: depth(l) * 22 } : undefined}>{inline(l.replace(mark, ''), links)}</li>);
      out.push(mark === BULLET ? <ul key={i}>{items}</ul> : <ol key={i} start={Number(line.match(NUMBER)![1])}>{items}</ol>);
      i = end;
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
