// 配色预览里的首页：直接挂正式的 HomeV4，按地址里的 #a / #b / #c / #now 换配色（#112）。
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../../../../web/src/styles/fonts.css';
import '../../../../web/src/styles/app.css';
import HomeV4, { V4Soon } from '../../../../web/src/v4/HomeV4';
import './palettes.css';

const current = () => location.hash.slice(1) || 'now';

function App() {
  const [palette, setPalette] = useState(current);
  useEffect(() => {
    const on = () => setPalette(current());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  // key 变了整页重挂，点阵会按新配色重新取色
  return (
    <div data-palette={palette} key={palette}>
      <MemoryRouter initialEntries={['/v4']}>
        <Routes>
          <Route path="/v4" element={<HomeV4 />} />
          <Route path="*" element={<V4Soon />} />
        </Routes>
      </MemoryRouter>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
