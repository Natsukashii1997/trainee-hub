// v4 首页搜索框（#112）：样子照原站「复制指令」那一框——等宽字、蓝色 ›、逐字打出来的提示、蓝色细光标。
// 没输入、没点进去时显示打字动画：方块光标停在下一个要出现的字上，打完后在末尾闪 8 下；点进去就是普通输入框，回车去搜索结果页。
import { type CSSProperties, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export const SEARCH_HINT = '搜索 Prompt、Skill 或知识';
/** 框里逐字打出来的提示：长度接近原站那句指令，框不显得空 */
export const SEARCH_TYPED = '搜索团队的 Prompt、Skill 和知识，试试「周报」';
/** 第一个字出现的时间和每个字的间隔（毫秒），照原站 0.5s 起、每字 42ms */
const START_MS = 500;
const CHAR_MS = 42;

/** onGo：没登录时由首页接手，先去登录 */
export function SearchPrompt({ onGo }: { onGo?: (to: string) => void }) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const navigate = useNavigate();
  const showHint = !value && !focused;
  const done = START_MS + SEARCH_TYPED.length * CHAR_MS;

  return (
    <form
      className="v4-search"
      role="search"
      onSubmit={e => {
        e.preventDefault();
        const q = value.trim();
        if (q) (onGo ?? navigate)(`/v4/search?q=${encodeURIComponent(q)}`);
      }}
    >
      {/* 尺寸和线宽照原站那一框的图标：1.6em（27.2px）、40 格画布上 2 格粗 */}
      <svg className="v4-search-icon" viewBox="0 0 40 40" width="27.2" height="27.2" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="7.5" stroke="currentColor" strokeWidth="2" />
        <path d="M23.5 23.5L30 30" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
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
            <span className="v4-search-glow" style={{ animationDelay: `${done + 42}ms` }}>
              {[...SEARCH_TYPED].map((ch, i) => (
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
