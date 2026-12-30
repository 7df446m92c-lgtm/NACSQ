import './ui/oldTicker';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './ui/styles.css';
import { App } from './ui/App';
import { openStartPage } from './ui/toss/prefs';

openStartPage();
// StrictMode는 개발 중 effect를 두 번 돌려 엔진 워커가 둘 생기므로 쓰지 않는다.
createRoot(document.getElementById('root')!).render(<App />);
