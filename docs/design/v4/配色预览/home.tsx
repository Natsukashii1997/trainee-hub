// 配色预览里的首页：直接挂正式的 HomeV4，颜色就是 v4.css 里的（#112）。
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../../../../web/src/styles/fonts.css';
import '../../../../web/src/styles/app.css';
import HomeV4, { V4Soon } from '../../../../web/src/v4/HomeV4';

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/v4']}>
    <Routes>
      <Route path="/v4" element={<HomeV4 />} />
      <Route path="*" element={<V4Soon />} />
    </Routes>
  </MemoryRouter>,
);
