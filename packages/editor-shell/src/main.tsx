import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/theme.css';
import './styles/workbench.css';
import { App } from './app/App.tsx';
import { applyThemeToDocument, initialTheme } from './theme/theme-store.ts';

// React 挂载前先应用主题，避免首屏先黑后白 / 先白后黑闪烁。
applyThemeToDocument(initialTheme());

createRoot(document.getElementById('root')!).render(<App />);
