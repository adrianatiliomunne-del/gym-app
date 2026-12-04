import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Inter bundled locally (not from Google Fonts) so the app works offline at the gym.
// Latin subset only: covers English and Spanish (á é í ó ú ñ ¿ ¡).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './styles/global.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support (built app only; `npm run dev` has none, so edits show immediately).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Offline mode unavailable:', e));
  });
}
