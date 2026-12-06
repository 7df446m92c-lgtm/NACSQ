import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

// StrictMode는 개발 중 effect를 두 번 돌려 엔진 워커가 둘 생기므로 쓰지 않는다.
createRoot(document.getElementById('root')!).render(<App />);
