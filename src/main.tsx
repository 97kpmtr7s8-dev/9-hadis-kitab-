import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Bozuk localStorage kayitlarini (ornegin boolean 'true' donen anahtarlari) otomatik temizle
try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (!key) continue;
    const val = localStorage.getItem(key);
    if (val === 'true' || val === 'false' || val === 'null') {
      localStorage.removeItem(key);
    }
  }
} catch {}

window.addEventListener('error', (e) => {
  const root = document.getElementById('root');
  if (root && !root.innerHTML.trim()) {
    root.innerHTML = `<pre style="padding:16px;color:#991b1b;background:#fef2f2;white-space:pre-wrap;font-size:12px;">HATA: ${e.message}\n\n${e.error?.stack || ''}</pre>`;
  }
});

createRoot(document.getElementById('root')!).render(<App />);