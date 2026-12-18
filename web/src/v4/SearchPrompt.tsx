// v4 首页搜索框（#112）：样子照原站「复制指令」那一框——等宽字、蓝色 ›、逐字打出来的提示、蓝色方块光标。
// 没输入、没点进去时显示打字动画：方块光标停在下一个要出现的字上，打完后在末尾闪 8 下；点进去就是普通输入框，回车去分享页搜索。
import { type CSSProperties, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export const SEARCH_HINT = '搜索 Prompt、Skill 或知识';
/** 第一个字出现的时间和每个字的间隔（毫秒），照原站 0.5s 起、每字 42ms */
const START_MS = 500;
const CHAR_MS = 42;

export function SearchPrompt() {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const navigate = useNavigate();
  const showHint = !value && !focused;
  const done = START_MS + SEARCH_HINT.length * CHAR_MS;

  return (
    <form
      className="v4-search"
      role="search"
      onSubmit={e => {
        e.preventDefault();
        const q = value.trim();
        if (q) navigate(`/v4/share?q=${encodeURIComponent(q)}`);
      }}
    >
      <svg className="v4-search-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M10.4 10.4L13.5 13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
      <span className="v4-search-caret" aria-hidden="true">›</span>
      <span className="v4-search-field">
        <input
          aria-label={SEARCH_HINT}
          value={value}
          onChange={e => setValue(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          spellCheck={false}
          autoComplete="off"
        />
        {showHint && (
          <span className="v4-search-hint" aria-hidden="true">
            <span className="v4-search-glow" style={{ animationDelay: `${done + 300}ms` }}>
              {[...SEARCH_HINT].map((ch, i) => (
                <span key={i} className="v4-char" style={{ animationDelay: `${START_MS + i * CHAR_MS}ms`, '--at': `${START_MS + (i - 1) * CHAR_MS}ms` } as CSSProperties}>
                  {ch}
                </span>
              ))}
            </span>
            <span className="v4-cursor" style={{ animationDelay: `${done}ms` }} />
          </span>
        )}
      </span>
    </form>
  );
}
