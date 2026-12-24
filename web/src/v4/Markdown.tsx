// 知识库正文的 Markdown：只认标题、段落、列表、引用、代码、加粗、链接和 [[页面标题]]。
// 全部画成 React 元素，不拼 HTML，正文里夹的标签只会当文字显示；链接只放行 http(s)。
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[\[[^[\]\n]+\]\]|\[[^[\]\n]+\]\(https?:\/\/[^\s()]+\))/;

function inline(text: string, links: Record<string, string>): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={i}>{inline(part.slice(2, -2), links)}</strong>;
    if (part.startsWith('[[')) {
      const name = part.slice(2, -2).trim();
      return Object.hasOwn(links, name) ? <Link key={i} className="v4-link" to={`/v4/knowledge/${links[name]}`}>{name}</Link> : <Fragment key={i}>{name}</Fragment>;
    }
    const at = part.indexOf('](');
    return <a key={i} className="v4-link" href={part.slice(at + 2, -1)} target="_blank" rel="noreferrer">{part.slice(1, at)}</a>;
  });
}

const BULLET = /^\s*[-*+]\s+/;
/** 点和括号后面要有空格、顿号后面不能是数字，不然「3.14 是」「3、4 月」开头的句子会被当成列表 */
const NUMBER = /^\s*(\d+)(?:[.)]\s+|、(?!\s*\d)\s*)/;
const HEADING = /^(#{1,6})\s+(.+)$/;
const FENCE = /^\s*```/;
const QUOTE = /^\s*>\s?/;
const special = (l: string) => !l.trim() || [BULLET, NUMBER, HEADING, FENCE, QUOTE].some(r => r.test(l));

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
    } else if (heading) {
      // 页面标题已经是一级，正文里最高只到二级
      out.push(heading[1].length <= 2 ? <h2 key={i}>{inline(heading[2], links)}</h2> : <h3 key={i}>{inline(heading[2], links)}</h3>);
      i++;
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const mark = BULLET.test(line) ? BULLET : NUMBER;
      const end = run(i, l => mark.test(l));
      const items = lines.slice(i, end).map((l, n) => <li key={n}>{inline(l.replace(mark, ''), links)}</li>);
      out.push(mark === BULLET ? <ul key={i}>{items}</ul> : <ol key={i} start={Number(line.match(NUMBER)![1])}>{items}</ol>);
      i = end;
    } else if (QUOTE.test(line)) {
      const end = run(i, l => QUOTE.test(l));
      out.push(<blockquote key={i}>{inline(lines.slice(i, end).map(l => l.replace(QUOTE, '')).join('\n'), links)}</blockquote>);
      i = end;
    } else {
      const end = Math.max(i + 1, run(i, l => !special(l)));
      out.push(<p key={i}>{inline(lines.slice(i, end).join('\n'), links)}</p>);
      i = end;
    }
  }
  return <div className="v4-md">{out}</div>;
}
