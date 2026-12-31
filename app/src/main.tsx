import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {
  AppErrorBoundary,
  tryOneShotChunkReload,
} from './components/AppErrorBoundary.tsx';
import './index.css';
import {applyUiThemeToDocument, readStoredUiTheme} from './simulation/themes';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  tryOneShotChunkReload();
});

applyUiThemeToDocument(readStoredUiTheme());

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
