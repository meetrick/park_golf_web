import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');

if (root === null) {
  throw new Error('앱을 표시할 HTML 요소가 없습니다.');
}

createRoot(root).render(
  <main>
    <h1>파크골프 웹</h1>
    <p>지금은 게임을 개발하고 있습니다.</p>
  </main>,
);
