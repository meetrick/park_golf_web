import { createRoot } from 'react-dom/client';
import '@park-golf/ui/tokens.css';
import '@park-golf/ui/scorecard.css';
import { App } from './App';
import './app.css';

const root = document.getElementById('root');

if (root === null) {
  throw new Error('앱을 표시할 HTML 요소가 없습니다.');
}

createRoot(root).render(<App />);
