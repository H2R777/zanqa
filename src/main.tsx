import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
  } catch (err) {
    console.error('Fatal boot error:', err);
    rootEl.innerHTML =
      '<div style="position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:#130f21;color:#faf4eb;font-family:system-ui,sans-serif">' +
      '<h1 style="margin:0;font-size:28px;color:#fbbf24">الزنقة · ZANQA</h1>' +
      '<p style="margin:0;max-width:340px;font-size:13px;color:#c8b8a4">Unable to start the app. Please refresh the page.</p>' +
      '<button type="button" onclick="window.location.reload()" style="margin-top:6px;padding:10px 20px;border:0;border-radius:10px;background:#f59e0b;color:#160e05;font-weight:700;cursor:pointer">Reload</button>' +
      '</div>';
  }
}
