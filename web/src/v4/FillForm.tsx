// Prompt 变表单（PRD v4.0 第 5.2 节，issue #116）：填变量 → 生成完整 Prompt → 复制。只拼文字，不调用 AI。
import { useState } from 'react';
import { copyText, type ResourceDetail, takeForForm } from './api';
import { useAct } from './session';
import { fill, variablesOf } from './variables';

export default function FillForm({ resource: r, onOutdated }: { resource: ResourceDetail; onOutdated: () => Promise<void> }) {
  const vars = variablesOf(r.version.content);
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const [result, setResult] = useState('');
  const { busy, act } = useAct();

  const set = (name: string, value: string) => {
    setValues(old => ({ ...old, [name]: value }));
    // 改了内容，之前生成的就不算数了
    setResult('');
  };
  const generate = () => {
    const missing = vars.filter(v => v.required && !values[v.name]?.trim()).map(v => v.name);
    setProblem(missing.length ? `还没填：${missing.join('、')}` : '');
    if (missing.length) return;
    void act(async () => {
      const { content, versionNo } = await takeForForm(r.id);
      if (versionNo !== r.version.no) {
        await onOutdated();
        return '作者刚发了新版本，表单已换成新的，请重新填一下';
      }
      setResult(fill(content, values));
    });
  };

  return (
    <section className="v4-section" aria-label="填表使用">
      <h2 className="v4-h2">填表使用</h2>
      <form onSubmit={e => { e.preventDefault(); generate(); }}>
        {vars.map((v, i) => {
          const field = { id: `v4-var-${i}`, className: 'v4-input', value: values[v.name] ?? '' };
          return (
            <div key={v.name} className="v4-field">
              <label htmlFor={field.id}>{v.name}{v.required && <span className="v4-required">必填</span>}</label>
              {v.options
                ? <select {...field} onChange={e => set(v.name, e.target.value)}><option value="">请选择</option>{v.options.map(o => <option key={o}>{o}</option>)}</select>
                : v.multiline
                  ? <textarea {...field} rows={4} onChange={e => set(v.name, e.target.value)} />
                  : <input {...field} type={v.kind ?? 'text'} step={v.kind === 'number' ? 'any' : undefined} onChange={e => set(v.name, e.target.value)} />}
            </div>
          );
        })}
        {problem && <p className="v4-alert" role="alert">{problem}</p>}
        <div className="v4-row v4-fill-actions"><button type="submit" className="v4-btn-s primary" disabled={busy}>生成</button></div>
      </form>
      {result && (
        <div className="v4-result" role="region" aria-label="生成结果">
          <div className="v4-section-head">
            <h3 className="v4-h3">生成结果</h3>
            <button type="button" className="v4-btn-s" onClick={() => void act(async () => { await copyText(result); return '已复制，去你常用的 AI 里粘贴'; })}>复制结果</button>
          </div>
          <pre className="v4-pre">{result}</pre>
        </div>
      )}
    </section>
  );
}
