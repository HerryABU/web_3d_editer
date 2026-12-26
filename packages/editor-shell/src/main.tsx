import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { App } from './app/App.tsx';
import './styles/theme.css';

createRoot(document.getElementById('root')!).render(<App />);
